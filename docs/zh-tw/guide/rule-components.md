# 規則元件

[所有文件](README.md)

在 PHP 套件中，管理面板的「規則元件」頁面可以排列檢查階段的順序、開啟或關閉各階段、在儲存前評估每一種順序、免寫程式碼建立新元件，以及用一筆請求測試檢查管線。管理面板沒有移植過來，但它背後的每個部分都已移植。本頁說明階段 id、順序檢查、由資料建立的元件、測試請求，以及將順序儲存為執行期設定。關於各階段本身，請參閱[運作原理](how-it-works.md)。

## 階段 id {#stage-ids}

每個會描述自己的階段（`static describe()`，請參閱[擴充功能](extending.md#describing-your-stage)）都有一個 id、一個類型（規則、過濾器或自訂）、它可能給出的判定，以及它對每個請求的成本（在記憶體中檢查、一次儲存區查詢、寫入計數器，或 DNS 查詢）。內建的 id 有 `ip`、`rule_list`、`trusted_bots`、`honeypot`、`probes`、`user_agent`、`header`、`rdns`、`frequency`、`cookie`、`referer`、`multi_session` 與 `session_limit`；元件的 id 則是 `component:<id>`。

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## 順序檢查 {#the-order-check}

`OrderJudge` 會評估一個順序並列出發現的問題，每一項都是一個 `OrderFinding`，包含 `problem`、出問題的階段 `stage`，以及牽涉到的另一個階段 `other`；`isError()` 會說明它是錯誤還是警告。請在測試中或啟動時評估檢查管線的順序。`PipelineLayout` 會依序保存各階段，並記錄每個階段是開啟或關閉：

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

有些規則適用於任何階段，依據的是該階段自述的行為：

| 發現的問題                                                         | 類型                                                  | 原因                                                                                                              |
| ------------------------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 可以允許請求的階段排在過濾器之下                                   | Shieldon 自己的階段為錯誤，元件或應用程式的階段為警告 | 它放行的訪客會先被計數，也可能先被要求驗證。元件可能是刻意這樣安排（先對所有人計數，再讓 API 略過 cookie 檢查）。 |
| 會拒絕或要求驗證的階段（不是過濾器，且無法允許請求）排在過濾器之下 | 警告                                                  | 請求會先被計數，而過濾器可能會先一步要求驗證或封鎖它。                                                            |
| 無法允許請求的 DNS 查詢排在會拒絕請求、成本較低的階段之前          | 警告                                                  | 原本會被低成本階段拒絕的請求，也要花費一次查詢。                                                                  |
| 所有階段都關閉                                                     | 警告                                                  | 每個請求都會被放行。                                                                                              |

其他規則則依 id 守護管理者對 Shieldon 自身階段的預期：

| 發現的問題                                                                                                                    | 類型                                         | 原因                                                     |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------- |
| 已儲存的規則（`rule_list`）排在會阻擋請求的階段（不是過濾器）之下，且該階段不是 IP 規則，也不是可以允許請求的階段（見下一列） | 錯誤                                         | 以 `AllowIp` 允許的位址仍可能被阻擋。                    |
| IP 規則以外、可以允許請求的階段排在已儲存的規則之上                                                                           | 受信任爬蟲為錯誤，元件或應用程式的階段為警告 | 被它放行的對象會略過手動封鎖與暫時封鎖。                 |
| IP 規則（`ip`）排在已儲存的規則以外、會阻擋請求的階段之下                                                                     | 錯誤                                         | 它的允許名單不再優先。                                   |
| 已儲存的規則排在 IP 規則之上                                                                                                  | 警告                                         | 封鎖會優先於 IP 允許名單。                               |
| 可以允許請求的元件或應用程式階段排在 IP 規則之上                                                                              | 警告                                         | 被它放行的對象會略過 IP 拒絕名單。                       |
| 會阻擋請求（不是過濾器）且無法允許請求的階段，排在受信任爬蟲之上（IP 規則、已儲存的規則與會要求封鎖的階段除外）               | 警告                                         | 它比對到的真正搜尋引擎，會在通過驗證之前就被阻擋。       |
| 會要求封鎖的階段（蜜罐陷阱、掃描器探測）排在可以允許請求的階段之上（IP 規則與已儲存的規則除外）                               | 警告                                         | 原本會被該階段放行的對象（例如受信任爬蟲）反而會被封鎖。 |
| 線上人數限制執行時，上方沒有頻率過濾器                                                                                        | 警告                                         | 丟棄 cookie 的機器人每次請求都會占用一個名額。           |
| 開啟暫時封鎖時，已儲存的規則卻是關閉的                                                                                        | 警告                                         | 封鎖會被儲存，卻沒有任何階段執行它們。                   |

因此，請比照 Shieldon 出廠時的順序，將[蜜罐陷阱](honeypot.md#where-it-sits-in-the-order)與[掃描器探測](scanner-probes.md#hits-that-do-not-ban)放在 IP 規則、已儲存的規則與受信任爬蟲的下方。`orderProblemNeedsConfirmation(problem)` 會指出哪些發現的問題會放寬防火牆（所有階段都關閉、開啟暫時封鎖時已儲存的規則卻關閉、可以允許請求的元件或應用程式階段排在已儲存的規則或 IP 規則之上），讓您自己的管理畫面在儲存這類順序之前再次要求輸入密碼。

## 由資料建立的元件 {#components-built-from-data}

元件是由資料而非程式碼建立的階段：一個名稱、用途說明、1 到 20 個條件、請求必須符合全部或任一條件，然後允許、拒絕或要求驗證該請求。條件可以讀取路徑、HTTP 方法、標頭（有送出、等於、包含）、User-Agent（包含、等於）或位址（位於某個 IPv4 或 IPv6 範圍內），也可以反向判斷。請將元件存放在您自己的儲存區中（結構與 PHP 套件的 `shieldon_components` 資料表相同），並以 `ComponentStage` 執行每一個元件：

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

當資料不符合規定時，`Component.fromArray()` 會拋出 `InvalidComponentError`，並指出出錯的欄位（`conditions.2.value`），因此手動編輯過的資料列絕不會悄悄變成較弱的規則。被元件阻擋的請求，其原因為 `custom_rule`，細節則是元件的名稱。

### 路徑的比對方式 {#how-a-path-is-matched}

- 請求的路徑會以兩種方式讀取，兩者都只解碼一次：一種是路由器比對時的樣子（`visitor.routerPath`：去除結尾的 `/`，保留開頭的 `//`、`.`、`..` 與編碼過的 `/`），另一種是解析後的樣子（`visitor.normalizedPath`，將上述部分合併）。因此 `/%61dmin` 與 `/admin/` 在兩種讀法下都是 `/admin`，而 `/x/../admin`、`//admin` 與 `/admin%2F` 對路由器來說是其他路由，解析後則是 `/admin`。「開頭為」永遠不會把空區段視為位於該路徑之下，因此 `/webhooks//x` 不在 `/webhooks` 之下。
- 會拒絕或要求驗證的元件，只要條件在任一種讀法下成立就算符合，所以 `/x/../admin` 仍會被針對 `/admin` 的拒絕條件阻擋；會允許的元件則必須在兩種讀法下都成立才算符合，所以 `/x/../webhooks` 或 `/webhooks/../admin` 無法借用為 `/webhooks` 撰寫的允許條件。反向的路徑條件也遵循相同規則：針對「POST 且不是 `/api`」的拒絕條件會阻擋 `POST /login/../api`。
- 條件中的路徑以解析後的形式撰寫（`%` 跳脫字元、`//`、`.`、`..` 與結尾的 `/` 都會被拒絕）。
- 「等於」會比對整個路徑；「開頭為」則以區段為界，因此 `/webhooks` 會符合 `/webhooks` 與 `/webhooks/github`，但不符合 `/webhooksevil`；匹配樣式中的 `*` 代表任意長度的字元，包括 `/`。
- HTTP 方法 `GET` 也會符合 `HEAD`。

這裡沒有正規表示式，因此條件不可能被弄得很慢；一個匹配樣式最多只能有 8 個 `*`。元件無法讀取查詢字串或 body（`Visitor` 兩者都不保存）。條件無法表達的需求，請撰寫[自己的階段](extending.md#your-own-stage)。

## 測試請求 {#try-a-request}

`PipelineTrial` 會讓一筆範例請求走過某個排列，並說明哪個階段會做出決定、原因為何。只有在記憶體中檢查的階段會執行（IP、User-Agent 與標頭規則、元件，以及聲明如此的應用程式階段）：已儲存的規則、受信任爬蟲、反向 DNS 規則、蜜罐陷阱、探測與過濾器都會略過，因此測試不會計數、儲存或查詢任何東西。您需要提供一個函式，為每個項目建立其階段：

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

`result.steps` 會列出每個階段及其結果：`passed`、`decided`、`skipped`、`off` 或 `not_reached`。

## 儲存順序 {#storing-an-order}

若要讓管理者不必重新部署就能變更順序，請將它儲存為覆蓋在您所設定順序之上的執行期設定。`ArrangePipeline` 會評估新的順序，若有錯誤就拒絕（`PipelineRefusedError`，附帶發現的問題）；否則只會透過 `UpdateSettings` 儲存與組態設定不同的部分（`pipeline.order`、`pipeline.enabled`、`pipeline.disabled`）：

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

在每台伺服器上，以已儲存的設定作為第四個參數建立排列（`PipelineLayout.arrange(configured, builtins, components, { order, enabled, disabled })`），並從 `layout.enabled()` 建立檢查管線；每當 `SettingsUpdated` 表示設定已變更時，就重新建立一次。關閉的階段永遠不會被建立，因此它的建構函式不會耗費任何資源。

## 延伸閱讀 {#see-also}

- [運作原理](how-it-works.md)：各階段及其判定。
- [擴充功能](extending.md)：您自己的階段，它們會向順序檢查描述自己。
- [組態設定](configuration.md#run-time-settings)：用來儲存順序的設定。
