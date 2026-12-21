# 使用 fail2ban 在服务器上封禁

[全部文档](README.md)

Shieldon 不会修改服务器自身的防火墙（iptables、nftables）。本页介绍访客直连的单台服务器如何仍然能在请求到达 Node.js 之前丢弃已被封禁的地址：由你编写的监听器将每条永久封禁写入日志，再由 [fail2ban](https://github.com/fail2ban/fail2ban) 读取该日志。

## 适用场景 {#when-to-use-it}

修改服务器防火墙需要 root 权限，而 Node.js 绝不应该拥有 root 权限；此外，在 CDN、负载均衡器或反向代理之后，服务器看到的只是代理的地址，在服务器上封禁会拦截代理本身，从而波及所有访客。在边缘之后时，请改用[边缘防火墙](edge-firewalls.md)。

fail2ban 自身以 root 身份独立运行，并读取日志。只需将每条永久封禁写成一行，写入专用的日志即可。临时封禁被刻意排除在外：完成验证码即可解除临时封禁，而被直接丢弃的连接永远无法做到这一点。

## 将封禁写入日志 {#write-the-bans-to-a-log}

在你传给 `Firewall` 和各个动作的 `EventDispatcher` 上监听封禁事件：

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

`DesiredBlocklist.pushes()` 与[边缘同步](edge-firewalls.md#what-is-pushed)使用相同的判断条件：它保留手动封禁以及阶段请求的无过期时间的封禁，排除临时封禁以及阶段请求的会自行过期的封禁，例如[蜜罐](honeypot.md)和[扫描器探测](scanner-probes.md)为期一天的封禁。否则，这些封禁在 fail2ban 中会持续整个 `bantime`（下文示例为一周），而不是一天。升级封禁会以 `BanEscalated` 事件送达。请将同一个 `events` 也传给 `BanIp`，这样手动封禁也会被写入日志。

## 配置 fail2ban {#configure-fail2ban}

在服务器上创建 `/etc/fail2ban/filter.d/shieldon.conf`：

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

- fail2ban 在尝试匹配 `failregex` 之前，会先从该行中剪掉通过 `datepattern` 找到的时间，因此正则表达式从时间之后开始匹配。
- `logtimezone = UTC` 与监听器写入的时间一致（`toISOString()` 使用 UTC）。
- `backend = auto` 用于读取该文件；在默认使用 `systemd` 的发行版上，缺少这项配置会导致 jail 永远读不到这个日志。
- `maxretry = 1`：一行即一次封禁。`bantime` 由 fail2ban 自己控制：在 Shieldon 中设置的过期时间不会传递过去，在 Shieldon 中解除封禁也不会解除 fail2ban 中的封禁。请在 fail2ban 中一并解封：`sudo fail2ban-client set shieldon unbanip 203.0.113.7`。
- 请将你自己的地址以及监控服务的地址加入 `ignoreip`。
- 可通过 `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` 检查过滤器，并通过 `sudo fail2ban-client --test` 检查整体配置。
- 像其他日志一样使用 logrotate 轮转该日志即可；fail2ban 会跟随文件变化。

## 另请参阅 {#see-also}

- [边缘防火墙](edge-firewalls.md)：将相同的封禁推送到 CDN 或云 WAF。
- [事件](how-it-works.md#events)：Shieldon 派发的事件。
