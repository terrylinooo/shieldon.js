# 规则组件

[全部文档](README.md)

在 PHP 包中，管理面板的“规则组件”页面用于调整各个检查阶段的顺序、控制其开关、在保存前校验每一种顺序、无需编写代码即可创建新组件，以及让请求在检查管道中试运行。管理面板并未移植，但它背后的每一部分都已移植。本页介绍阶段 ID、顺序检查、基于数据构建的组件、请求试运行，以及将顺序作为运行时设置保存。各个阶段本身的说明请参阅[工作原理](how-it-works.md)。

## 阶段 ID {#stage-ids}

每个声明了自身属性的阶段（`static describe()`，请参阅[扩展](extending.md#describing-your-stage)）都有一个 ID、一个类型（规则、过滤器或自定义）、它可能给出的裁决，以及它在单次请求上的开销（内存检查、一次存储查询、计数器写入或 DNS 查询）。内置 ID 包括 `ip`、`rule_list`、`trusted_bots`、`honeypot`、`probes`、`user_agent`、`header`、`rdns`、`frequency`、`cookie`、`referer`、`multi_session` 和 `session_limit`；组件的 ID 为 `component:<id>`。

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## 顺序检查 {#the-order-check}

`OrderJudge` 会校验一种顺序并列出它发现的问题，每一项都是一个 `OrderFinding`，包含 `problem`、出问题的阶段 `stage` 以及涉及的另一个阶段 `other`；`isError()` 表示它是错误还是警告。请在测试中或启动时校验你的检查管道顺序。`PipelineLayout` 按顺序保存各个阶段，每个阶段处于开启或关闭状态：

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

有些规则根据阶段声明的行为，适用于所有阶段：

| 检查结果                                               | 级别                                                  | 原因                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 可以放行的阶段排在过滤器之后                           | Shieldon 自身的阶段为 error，组件或应用阶段为 warning | 原本应放行的访客会先被计数，并可能先受到质询。组件有时可能是有意为之（先对所有人计数，再让某个 API 跳过 Cookie 检查）。 |
| 会拒绝或质询（非过滤器且不能放行）的阶段排在过滤器之后 | warning                                               | 请求会先被计数，过滤器可能抢先对其质询或封禁。                                                                          |
| 不能放行的 DNS 查询排在开销更低的拒绝阶段之前          | warning                                               | 本可由低开销阶段直接拒绝的请求，却要消耗一次查询。                                                                      |
| 所有阶段均处于关闭状态                                 | warning                                               | 所有请求都会被放行。                                                                                                    |

另一些规则按阶段 ID 保护管理员对 Shieldon 自身阶段的预期：

| 检查结果                                                                                     | 级别                                       | 原因                                                   |
| -------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------ |
| 已存储规则（`rule_list`）排在 IP 规则及可放行阶段（见下一行）之外的拦截阶段（非过滤器）之后  | error                                      | 通过 `AllowIp` 允许的地址仍可能被拦截。                |
| 除 IP 规则外，可放行的阶段排在已存储规则之前                                                 | 可信爬虫为 error，组件或应用阶段为 warning | 被它放行的请求会绕过手动封禁和临时封禁。               |
| IP 规则（`ip`）排在已存储规则之外的拦截阶段之后                                              | error                                      | 它的允许列表不再优先生效。                             |
| 已存储规则排在 IP 规则之前                                                                   | warning                                    | 封禁会优先于 IP 允许列表生效。                         |
| 可放行的组件或应用阶段排在 IP 规则之前                                                       | warning                                    | 被它放行的请求会跳过 IP 拒绝列表。                     |
| 除 IP 规则、已存储规则和请求封禁的阶段外，会拦截（非过滤器）且不能放行的阶段排在可信爬虫之前 | warning                                    | 它命中的真实搜索引擎在通过验证之前就会被拦截。         |
| 请求封禁的阶段（蜜罐、扫描器探测）排在 IP 规则和已存储规则之外的可放行阶段之前               | warning                                    | 原本会被该阶段放行的对象（例如可信爬虫）反而会被封禁。 |
| 在线人数限制前面没有频率过滤器                                                               | warning                                    | 丢弃 Cookie 的机器人每次请求都会占用一个名额。         |
| 临时封禁开启时，已存储规则处于关闭状态                                                       | warning                                    | 封禁会被保存，但没有任何阶段据此拦截。                 |

因此，请像 Shieldon 默认提供的顺序那样，将[蜜罐](honeypot.md#where-it-sits-in-the-order)和[扫描器探测](scanner-probes.md#hits-that-do-not-ban)保持在 IP 规则、已存储规则和可信爬虫之后。`orderProblemNeedsConfirmation(problem)` 会指出会放宽防火墙限制的检查结果（关闭所有阶段、在临时封禁开启时关闭已存储规则、将可放行的组件或应用阶段放在已存储规则或 IP 规则之前），以便你自己的管理界面在保存这样的顺序之前再次要求输入密码。

## 基于数据构建的组件 {#components-built-from-data}

组件是基于数据而非代码构建的阶段：包括名称、用途说明、1 到 20 个条件、请求需要满足全部条件还是任一条件，以及之后对它执行放行、拒绝还是质询。条件可以读取路径、请求方法、请求头（是否发送、等于、包含）、User-Agent（包含、等于）或地址（位于某个 IPv4 或 IPv6 网段内），并且可以取反。请将组件保存在你自己的存储中（结构与 PHP 包的 `shieldon_components` 数据表相同），并将每个组件作为一个 `ComponentStage` 运行：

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

当数据不符合要求时，`Component.fromArray()` 会抛出 `InvalidComponentError`，并指出出错的字段（`conditions.2.value`），因此手动编辑过的记录绝不会悄无声息地变成一条更弱的规则。被组件拦截的请求，其原因为 `custom_rule`，详情为该组件的名称。

### 路径匹配规则 {#how-a-path-is-matched}

- 请求路径会以两种方式读取，两者都只解码一次：一种是路由器匹配时的形式（`visitor.routerPath`：去掉末尾的 `/`，保留开头的 `//`、`.`、`..` 以及编码后的 `/`），另一种是规范化解析后的形式（`visitor.normalizedPath`，上述片段会被折叠）。因此 `/%61dmin` 和 `/admin/` 无论哪种方式都是 `/admin`；而 `/x/../admin`、`//admin` 和 `/admin%2F` 在路由器看来是不同的路由，规范化解析后则都是 `/admin`。“Starts with”（前缀匹配）绝不会把空路径段视为位于该路径之下，因此 `/webhooks//x` 不在 `/webhooks` 之下。
- 拒绝或质询的组件只要在任一种读取形式下满足条件就会命中，因此对 `/admin` 的拒绝规则依然会拦截 `/x/../admin`；放行的组件则必须在两种形式下都满足条件才会命中，因此 `/x/../webhooks` 或 `/webhooks/../admin` 无法借用为 `/webhooks` 编写的放行规则。取反的路径条件遵循同样的原则：对“POST 且非 `/api`”的拒绝规则会拦截 `POST /login/../api`。
- 条件中的路径必须以规范化后的形式书写（包含 `%` 转义、`//`、`.`、`..` 或以 `/` 结尾的路径都会被拒绝）。
- “Is”（等于）比对完整路径；“starts with”（前缀匹配）以路径段为边界，因此 `/webhooks` 会匹配 `/webhooks` 和 `/webhooks/github`，但不会匹配 `/webhooksevil`；模式中的 `*` 代表任意长度的字符序列，包括 `/`。
- `GET` 方法同时也会匹配 `HEAD`。

组件不使用正则表达式，因此条件不可能被构造得很慢；每个模式最多包含 8 个 `*`。组件无法读取查询字符串或请求体（`Visitor` 不保存这两者）。条件无法表达的逻辑，请编写[自定义阶段](extending.md#your-own-stage)。

## 试运行请求 {#try-a-request}

`PipelineTrial` 会让一个示例请求在某个布局中运行，并告诉你由哪个阶段作出裁决以及原因。只有在内存中完成判断的阶段才会运行（IP、User-Agent 和请求头规则、组件，以及声明了这一点的应用阶段）：已存储规则、可信爬虫、反向 DNS 规则、蜜罐、扫描器探测和过滤器都会被跳过，因此试运行不会计数、不会写入存储，也不会发起任何查询。你需要提供一个函数，用于为每个条目构建对应的阶段：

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

`result.steps` 会列出每个阶段及其结果：`passed`、`decided`、`skipped`、`off` 或 `not_reached`。

## 保存顺序 {#storing-an-order}

如果希望管理员无需重新部署就能修改顺序，请将其作为覆盖于配置顺序之上的运行时设置保存。`ArrangePipeline` 会校验新顺序，并拒绝包含错误的顺序（抛出带有检查结果的 `PipelineRefusedError`）；否则它会通过 `UpdateSettings`，只保存与配置不同的部分（`pipeline.order`、`pipeline.enabled`、`pipeline.disabled`）：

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

在每台服务器上，将已保存的设置作为第四个参数来构建布局（`PipelineLayout.arrange(configured, builtins, components, { order, enabled, disabled })`），并根据 `layout.enabled()` 构建检查管道；每当 `SettingsUpdated` 表明设置有变化时，就重新构建一次。处于关闭状态的阶段永远不会被构建，因此它的构造函数不会产生任何开销。

## 另请参阅 {#see-also}

- [工作原理](how-it-works.md)：各个阶段及其裁决。
- [扩展](extending.md)：自定义阶段，它们会向顺序检查声明自身属性。
- [配置](configuration.md#run-time-settings)：用于保存顺序的设置。
