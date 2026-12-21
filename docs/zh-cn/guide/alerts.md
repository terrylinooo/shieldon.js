# 告警通知

[全部文档](README.md)

Shieldon 会在封禁某个地址时通知你：通过全局 `fetch` 发送到 Slack、Discord 或 Telegram，无需额外安装任何包。本页介绍如何将通知渠道接入防火墙的事件、测试渠道、选择要通知的封禁类型、防洪泛保护、在响应之后发送告警，以及其他通知渠道。

## 配置通知渠道 {#setting-up-the-channels}

根据你的配置构建通知渠道，并将它们的监听器交给 `Firewall` 和各个动作所使用的 `EventDispatcher`：

<!-- test/plain-node-alerts.test.ts runs this wiring. -->

```ts
import {
  AlertChannels,
  AlertComposer,
  AlertKind,
  AlertThrottle,
  BanIp,
  EventDispatcher,
  FetchWebhookPoster,
  SendBanAlerts,
  VisitorBlocked,
  listen,
} from 'shieldon';

// A short timeout: the request that caused the ban waits for the channels.
const poster = new FetchWebhookPoster({ timeout: 3000 });

// Only the channels you configured: an empty or missing setting leaves its
// channel out. A malformed one (a token with a typo) costs its own channel,
// reported, not the request. Telegram needs both its token and the chat id.
const channels = AlertChannels.fromSettings(poster, {
  slack_webhook_url: process.env['SHIELDON_SLACK_WEBHOOK_URL'] ?? null,
  discord_webhook_url: process.env['SHIELDON_DISCORD_WEBHOOK_URL'] ?? null,
  telegram_bot_token: process.env['SHIELDON_TELEGRAM_BOT_TOKEN'] ?? null,
  telegram_chat_id: process.env['SHIELDON_TELEGRAM_CHAT_ID'] ?? null,
});

const alerts = SendBanAlerts.throttled(
  channels,
  // One alert per kind every 10 minutes, then "N more bans during this period".
  new AlertThrottle(counters, clock, { window: 600 }),
  {
    writer: new AlertComposer({ site: 'example.com', timezone: 'Asia/Taipei' }),
    kinds: [AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan],
  },
);

// The alerts' listeners and your own, such as a log of blocked visitors.
const events = new EventDispatcher(alerts.listeners(), [
  listen(VisitorBlocked, (event) => {
    console.log(`Shieldon blocked ${event.visitor.ip}`);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
const ban = new BanIp(rules, clock, events); // manual bans alert too
```

- 请将 Webhook URL 和机器人令牌保存在你的配置中：它们属于机密信息。发送器会把它们保存在 `Secret` 中，因此它们绝不会出现在发送器抛出或报告的内容里，也不会出现在对发送器调用 `console.log()` 的输出中；`JSON.stringify()` 则会直接拒绝序列化它们。
- `AlertChannels.fromSettings()` 会略过配置格式有误的渠道并报告该问题（输出到标准错误，或交给它的第三个参数，即一个 `report` 回调）；其他渠道和当前请求都会照常进行。`AlertComposer`、`AlertThrottle` 和 `SendBanAlerts` 遇到格式有误的选项时会刻意抛出 `InvalidAlertSettingError`，以免拼写错误被悄悄替换掉：请传入常量。

## 测试通知渠道 {#testing-the-channels}

向每个渠道发送一条测试消息：

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

它会返回每个渠道的失败原因，消息送达时则为 `null`：失败原因可能是服务商返回的响应（"Telegram answered with HTTP 400: Bad Request: chat not found"），也可能是哪个配置项格式有误。

## 类型 {#kinds}

`kinds` 以 `AlertKind` 值列出会触发告警的封禁类型：

