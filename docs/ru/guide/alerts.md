# Уведомления

[Вся документация](README.md)

Shieldon сообщает вам, когда блокирует адрес: в Slack, Discord или Telegram,
через глобальный `fetch`, без дополнительных пакетов. На этой странице описано,
как подключить каналы к событиям файрвола, как их проверить, как выбрать виды
блокировок, защита от флуда, отправка уведомлений после ответа и
другие каналы.

## Настройка каналов {#setting-up-the-channels}

Создайте каналы из своей конфигурации и передайте их слушатели в
`EventDispatcher`, который используют `Firewall` и действия:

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

- Храните URL вебхуков и токен бота в конфигурации: это секреты. Отправители
  держат их в `Secret`, поэтому они никогда не появляются ни в том, что
  отправители выбрасывают или сообщают, ни в `console.log()` для них, ни в
  `JSON.stringify()`, который отказывается их сериализовать.
- `AlertChannels.fromSettings()` пропускает канал с некорректными
  параметрами и сообщает об этом (в стандартный поток ошибок или в свой
  третий аргумент, колбэк `report`); остальные каналы и запрос продолжают
  работу. `AlertComposer`, `AlertThrottle` и `SendBanAlerts` намеренно
  выбрасывают `InvalidAlertSettingError` при некорректном параметре, чтобы
  опечатка никогда не подменялась молча: передавайте константы.

## Проверка каналов {#testing-the-channels}

Отправьте тестовое сообщение во все каналы:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Результат содержит ошибку для каждого канала или `null`, если сообщение
доставлено: что ответил сервис («Telegram answered with HTTP 400: Bad
Request: chat not found») или какой параметр некорректен.

## Виды {#kinds}

`kinds` перечисляет виды блокировок, при которых отправляется уведомление, в
виде значений `AlertKind`:

| Вид             | Когда                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Временная блокировка стала постоянной ([эскалация](how-it-works.md#bans)).                                                          |
| `temporary_ban` | Посетитель, отправленный на проверку, заблокирован на время; на загруженном сайте случается часто.                                  |
| `manual_ban`    | Администратор заблокировал адрес (`BanIp`).                                                                                         |
| `honeypot_ban`  | Клиент запросил [URL-ловушку](honeypot.md) и был заблокирован.                                                                      |
| `probe_ban`     | Клиент продолжал перебирать [пути, которые пробуют сканеры](scanner-probes.md), и был заблокирован; часто на любом публичном сайте. |
| `stage_ban`     | [Ваш собственный этап](extending.md#asking-for-a-ban) отказал посетителю и запросил блокировку.                                     |

По умолчанию используется только `ban_escalated`: постоянные блокировки, как в
Shieldon 2.x.

## Как отправляются уведомления {#how-alerts-are-sent}

- **Во время запроса, если вы их не откладываете.** Уведомления о блокировке
  отправляет слушатель, пока запрос, вызвавший блокировку, ждёт. С
  ограничителем блокировка отправляет не более двух сообщений на канал (сводку
  за прошлые окна, затем собственное уведомление), поэтому этот запрос в худшем
  случае ждёт примерно 2 × число каналов × тайм-аут. Чтобы посетители вообще не
  ждали, отправляйте уведомления после ответа
  ([ниже](#sending-alerts-after-the-response)).
- **Защита от флуда.** Одно уведомление каждого вида за окно, по
  умолчанию 10 минут. Последующие блокировки подсчитываются, и по окончании
  окна одна сводка сообщает, сколько их было («example.com: 37 more temporary
  bans during this period»). Сводка уходит вместе с первым уведомлением
  одного из следующих окон и отбрасывается, если в пределах `lookback` (шесть
  окон, по умолчанию час) ни одного не пришло. Чтобы отправлять её, даже когда
  новых блокировок нет, вызывайте `alerts.flush()` из задачи по расписанию не
  реже одного раза за окно, собрав объект так же, как его собирают запросы (то
  же хранилище, `window`, `scope` и `kinds`). Счётчик хранится в `CounterStore`,
  поэтому все процессы, использующие его, разделяют лимит. Окна привязаны к
  часам (10:00, 10:10, ...), а не к первой блокировке.
  `SendBanAlerts.unthrottled()` отправляет каждое уведомление.
- **Повторных попыток нет**, и в запрос ничего не выбрасывается: о сбое
  канала сообщается, а остальные продолжают работу.
- **Формулировки.** Сообщения — простой текст, на английском, если вы не
  передадите `AlertComposer` собственные `messages` (по ключам, см.
  `AlertComposer.MESSAGES`; недостающие ключи остаются на английском), с
  правилом `plural` для сводок. `timezone` — часовой пояс, в котором
  записывается время (по умолчанию UTC).

## Отправка уведомлений после ответа {#sending-alerts-after-the-response}

Задерживайте события блокировки с помощью `DeferredAlerts` и отправляйте их
уведомления, когда ответ уже отдан:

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

Создайте бота через @BotFather, добавьте его в группу или канал (или начните
с ним чат) и используйте числовой id чата (`-100...` для групп и каналов) или
`@name` публичного канала. `telegram_api_base` указывает на ваш собственный
сервер Bot API. Telegram не позволяет отключить упоминания в сообщении, поэтому
`@username` в названии вашего сайта уведомит этого участника; Discord никого
не упоминает.

## Другие каналы {#other-channels}

`AlertSender` — это один метод, `send(alert)`, который завершается успешно,
когда уведомление доставлено, и отклоняется, когда нет. Передайте свой
отправитель в `AlertChannels` под именем, вместе со встроенными или без них:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Для всего остального каждая блокировка порождает событие, на которое можно
подписаться; см. [События](how-it-works.md#events) и пример
[fail2ban](fail2ban.md).

## См. также {#see-also}

- [Работа на нескольких серверах](several-servers.md): общее хранилище
  счётчиков.
- [Конфигурация](configuration.md#run-time-settings): виды уведомлений как
  настройка времени выполнения.
