# 擴充功能

[所有文件](README.md)

Shieldon 的各個元件都建立在小巧的契約之上，因此您可以加入自己的實作：階段、驗證碼驅動程式、設定、儲存區、警報通知管道與解析器。本頁逐一說明，並列出防火牆對它們的期望。

## 自訂階段 {#your-own-stage}

實作 `Stage`：`inspect(visitor)` 回傳 `Verdict` 以做出判定，或回傳 `null` 交由下一個階段判定，可同步回傳，也可回傳 Promise。請為它的判定指定 `Reason.CustomRule`，並在 detail 中說明符合的是哪一條規則。若它針對每位訪客計數（`Resettable`），請加上 `reset(visitor)` 方法，讓解開驗證碼後重新開始計數。

```ts
import { Reason, Verdict, type Stage, type Visitor } from 'shieldon';

export class BlockWpLoginProbes implements Stage {
  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/wp-login.php')
      ? Verdict.deny(Reason.CustomRule, { detail: 'probe for WordPress' })
      : null;
  }
}
```

當沒有任何階段做出判定時，檢查管線的判定為 `Verdict.undecided()`，其動作為 `Action.Allow`：請以 `isAllowed()` 或其 `action` 檢查判定，切勿拿它與 `Verdict.allow()` 比較。

### 描述您的階段 {#describing-your-stage}

一個回傳 `StageDescription` 的靜態 `describe()` 方法，可以為階段提供 ID、名稱、它所做的判定以及它的成本，而且不必建立該階段就能讀取；`OrderJudge` 便依據它來評判順序：

```ts
import { Action, StageCost, StageDescription, StageKind } from 'shieldon';

export class BlockCountries {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'app.countries',
      name: 'Countries',
      description: 'Denies requests from the blocked countries. One GeoIP lookup in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  // inspect(visitor) { ... }
}
```

### 要求封鎖 {#asking-for-a-ban}

階段可以要求防火牆封鎖該訪客，就像蜜罐陷阱與掃描器探測那樣：回傳 `Verdict.deny(reason, { ban: BanRequest.for(3600) })`（或 `BanRequest.forGood()`），並以 `bans: true` 描述它。請為 `Firewall` 提供一個 `RequestedBans` 來儲存這些封鎖；內部位址永遠不會被封鎖。`BanRequest.for(3600).waitingFor(3, 600)` 會等到同一位址在 600 秒內第三次發出這類請求時才封鎖；`RequestedBans` 會在您提供的計數器儲存區（`{ counters }`）中計數，若沒有提供則在第一次就封鎖。此封鎖會以 `stage_ban` 發出[警報](alerts.md)。

## 自訂驗證碼 {#your-own-captcha}

實作 `CaptchaInterface`；請參閱[驗證碼驅動程式](captcha.md#your-own-driver)。

## 自訂設定 {#your-own-settings}

將您自己的設定加入結構描述，讓 `UpdateSettings` 像處理 Shieldon 的設定一樣檢查並儲存它們，並由 `Settings.resolve()` 賦予型別：

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

每個設定都有型別（`Bool`、`Int`、`NullableInt`、`String`、`NullableString`、`Strings`、`IpRanges`、`Names`、`Secret`），並可帶有範圍（`min`、`max`）、每個字串都必須符合的 `pattern`，或唯一允許的選項 `choices`。請將同一個結構描述同時交給 `UpdateSettings` 與 `Settings.resolve()`；請參閱[組態設定](configuration.md#run-time-settings)。

## 自訂儲存區 {#your-own-stores}

實作這些契約（`RuleRepository`、`CounterStore`、`LogRepository`、`SettingsRepository`、`EdgeStateRepository`、`Cache`、`HostnameResolver`、`Clock`）：每個進行 I/O 的方法都回傳 Promise。`test/contracts/` 下的契約測試說明了每個實作必須做到的事。

- 建立在 Redis 或 Memcached 之上的 `Cache`，可為 `CacheCounterStore` 與 `CachedResolver` 提供所有行程共用的儲存區；請參閱[多伺服器部署](several-servers.md)。
- `AlertSender` 是您自訂的通知管道；請參閱[警報通知](alerts.md#other-channels)。
- `EdgeBlocklist` 是您自訂的邊緣防火牆：以名稱將它交給 `EdgeSync`，與內建的放在一起。
- `AppRoutes` 會告訴掃描器探測您的路由器提供哪些路徑；請參閱[掃描器探測](scanner-probes.md#a-route-of-your-app-always-wins)。

## 延伸閱讀 {#see-also}

- [運作原理](how-it-works.md)：您的階段所加入的檢查管線。
- [規則元件](rule-components.md)：您階段的描述所供給的順序檢查，以及由資料建立的階段。
