# 組態設定

[所有文件](README.md)

Shieldon 沒有設定檔：您在程式碼中、於啟動時一次建立每個階段、儲存區與操作，並傳入各自的選項。本頁列出每個階段的選項，說明哪些設定可以在執行期間變更、以及如何把它們疊加在您的靜態設定之上，介紹用來封鎖、允許與重設的各項操作，並涵蓋訪客看到的頁面及其翻譯。中介軟體本身的選項請參閱[中介軟體](middleware.md#options)。

## 各個階段 {#the-stages}

每個階段都以物件傳入選項。每個選項都有預設值，因此傳入 `{}`（或什麼都不傳）也能運作，只有階段所需的儲存區與解析器必須提供。

| 階段                 | 建立方式                                                 | 選項（預設值）                                                                                                                                                                                                  |
| -------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`、`deny`：位址與 CIDR 範圍（無）；`denyAll`：拒絕所有未被允許的對象（`false`）。                                                                                                                         |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | 傳入 `Escalation` 即可開啟升級封鎖（無）：`attempts`（10）、`within`（5）、`resetAfter`（1,800）。                                                                                                              |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots`（`TrustedBot.defaults()`）、`denyImpostors`（`true`）、`lookupsPerClient`（10）、`lookupsTotal`（100；`null` 表示不限制）、`rememberVerified`（3,600）、`rememberImpostors`（300）、`ipv6Prefix`（64）。 |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds`（86,400；`null` 表示永久）、`crawlers`（無）、`banCrossSite`（`false`）。詳見[蜜罐陷阱](honeypot.md)。                                                                                             |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds`（86,400；`null` 表示永久）、`banAfter`（3）、`banWindow`（600）、`crawlers`（無）、`banCrossSite`（`false`）、`routes`（無）。詳見[掃描器探測](scanner-probes.md)。                                |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`：User-Agent 片段（無）；`denyEmpty`（`false`）。                                                                                                                                                         |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`：標頭名稱對應一個或多個片段（無）；`require`：每筆請求都必須送出的標頭（無）。                                                                                                                           |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`：網域（無）；`requireHostname`（`false`）；`requireForwardMatch`（`false`）。                                                                                                                            |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`、`perMinute`、`perHour`、`perDay`（未設定或為 `null` 時即關閉）；`ipv6Prefix`（64）。                                                                                                               |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name`（`ssjd`）、`value`（`1`）、`limit`（5）、`window`（3,600）、`ipv6Prefix`（64）。詳見 [JavaScript Cookie](javascript-cookie.md)。                                                                         |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit`（10）、`window`（3,600）、`ipv6Prefix`（64）。                                                                                                                                                          |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit`（5）、`window`（3,600）、`ipv6Prefix`（64）。                                                                                                                                                           |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit`（1,000）、`period`（最後一次請求後維持在線的秒數，300）、`ipv6Prefix`（64）。                                                                                                                           |

`TrustedBotRule` 與 `RdnsRule` 的解析器是一個 `HostnameResolver`：`new CachedResolver(new SystemResolver(), cache)` 會透過 `node:dns` 查詢 DNS 並設有逾時，再把結果快取在任何一種 `Cache` 中。`Firewall` 接受 `temporaryBans`（`new TemporaryBans(rules, clock, 3600)`）、`requestedBans`（`new RequestedBans(rules, clock, { counters })`）、`events` 與 `clock`。超出範圍的選項會在建立階段時拋出 `InvalidArgumentError`，因此打錯字會在啟動時就失敗，而不是等到處理請求時才出錯。

## 執行期設定 {#run-time-settings}

PHP 套件的管理面板可以在不重新部署的情況下變更部分選項。管理面板屬於 Laravel 整合的一部分，並未移植過來，但它所呼叫的功能都已移植：設定、設定的結構描述（schema）以及各項操作。您可以在這些功能之上打造自己的管理介面、CLI 或 API。

`Settings.resolve(staticConfig, stored, schema)` 會把已儲存的設定（一個 `SettingsRepository`）依鍵的層級巢狀疊加在您的靜態設定之上，並為結構描述認得的每個鍵轉換型別：環境變數字串如 `"60"` 會變成 `60`，`"false"` 會變成 `false`。不符合該設定的值會以 `InvalidSettingError` 拒絕，並指出是哪一個設定（`error.key`），而不是直接略過，因此手動編輯過的儲存區絕不會在不知不覺中削弱防火牆。

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` 列出管理者可以變更的鍵（IP 名單、過濾器的限制、封鎖、蜜罐陷阱與掃描器探測的封鎖、驗證碼驅動程式名稱、頁面、日誌保存期限、警報的種類、邊緣防火牆設定，以及檢查管線的順序）。凡是指定類別、連線或檔案的設定，都刻意保持為靜態。您也可以加入自己的設定；詳見[擴充功能](extending.md#your-own-settings)。
- `UpdateSettings` 會在寫入任何東西之前檢查整體結果（型別錯誤的範圍、前後顛倒的升級封鎖時間窗），並將結果交給您的 `check` 回呼函式，檢查只有您的應用程式才能判斷的部分。只要有任何值被拒絕，就不會寫入、也不會發出通知。
- 這些設定用來驅動您的階段：在建立階段時讀取它們（`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`），並在 `SettingsUpdated` 表示設定已變更時重新建立檢查管線。
- **憑證。** 邊緣供應商的密鑰（`edge.providers.cloudflare.api_token`……）可以被儲存，但必須由您以 `secrets` 傳給 `UpdateSettings` 的 `SecretBox` 加密封存；沒有提供的話，這些值會被拒絕。`await settings.secret(key, box)` 會把其中一個值解開為 `Secret`。`SecretBox` 只有兩個方法：`seal()` 與 `open()`，例如以 `node:crypto` 實作 AES-256-GCM，並使用來自您密鑰管理服務的金鑰；若 `open()` 無法驗證某個值，會拋出 `UnreadableSecretError.sealedElsewhere()`，其訊息只會指出設定名稱，絕不會包含值本身。

## 操作 {#actions}

每項操作都是一個只有 `run()` 方法的類別，建立時傳入儲存區，也可以選擇傳入一個 `EventDispatcher`，以得知它做了什麼：

| 操作               | 功能                                                                            | 事件              |
| ------------------ | ------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | 封鎖一個位址，為期 `seconds` 秒或永久。無法透過驗證碼解除。會取代原有的允許。   | `IpBanned`        |
| `UnbanIp`          | 解除一個位址的封鎖，無論是暫時或永久；不會更動允許。                            | `IpUnbanned`      |
| `AllowIp`          | 允許一個位址，為期 `seconds` 秒或永久：它會略過 `RuleListRule` 之後的所有階段。 | `IpAllowed`       |
| `RevokeAllow`      | 撤銷一個位址的允許；不會更動封鎖。                                              | `AllowRevoked`    |
| `ResetCounters`    | 重新開始一個位址的過濾器計數，效果與通過驗證碼相同。                            | `CountersReset`   |
| `PruneExpired`     | 刪除已過期的規則，以及超過保存期限的日誌。屬於排程工作。                        | `ExpiredPruned`   |
| `ResolveChallenge` | 檢查被要求驗證的訪客所提交的答案（由中介軟體呼叫）。                            | `CaptchaPassed`   |
| `UpdateSettings`   | 儲存執行期設定，並依結構描述進行檢查。                                          | `SettingsUpdated` |
| `ArrangePipeline`  | 儲存新的階段順序；若 `OrderJudge` 發現錯誤則拒絕。                              | `SettingsUpdated` |
| `KeepOffEdge`      | 將位址加入 `edge.never_block` 設定，讓下一次邊緣同步將它們移除。                | `SettingsUpdated` |
| `SyncEdge`         | 將永久封鎖推送至邊緣防火牆，並記錄這次執行。                                    | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

位址可以用任何寫法傳入，並以標準形式儲存（`2001:DB8::1` 會存成 `2001:db8::1`）；無效的位址，或時間長度不在一秒到一百年之間，都會以 `InvalidArgumentError` 拒絕。

## 頁面與翻譯 {#pages-and-translations}

驗證挑戰頁面、拒絕頁面與排隊頁面都是由中介軟體產生的純 HTML，預設為英文。您可以透過中介軟體的選項翻譯它們：

- `locale`：頁面與驗證碼的語言（一個值，或每筆請求呼叫的 `(req, res) => value`），會寫入 `<html lang>`。由右至左書寫的語言（阿拉伯文、希伯來文、波斯文……）還會同時設定 `dir="rtl"`。
- `texts`：頁面文字，鍵名與 `PAGE_TEXTS` 相同（`challenge.heading`、`rejection.message`、`queue.position`……）；沒有提供的鍵會保留英文文字。
- `captchaTexts`：驗證碼驅動程式的文字（`image.label`、`pow.working`、`slider.hint`……；詳見 `FormOptions`）。

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` 會為誤遭攔截的使用者加上一個聯絡連結：可以是 `http(s)` 或 `mailto` URL，或是一個路徑。`showReason: true` 會在頁面與 JSON 中加上原因代碼，例如 `minutely_limit`；詳見[判定結果](how-it-works.md#verdicts)。若要使用自己的頁面，請自行呼叫 `Firewall` 並回應它的判定；詳見[中介軟體](middleware.md#answering-the-verdict-yourself)。

## 延伸閱讀 {#see-also}

- [安裝指南](installation.md)。
- [中介軟體](middleware.md)：中介軟體的選項。
- [擴充功能](extending.md#your-own-settings)：自訂設定。