| 类型            | 触发时机                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------- |
| `ban_escalated` | 临时封禁升级为永久封禁（[升级封禁](how-it-works.md#bans)）。                                  |
| `temporary_ban` | 被质询的访客受到临时封禁；在流量较大的站点上会较为频繁。                                      |
| `manual_ban`    | 管理员手动封禁了某个地址（`BanIp`）。                                                         |
| `honeypot_ban`  | 客户端请求了[诱饵 URL](honeypot.md)并被封禁。                                                 |
| `probe_ban`     | 客户端持续探测[扫描器常尝试的路径](scanner-probes.md)并被封禁；在任何公开站点上都会比较频繁。 |
| `stage_ban`     | 你的[自定义阶段](extending.md#asking-for-a-ban)拒绝了访客并请求封禁。                         |

默认只包含 `ban_escalated`：即永久封禁，与 Shieldon 2.x 相同。

## 告警的发送方式 {#how-alerts-are-sent}

- **在请求期间发送，除非你将其延后。** 封禁的告警由监听器发送，此时导致封禁的那个请求会一直等待。启用限流后，一次封禁在每个渠道上最多发送两条消息（先是之前时间窗口的汇总，然后是它自己的告警），因此该请求最坏情况下需要等待约 2 × 渠道数 × 超时时间。改为在响应之后发送告警（[见下文](#sending-alerts-after-the-response)），就能让访客完全无需等待。
- **防洪泛保护。** 每个时间窗口内每种类型只发送一条告警，时间窗口默认为 10 分钟。之后的封禁会被计数，时间窗口结束后，由一条汇总消息说明共有多少次（"example.com: 37 more temporary bans during this period"）。汇总会随后续某个时间窗口的第一条告警一起发出；如果在 `lookback`（六个时间窗口，默认为一小时）内没有新的告警，则会被丢弃。若要在没有后续封禁时也发送汇总，请在定时任务中至少每个时间窗口调用一次 `alerts.flush()`，其构建方式需与处理请求时相同（相同的存储、`window`、`scope` 和 `kinds`）。计数保存在 `CounterStore` 中，因此所有共用它的进程都共享同一个上限。时间窗口按时钟对齐（10:00、10:10……），而不是从第一次封禁开始计算。`SendBanAlerts.unthrottled()` 会发送每一条告警。
- **不会重试**，也不会向请求抛出任何异常：发送失败的渠道会被报告，其他渠道照常进行。
- **消息措辞。** 消息为纯文本，默认使用英文，除非你为 `AlertComposer` 提供自己的 `messages`（按键提供，参见 `AlertComposer.MESSAGES`；缺少的键保持英文），并为汇总消息提供 `plural` 复数规则。`timezone` 是消息中时间所使用的时区（默认为 UTC）。

## 在响应之后发送告警 {#sending-alerts-after-the-response}

用 `DeferredAlerts` 暂存封禁事件，等响应发出之后再发送它们的告警：

```ts
import { DeferredAlerts } from 'shieldon';

const deferred = new DeferredAlerts(alerts);
const events = new EventDispatcher(deferred.listeners());

// In your listener, or in a middleware of your own:
res.on('finish', () => {
  void deferred.send();
});
```

## Telegram {#telegram}

通过 @BotFather 创建一个机器人，将其加入群组或频道（或者与它开始一段私聊），然后使用该聊天的数字 ID（群组和频道为 `-100...`）或公开频道的 `@name`。`telegram_api_base` 用于指向你自己的 Bot API 服务器。Telegram 无法阻止消息提醒他人，因此如果站点名称中包含 `@username`，就会通知该成员；Discord 则不会提醒任何人。

## 其他通知渠道 {#other-channels}

`AlertSender` 只有一个方法 `send(alert)`：告警送达时 resolve，未送达时 reject。按名称将你的发送器交给 `AlertChannels`，可以与内置渠道一起使用，也可以单独使用：

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

至于其他需求，每次封禁都会派发一个你可以监听的事件；请参阅[事件](how-it-works.md#events)和 [fail2ban](fail2ban.md) 示例。

## 另请参阅 {#see-also}

- [在多台服务器上运行](several-servers.md)：共用的计数器存储。
- [配置](configuration.md#run-time-settings)：作为运行时设置的告警类型。
