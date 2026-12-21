# fail2ban によるサーバー上でのブロック

[すべてのドキュメント](README.md)

Shieldon はサーバー自身のファイアウォール（iptables、nftables）を変更しません。このページでは、訪問者が直接アクセスする単一サーバー構成において、BAN されたアドレスを Node.js に到達する前に遮断する方法を紹介します。具体的には、自作のリスナーが永久 BAN をログに書き出し、[fail2ban](https://github.com/fail2ban/fail2ban) がそれを読み取ります。

## どのような場合に使うか {#when-to-use-it}

サーバーのファイアウォールを変更するには root 権限が必要ですが、Node.js に root 権限を与えてはいけません。また、CDN・ロードバランサー・リバースプロキシの背後では、サーバーはプロキシのアドレスしか認識できないため、サーバー上で BAN するとプロキシ自体（ひいてはすべての訪問者）をブロックしてしまいます。エッジの背後にある場合は、代わりに[エッジファイアウォール](edge-firewalls.md)を使用してください。

fail2ban は独立して root 権限で動作し、ログを読み取ります。永久 BAN ごとに専用のログへ 1 行ずつ書き出してください。一時的な BAN を意図的に除外しているのは、一時的な BAN は CAPTCHA を解くことで解除できるのに対し、接続が遮断されてしまうとそれが不可能になるためです。

## BAN をログに書き出す {#write-the-bans-to-a-log}

`Firewall` とアクションに渡す `EventDispatcher` で BAN イベントを監視します：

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

`DesiredBlocklist.pushes()` は[エッジ同期](edge-firewalls.md#what-is-pushed)でも使われている判定です。手動 BAN および有効期限なしでステージが要求した BAN を通過させ、一時的な BAN や有効期限付きでステージが要求した BAN（[ハニーポット](honeypot.md)や[スキャナープローブ](scanner-probes.md)の 1 日間 BAN など）を除外します。これらを除外しないと、1 日ではなく fail2ban の `bantime`（下の例では 1 週間）の間ブロックされ続けてしまいます。エスカレーションによる BAN は `BanEscalated` として届きます。手動 BAN も書き出されるように、同じ `events` を `BanIp` にも渡してください。

## fail2ban を設定する {#configure-fail2ban}

サーバー上に `/etc/fail2ban/filter.d/shieldon.conf` を作成します：

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

次に `/etc/fail2ban/jail.d/shieldon.local` を作成します：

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

- fail2ban は `failregex` を試す前に、`datepattern` で見つけた時刻を行から切り取ります。そのため正規表現は時刻の後ろから始まります。
- `logtimezone = UTC` は、リスナーが書き出す時刻に合わせたものです（`toISOString()` は UTC です）。
- `backend = auto` はログファイルを読み取ります。デフォルトが `systemd` になっているディストリビューションでは、この指定がないと jail がログを認識しません。
- `maxretry = 1`：1 行で 1 回の BAN となります。`bantime` は fail2ban 側独自の設定です。Shieldon 側で設定した有効期限は引き継がれず、Shieldon 側で BAN を解除しても fail2ban 側の BAN は解除されません。fail2ban 側でも解除してください：`sudo fail2ban-client set shieldon unbanip 203.0.113.7`。
- `ignoreip` には自分自身と監視サーバーのアドレスを入れておいてください。
- フィルターの動作確認は `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` で、全体設定の確認は `sudo fail2ban-client --test` で行えます。
- ログは他のログと同様に logrotate でローテーションしてください。fail2ban はファイルを追従します。

## 関連項目 {#see-also}

- [エッジファイアウォール](edge-firewalls.md)：同じ BAN を CDN やクラウド WAF にプッシュする方法。
- [イベント](how-it-works.md#events)：Shieldon がディスパッチするイベント。
