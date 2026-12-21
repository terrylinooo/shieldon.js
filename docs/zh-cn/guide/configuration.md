# 配置

[全部文档](README.md)

Shieldon 没有配置文件：你在启动时用代码一次性构建每个阶段、存储和动作，并传入各自的选项。本页列出每个阶段的选项，说明哪些设置可以在运行时修改、如何将它们叠加到静态配置之上，介绍用于封禁、允许和重置的动作，并讲解面向访客的页面及其翻译。中间件本身的选项请参阅[中间件](middleware.md#options)。

## 阶段 {#the-stages}

每个阶段都以对象形式接收选项。每个选项都有默认值，所以传入 `{}`（或什么都不传）即可，只是阶段所需的存储和解析器除外。

| 阶段                 | 构建方式                                                 | 选项（默认值）                                                                                                                                                                                                |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`、`deny`：地址和 CIDR 网段（无）；`denyAll`：拒绝所有未被允许的地址（`false`）。                                                                                                                       |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | 传入 `Escalation` 以开启升级封禁（无）：`attempts`（10）、`within`（5）、`resetAfter`（1,800）。                                                                                                              |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots`（`TrustedBot.defaults()`）、`denyImpostors`（`true`）、`lookupsPerClient`（10）、`lookupsTotal`（100；`null` 表示不限）、`rememberVerified`（3,600）、`rememberImpostors`（300）、`ipv6Prefix`（64）。 |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds`（86,400；`null` 表示永久）、`crawlers`（无）、`banCrossSite`（`false`）。请参阅[蜜罐](honeypot.md)。                                                                                             |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds`（86,400；`null` 表示永久）、`banAfter`（3）、`banWindow`（600）、`crawlers`（无）、`banCrossSite`（`false`）、`routes`（无）。请参阅[扫描器探测](scanner-probes.md)。                            |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`：User-Agent 片段（无）；`denyEmpty`（`false`）。                                                                                                                                                       |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`：请求头名称对应一个或多个片段（无）；`require`：每个请求都必须发送的请求头（无）。                                                                                                                     |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`：域名（无）；`requireHostname`（`false`）；`requireForwardMatch`（`false`）。                                                                                                                          |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`、`perMinute`、`perHour`、`perDay`（未设置或为 `null` 时关闭）；`ipv6Prefix`（64）。                                                                                                               |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name`（`ssjd`）、`value`（`1`）、`limit`（5）、`window`（3,600）、`ipv6Prefix`（64）。请参阅 [JavaScript Cookie](javascript-cookie.md)。                                                                     |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit`（10）、`window`（3,600）、`ipv6Prefix`（64）。                                                                                                                                                        |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit`（5）、`window`（3,600）、`ipv6Prefix`（64）。                                                                                                                                                         |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit`（1,000）、`period`（最后一次请求后视为在线的 300 秒）、`ipv6Prefix`（64）。                                                                                                                           |

`TrustedBotRule` 和 `RdnsRule` 的解析器是一个 `HostnameResolver`：`new CachedResolver(new SystemResolver(), cache)` 会通过 `node:dns` 带超时地查询 DNS，并把结果缓存在任意 `Cache` 中。`Firewall` 接收 `temporaryBans`（`new TemporaryBans(rules, clock, 3600)`）、`requestedBans`（`new RequestedBans(rules, clock, { counters })`）、`events` 和 `clock`。超出范围的选项会在构建阶段时抛出 `InvalidArgumentError`，因此拼写错误会在启动时就失败，而不是等到处理请求时。

## 运行时设置 {#run-time-settings}

PHP 版的管理面板无需重新部署即可修改部分选项。该面板属于 Laravel 集成的一部分，没有移植过来，但它所调用的部分已经移植：设置、设置的结构定义以及各个动作。你可以基于它们构建自己的管理界面、CLI 或 API。

`Settings.resolve(staticConfig, stored, schema)` 会把存储的设置（一个 `SettingsRepository`）按键名分段嵌套地叠加到你的静态配置之上，并为结构定义中已知的每个键转换类型：像 `"60"` 这样的环境变量字符串会变成 `60`，`"false"` 会变成 `false`。不符合其设置项的值会被拒绝，抛出指明该设置项（`error.key`）的 `InvalidSettingError`，而不是被跳过，因此手动编辑过的存储永远不会悄悄削弱防火墙。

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

- `SettingsSchema.defaults()` 列出了管理员可以修改的键（IP 列表、过滤器的限制、封禁、蜜罐与探测的封禁、验证码驱动名称、页面、日志保留期、告警类型、边缘配置以及管道顺序）。凡是指定类、连接或文件的设置都刻意保持为静态。你也可以添加自己的设置；请参阅[扩展](extending.md#your-own-settings)。
- `UpdateSettings` 会在写入任何内容之前检查完整的结果（类型错误的范围、前后颠倒的升级封禁时间窗口），并把结果交给你的 `check` 回调，处理只有你的应用才能判断的情况。只要有值被拒绝，就不会写入或通知任何内容。
- 这些设置供你的阶段使用：构建阶段时读取它们（`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`），并在 `SettingsUpdated` 表示设置已变更时重新构建管道。
- **凭据**：边缘服务商的密钥（`edge.providers.cloudflare.api_token`……）可以存储，但需由你作为 `secrets` 传给 `UpdateSettings` 的 `SecretBox` 加密封装；没有它，这些值会被拒绝。`await settings.secret(key, box)` 会把其中一个解开为 `Secret`。`SecretBox` 只有两个方法 `seal()` 和 `open()`，例如使用 `node:crypto` 的 AES-256-GCM 加上来自密钥管理服务的密钥；当 `open()` 无法验证某个值时，会抛出 `UnreadableSecretError.sealedElsewhere()`，其错误信息只指明设置项，绝不包含值本身。

## 动作 {#actions}

每个动作都是一个只有一个 `run()` 方法的类，构造时传入所需的存储，以及可选的 `EventDispatcher`，用于得知它做了什么：

| 动作               | 作用                                                                            | 事件              |
| ------------------ | ------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | 封禁一个地址，持续 `seconds` 秒或永久。验证码无法解除。会取代已有的允许记录。   | `IpBanned`        |
| `UnbanIp`          | 解除一个地址的封禁，无论临时还是永久；不影响允许记录。                          | `IpUnbanned`      |
| `AllowIp`          | 允许一个地址，持续 `seconds` 秒或永久：它会跳过 `RuleListRule` 之后的所有阶段。 | `IpAllowed`       |
| `RevokeAllow`      | 撤销一个地址的允许记录；不影响封禁。                                            | `AllowRevoked`    |
| `ResetCounters`    | 重新开始一个地址的过滤器计数，与完成验证码的效果相同。                          | `CountersReset`   |
| `PruneExpired`     | 删除过期的规则和超过保留期的日志。属于定时任务。                                | `ExpiredPruned`   |
| `ResolveChallenge` | 检查被质询访客的答案（由中间件调用）。                                          | `CaptchaPassed`   |
| `UpdateSettings`   | 存储运行时设置，并依据结构定义进行检查。                                        | `SettingsUpdated` |
| `ArrangePipeline`  | 存储新的阶段顺序；若 `OrderJudge` 发现错误则拒绝。                              | `SettingsUpdated` |
| `KeepOffEdge`      | 把地址加入 `edge.never_block` 设置，让下一次边缘同步将其移除。                  | `SettingsUpdated` |
| `SyncEdge`         | 把永久封禁推送到边缘防火墙，并记录本次运行。                                    | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

地址可以用任何写法传入，并以规范形式存储（`2001:DB8::1` 存为 `2001:db8::1`）；无效的地址，或时长不在一秒到一百年之间，都会以 `InvalidArgumentError` 拒绝。

## 页面与翻译 {#pages-and-translations}

质询页面、拒绝页面和排队页面都是由中间件生成的纯 HTML，默认为英文。可以通过中间件的选项翻译它们：

- `locale`：页面和验证码的语言（一个值，或按请求返回的 `(req, res) => value`），会写入 `<html lang>`。从右往左书写的语言（阿拉伯语、希伯来语、波斯语……）还会设置 `dir="rtl"`。
- `texts`：页面文字，键名与 `PAGE_TEXTS` 相同（`challenge.heading`、`rejection.message`、`queue.position`……）；未提供的键保留英文文字。
- `captchaTexts`：验证码驱动的文字（`image.label`、`pow.working`、`slider.hint`……；请参阅 `FormOptions`）。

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

`contactUrl` 会为误被拦截的人添加一个链接：可以是 `http(s)` 或 `mailto` URL，也可以是路径。`showReason: true` 会在页面和 JSON 中加入原因代码，例如 `minutely_limit`；请参阅[裁决](how-it-works.md#verdicts)。如果要使用自己的页面，请自行调用 `Firewall` 并响应其裁决；请参阅[中间件](middleware.md#answering-the-verdict-yourself)。

## 另请参阅 {#see-also}

- [安装](installation.md)。
- [中间件](middleware.md)：中间件的选项。
- [扩展](extending.md#your-own-settings)：自定义设置。
