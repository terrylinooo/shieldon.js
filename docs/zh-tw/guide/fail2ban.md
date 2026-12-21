# 搭配 fail2ban 在伺服器上封鎖

[所有文件](README.md)

Shieldon 不會修改伺服器本身的防火牆（iptables、nftables）。本頁說明當訪客直接連線至單台伺服器時，如何仍在請求抵達 Node.js 之前就丟棄已封鎖的位址：由您自己的監聽器將每筆永久封鎖寫入日誌，再由 [fail2ban](https://github.com/fail2ban/fail2ban) 讀取。

## 適用時機 {#when-to-use-it}

修改伺服器的防火牆需要 root 權限，而 Node.js 絕不應該擁有 root 權限；此外，在 CDN、負載平衡器或反向代理伺服器後方，伺服器只會看到代理伺服器的位址，因此在那裡封鎖會擋下代理伺服器，連帶擋下所有訪客。位於邊緣服務後方時，請改用[邊緣防火牆](edge-firewalls.md)。

fail2ban 會自行以 root 權限執行並讀取日誌。請將每筆永久封鎖以一行寫入專用的日誌檔。暫時封鎖是刻意排除在外的：解開驗證碼就能解除暫時封鎖，而被直接丟棄的連線永遠做不到這一點。

## 將封鎖寫入日誌 {#write-the-bans-to-a-log}

在您交給 `Firewall` 與各項操作的 `EventDispatcher` 上監聽封鎖事件：

```ts
import { appendFile } from 'node:fs/promises';
import { BanEscalated, DesiredBlocklist, EventDispatcher, IpBanned, listen } from 'shieldon';

const LOG = '/var/log/myapp/fail2ban.log';

// "[2026-12-12 08:30:00] Shieldon ban 203.0.113.7", in UTC.
const logBan = async (ip: string): Promise<void> => {
  const time = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await appendFile(LOG, `[${time}] Shieldon ban ${ip}\n`);
};

const events = new EventDispatcher([
  listen(IpBanned, async (event) => {
    if (DesiredBlocklist.pushes(event.rule)) {
      await logBan(event.rule.ip);
    }
  }),
  listen(BanEscalated, async (event) => {
    await logBan(event.visitor.ip);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
```

`DesiredBlocklist.pushes()` 就是[邊緣同步](edge-firewalls.md#what-is-pushed)所使用的判斷：它會放行手動封鎖與階段要求的無到期時間封鎖，並排除暫時封鎖以及會自行到期的階段封鎖，例如[蜜罐陷阱](honeypot.md)與[掃描器探測](scanner-probes.md)為期一天的封鎖。否則這些封鎖會持續 fail2ban 的整個 `bantime`（下方範例為一週），而不是一天。由升級而來的封鎖會以 `BanEscalated` 事件送達。請將同一個 `events` 也交給 `BanIp`，讓手動封鎖同樣被寫入。

## 設定 fail2ban {#configure-fail2ban}

在伺服器上建立 `/etc/fail2ban/filter.d/shieldon.conf`：

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

以及 `/etc/fail2ban/jail.d/shieldon.local`：

```ini
[shieldon]
enabled     = true
filter      = shieldon
logpath     = /var/log/myapp/fail2ban.log
backend     = auto
logtimezone = UTC
maxretry    = 1
bantime     = 1w
port        = http,https
banaction   = nftables-multiport
ignoreip    = 127.0.0.1/8 ::1
```

- fail2ban 在套用 `failregex` 之前，會先把以 `datepattern` 找到的時間從該行中切除，因此正規表示式是從時間之後開始比對。
- `logtimezone = UTC` 與監聽器寫入的時間一致（`toISOString()` 使用 UTC）。
- `backend = auto` 用於讀取檔案；在預設為 `systemd` 的發行版上，若未設定此項，jail 將永遠讀不到該日誌。
- `maxretry = 1`：一行就是一筆封鎖。`bantime` 由 fail2ban 自行控制：Shieldon 中設定的到期時間不會傳遞過去，而在 Shieldon 中解除封鎖也不會解除 fail2ban 的封鎖。請同時在 fail2ban 中解除：`sudo fail2ban-client set shieldon unbanip 203.0.113.7`。
- 請將您自己與監控服務的位址加入 `ignoreip`。
- 使用 `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` 檢查過濾規則，並使用 `sudo fail2ban-client --test` 檢查整體設定。
- 和其他日誌一樣，用 logrotate 輪替此日誌即可；fail2ban 會持續追蹤該檔案。

## 延伸閱讀 {#see-also}

- [邊緣防火牆](edge-firewalls.md)：將相同的封鎖推送至 CDN 或雲端 WAF。
- [事件](how-it-works.md#events)：Shieldon 派發的各項事件。
