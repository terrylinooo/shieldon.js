# 警報通知

[所有文件](README.md)

Shieldon 會在封鎖位址時透過 Slack、Discord 或 Telegram 通知您，使用全域的 `fetch`，無需安裝任何額外套件。本頁說明如何將通知管道接上防火牆的事件、測試管道、選擇要通知的封鎖類型、防洗版保護機制、在回應送出後才發送警報，以及其他通知管道。

## 設定通知管道 {#setting-up-the-channels}

依您的設定建立通知管道，再將它們的監聽器交給 `Firewall` 與各項操作所使用的 `EventDispatcher`：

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

- 請將 Webhook 網址與 Bot Token 放在您的設定中：它們屬於機密資訊。發送器會將它們保存在 `Secret` 中，因此它們絕不會出現在發送器拋出或回報的內容裡、對發送器呼叫 `console.log()` 的輸出中，也不會出現在 `JSON.stringify()` 中（它會拒絕序列化這些值）。
- `AlertChannels.fromSettings()` 會略過設定格式有誤的管道並回報（輸出至標準錯誤，或交給它的第三個參數，也就是 `report` 回呼）；其他管道與請求都會照常進行。`AlertComposer`、`AlertThrottle` 與 `SendBanAlerts` 遇到格式有誤的選項時會刻意拋出 `InvalidAlertSettingError`，讓打錯字的設定絕不會被悄悄替換掉：請傳入常數。

## 測試通知管道 {#testing-the-channels}

向每個管道發送一則測試訊息：

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

它會為每個管道回傳失敗原因，若訊息已成功送達則為 `null`：失敗原因可能是服務端的回應（「Telegram answered with HTTP 400: Bad Request: chat not found」），或是哪一項設定格式有誤。

## 封鎖類型 {#kinds}

`kinds` 以 `AlertKind` 值列出會發送警報的封鎖類型：

| 類型            | 觸發時機                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------- |
| `ban_escalated` | 暫時封鎖升級為永久封鎖（[升級機制](how-it-works.md#bans)）。                                  |
| `temporary_ban` | 被要求驗證的訪客遭到暫時封鎖；在流量大的網站上會頻繁觸發。                                    |
| `manual_ban`    | 管理者手動封鎖了一個位址（`BanIp`）。                                                         |
| `honeypot_ban`  | 用戶端請求了[誘餌網址](honeypot.md)並遭到封鎖。                                               |
| `probe_ban`     | 用戶端持續探測[掃描器嘗試的路徑](scanner-probes.md)並遭到封鎖；在任何公開網站上都會頻繁觸發。 |
| `stage_ban`     | 您的[自訂階段](extending.md#asking-for-a-ban)拒絕了訪客並要求封鎖。                           |

預設只有 `ban_escalated`：也就是永久封鎖，與 Shieldon 2.x 相同。

## 警報發送機制 {#how-alerts-are-sent}

- **在請求期間發送，除非您延後發送。** 封鎖的警報由監聽器發送，觸發封鎖的請求會等待發送完成。啟用頻率限制時，每次封鎖在每個管道最多發送兩則訊息（先是先前時間窗的彙總，再來是本身的警報），因此該請求最壞情況下約需等待 2 × 管道數 × 逾時時間。若要讓訪客完全不必等待，請改在回應送出後才發送警報（[見下文](#sending-alerts-after-the-response)）。
- **防洗版保護。** 每個時間窗內每種類型只會發送一則警報，預設時間窗為 10 分鐘。之後發生的封鎖會被累計，並在時間窗結束後以一則彙總告知共有幾筆（「example.com: 37 more temporary bans during this period」）。彙總會隨後續時間窗的第一則警報一起送出，若在 `lookback`（預設六個時間窗，即一小時）內都沒有新的警報則會捨棄。若要在沒有後續封鎖時也送出彙總，請由排程工作至少每個時間窗呼叫一次 `alerts.flush()`，且其建立方式必須與處理請求時相同（相同的儲存區、`window`、`scope` 與 `kinds`）。計數資料存放在 `CounterStore` 中，因此共用該儲存區的所有行程都會共享同一份限制。時間窗依時鐘劃分（10:00、10:10、...），而非從第一次封鎖開始計算。`SendBanAlerts.unthrottled()` 則會發送每一則警報。
- **不會重試**，也不會把任何錯誤拋進請求中：發送失敗的管道會被回報，其他管道照常進行。
- **訊息文案。** 所有訊息皆為純文字，預設為英文，除非您為 `AlertComposer` 提供自己的 `messages`（依設定鍵指定，請參閱 `AlertComposer.MESSAGES`；未提供的設定鍵維持英文），並可為彙總訊息指定 `plural` 複數規則。`timezone` 是訊息中時間所使用的時區（預設為 UTC）。

## 在回應送出後發送警報 {#sending-alerts-after-the-response}

使用 `DeferredAlerts` 暫存封鎖事件，待回應送出後再發送其警報：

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

透過 @BotFather 建立機器人，將其加入群組或頻道（或直接與它開啟對話），並使用該聊天室的數字 ID（群組與頻道為 `-100...`）或公開頻道的 `@name`。`telegram_api_base` 可指向您自建的 Bot API 伺服器。Telegram 無法阻止訊息提及使用者，因此若您的網站名稱中含有 `@username`，將會通知該成員；Discord 則不會通知任何人。

## 其他通知管道 {#other-channels}

`AlertSender` 只有一個方法 `send(alert)`，警報送達時 resolve，未送達時 reject。請以名稱將您的發送器交給 `AlertChannels`，可與內建管道並用，也可單獨使用：

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

如有其他需求，每次封鎖都會派發一個事件供您監聽；請參閱[事件](how-it-works.md#events)及 [fail2ban](fail2ban.md) 範例。

## 延伸閱讀 {#see-also}

- [多伺服器部署](several-servers.md)：共用的計數器儲存區。
- [組態設定](configuration.md#run-time-settings)：將警報的封鎖類型設為執行期設定。
