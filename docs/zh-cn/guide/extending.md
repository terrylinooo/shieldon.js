# 扩展

[全部文档](README.md)

Shieldon 的各个部件都位于小巧的契约之后，因此你可以添加自己的实现：阶段、验证码驱动、设置、存储、告警渠道和解析器。本页逐一介绍，并说明防火墙对它们有哪些要求。

## 自定义阶段 {#your-own-stage}

实现 `Stage`：`inspect(visitor)` 返回一个 `Verdict` 表示作出裁决，或返回 `null` 交给下一个阶段判断，可以同步返回，也可以返回 Promise。请为它的裁决指定 `Reason.CustomRule`，并在 detail 中说明匹配到了哪条规则。如果它按访客计数，请添加 `reset(visitor)` 方法（`Resettable`），这样访客通过验证码后计数会重新开始。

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

当没有任何阶段作出裁决时，管道的裁决为 `Verdict.undecided()`，其动作为 `Action.Allow`：请使用 `isAllowed()` 或检查其 `action` 来判断裁决，切勿拿它与 `Verdict.allow()` 进行比较。

### 描述你的阶段 {#describing-your-stage}

一个返回 `StageDescription` 的静态方法 `describe()` 可以为阶段提供 ID、名称、它作出的裁决以及它的开销，无需构建该阶段即可读取；`OrderJudge` 依据它来评估顺序：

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

### 请求封禁 {#asking-for-a-ban}

阶段可以像蜜罐和扫描器探测那样，请求防火墙封禁访客：返回 `Verdict.deny(reason, { ban: BanRequest.for(3600) })`（或 `BanRequest.forGood()`），并在描述中声明 `bans: true`。请为 `Firewall` 提供一个 `RequestedBans` 来存储这些封禁；内部地址永远不会被封禁。`BanRequest.for(3600).waitingFor(3, 600)` 会等到该地址在 600 秒内发出第三个这样的请求时才封禁；`RequestedBans` 在你提供给它的计数器存储（`{ counters }`）中计数，如果没有提供，则在第一次就封禁。该封禁会以 `stage_ban` 的形式发出[告警](alerts.md)。

## 自定义验证码 {#your-own-captcha}

实现 `CaptchaInterface`；请参阅[验证码驱动](captcha.md#your-own-driver)。

## 自定义设置 {#your-own-settings}

将你自己的设置添加到结构定义中，这样 `UpdateSettings` 会像对待 Shieldon 的设置一样校验并存储它们，`Settings.resolve()` 也会为它们提供类型：

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

每个设置都有类型（`Bool`、`Int`、`NullableInt`、`String`、`NullableString`、`Strings`、`IpRanges`、`Names`、`Secret`），并且可以带有一个范围（`min`、`max`）、每个字符串都必须匹配的 `pattern`，或者唯一允许的 `choices`。请将同一个结构定义同时传给 `UpdateSettings` 和 `Settings.resolve()`；请参阅[配置](configuration.md#run-time-settings)。

## 自定义存储 {#your-own-stores}

实现这些契约（`RuleRepository`、`CounterStore`、`LogRepository`、`SettingsRepository`、`EdgeStateRepository`、`Cache`、`HostnameResolver`、`Clock`）：每个执行 I/O 的方法都返回 Promise。`test/contracts/` 下的契约测试展示了每个实现必须做到的事情。

- 基于 Redis 或 Memcached 的 `Cache` 可以为 `CacheCounterStore` 和 `CachedResolver` 提供一个所有进程共享的存储；请参阅[在多台服务器上运行](several-servers.md)。
- `AlertSender` 是你自己的告警渠道；请参阅[告警通知](alerts.md#other-channels)。
- `EdgeBlocklist` 是你自己的边缘防火墙：按名称将它传给 `EdgeSync`，与内置的边缘防火墙并列。
- `AppRoutes` 告诉扫描器探测你的路由器提供了哪些路径；请参阅[扫描器探测](scanner-probes.md#a-route-of-your-app-always-wins)。

## 另请参阅 {#see-also}

- [工作原理](how-it-works.md)：你的阶段所加入的检查管道。
- [规则组件](rule-components.md)：你的阶段描述所服务的顺序检查，以及由数据构建的阶段。
