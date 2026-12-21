# Alerts

[All documentation](README.md)

Shieldon tells you when it bans an address: on Slack, on Discord or on
Telegram, through the global `fetch`, with no extra package. This page
covers wiring the channels into the firewall's events, testing them,
choosing the kinds of bans, the flood protection, sending alerts after
the response, and other channels.

## Setting up the channels

Build the channels from your configuration, and give their listeners to
the `EventDispatcher` the `Firewall` and the actions use:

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

- Keep the webhook URLs and the bot token in your configuration: they are
  secrets. The senders keep them in a `Secret`, so they never appear in
  what the senders throw or report, in `console.log()` of them, nor in
  `JSON.stringify()`, which refuses them.
- `AlertChannels.fromSettings()` leaves out a channel whose settings are
  malformed and reports it (to standard error, or to its third argument,
  a `report` callback); the other channels and the request carry on.
  `AlertComposer`, `AlertThrottle` and `SendBanAlerts` throw
  `InvalidAlertSettingError` for a malformed option, on purpose, so a typo
  is never quietly replaced: pass constants.

## Testing the channels

Send a test message to every channel:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

It resolves to each channel's failure, or `null` when the message was
delivered: what the service answered ("Telegram answered with HTTP 400:
Bad Request: chat not found") or which setting is malformed.

## Kinds

`kinds` lists the kinds of bans that send an alert, as `AlertKind`
values:

| Kind            | When                                                                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | A temporary ban became permanent ([escalation](how-it-works.md#bans)).                                         |
| `temporary_ban` | A challenged visitor was banned for a while; frequent on a busy site.                                          |
| `manual_ban`    | An administrator banned an address (`BanIp`).                                                                  |
| `honeypot_ban`  | A client requested a [decoy URL](honeypot.md) and was banned.                                                  |
| `probe_ban`     | A client kept probing for [paths scanners try](scanner-probes.md) and was banned; frequent on any public site. |
| `stage_ban`     | A [stage of your own](extending.md#asking-for-a-ban) denied a visitor and asked for a ban.                     |

The default is `ban_escalated` only: permanent bans, as in Shieldon 2.x.

## How alerts are sent

- **During the request, unless you defer them.** A ban's alerts are
  sent by the listener, while the request that caused the ban waits.
  With the throttle, a ban sends at most two messages per channel (the
  summary of earlier windows, then its own alert), so that request waits
  at worst about 2 x channels x the timeout. Send the alerts after the
  response instead ([below](#sending-alerts-after-the-response)) to keep
  visitors from waiting at all.
- **Flood protection.** One alert of each kind per window, 10 minutes by
  default. The bans after it are counted, and once the window is over,
  one summary says how many there were ("example.com: 37 more temporary
  bans during this period"). The summary goes out with the first alert of
  a later window, and is dropped if none comes within the `lookback`
  (six windows, an hour by default). To send it even when no ban
  follows, call `alerts.flush()` from a scheduled job at least once per
  window, built as the requests build it (the same store, `window`,
  `scope` and `kinds`). The count lives in the `CounterStore`, so every
  process sharing it shares the limit. Windows follow the clock (10:00,
  10:10, ...), not the first ban. `SendBanAlerts.unthrottled()` sends
  every alert.
- **Nothing is retried**, and nothing is thrown into the request: a
  channel that fails is reported and the others go on.
- **Wording.** The messages are plain text, in English unless you give
  `AlertComposer` your own `messages` (by key, see
  `AlertComposer.MESSAGES`; missing keys stay English), with a `plural`
  rule for the summaries. `timezone` is the zone the times are written in
  (UTC by default).

## Sending alerts after the response

Hold the ban events with `DeferredAlerts` and send their alerts once the
response is out:

```ts
import { DeferredAlerts } from 'shieldon';

const deferred = new DeferredAlerts(alerts);
const events = new EventDispatcher(deferred.listeners());

// In your listener, or in a middleware of your own:
res.on('finish', () => {
  void deferred.send();
});
```

## Telegram

Create a bot with @BotFather, add it to the group or channel (or start a
chat with it), and use the chat's numeric id (`-100...` for groups and
channels) or a public channel's `@name`. `telegram_api_base` points at
your own Bot API server. Telegram cannot keep a message from pinging, so
an `@username` in your site's name notifies that member; Discord pings
no one.

## Other channels

An `AlertSender` is one method, `send(alert)`, that resolves when the
alert is delivered and rejects when it is not. Give yours to
`AlertChannels` by name, with or without the built-in ones:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

For anything else, every ban dispatches an event you can listen to; see
[Events](how-it-works.md#events) and the [fail2ban](fail2ban.md) example.

## See also

- [Running on several servers](several-servers.md): the shared counter
  store.
- [Configuration](configuration.md#run-time-settings): the alerts' kinds
  as a run-time setting.
