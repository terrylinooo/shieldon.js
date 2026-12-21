# 工作原理

[全部文档](README.md)

本页说明 Shieldon 如何处理一个请求：它使用的术语、它防御的各个层级、每个请求都会经过的检查管道、可能得出的裁决、做出这些裁决的规则与过滤器，以及随之而来的封禁。从这里链接出去的各个页面会完整介绍每个部分。

## 术语 {#terms}

| 术语                                | 含义                                                                                                                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stage（阶段）                       | 检查管道中的一个步骤：一条规则或一个过滤器。                                                                                                                                        |
| Rule（规则）                        | 根据请求本身的特征（地址、User-Agent、请求头、路径）做出判断的阶段。                                                                                                                |
| Filter（过滤器）                    | 根据客户端一段时间内的行为（计数）做出判断的阶段。                                                                                                                                  |
| Component（组件）                   | 由数据构建、无需编写代码的阶段；请参阅[规则组件](rule-components.md)。                                                                                                              |
| Verdict（裁决）                     | 阶段做出的决定：allow（允许）、deny（拒绝）、challenge（质询）或 queue（排队）。                                                                                                    |
| Blocked（已拦截）                   | 得到 allow 以外任何裁决的请求。                                                                                                                                                     |
| Trusted crawler（可信爬虫）         | 经过 DNS 验证的搜索引擎爬虫（Google、Bing 等）。                                                                                                                                    |
| Temporary ban（临时封禁）           | 当某个阶段（通常是过滤器）对访客发起质询时开始的封禁；一段时间后结束，或在访客完成验证码后解除。                                                                                    |
| Permanent ban（永久封禁）           | 不会自行结束、也无法通过验证码解除的封禁：升级封禁、未设置过期时间的手动封禁，或阶段请求的无期限封禁。这些封禁以及带过期时间的手动封禁，可以推送到[边缘防火墙](edge-firewalls.md)。 |
| Manual ban（手动封禁）              | 由管理员创建的封禁（`BanIp`），可以设置过期时间，也可以不设置。验证码无法解除。                                                                                                     |
| Stage-requested ban（阶段请求封禁） | 某个阶段在拒绝请求时请求的封禁，例如蜜罐的封禁：默认持续一天，也可以不设过期时间。                                                                                                  |

## 防御层级 {#layers}

![Shieldon 的防御层级：请求先经过边缘封禁列表（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF），被封禁的客户端在此被丢弃；然后是可选的运行 fail2ban 的服务器层；接着是 JavaScript / TypeScript（Node.js）应用的防火墙中间件与检查管道，返回 allow、deny 403、challenge 验证码或 queue 503；会过期的封禁留在应用中，而永久封禁（由升级产生，默认关闭）和手动封禁会被推送到边缘，并写入供 fail2ban 读取的日志。](../../images/layers.svg)

Shieldon 采用分层防御。从外到内，一个请求依次经过：

- **边缘层**：位于服务器前方的 Cloudflare、AWS WAF、Google Cloud Armor 或 Azure WAF。永久封禁可以推送到这里，让被封禁的客户端在消耗服务器任何资源之前就被丢弃。位于边缘网络之后时，Shieldon 会从边缘服务商的请求头中读取客户端的真实地址。请参阅[边缘防火墙](edge-firewalls.md)。
- **服务器层**（可选）：位于边缘与应用之间的 fail2ban。Shieldon 从不修改服务器自身的防火墙，但你可以自己写几行代码，把每个永久封禁写入 fail2ban 读取的日志，让服务器防火墙在 Node.js 运行之前就丢弃该客户端。这适合访客直接访问的单台服务器；位于边缘网络之后时，服务器只能看到边缘节点的地址。请参阅 [fail2ban](fail2ban.md)。
- **应用层**：Shieldon 运行在你的代码之前。规则根据请求的特征做出判断，过滤器根据客户端的行为做出判断；可疑的客户端会收到验证码并被临时封禁，而持续不停的客户端可以被永久封禁。

## 检查管道 {#the-inspection-pipeline}

![请求在检查管道中的流转过程：各阶段按顺序执行，先是 IP 规则和存储规则，然后是可信爬虫、蜜罐、扫描器探测和其他规则，最后是过滤器；第一个返回裁决的阶段做出决定；allow 让请求进入应用，deny 返回 403，challenge 显示验证码并开始临时封禁，queue 返回 503；没有任何阶段做出决定的请求会被放行。](../../images/pipeline.svg)

每个请求都会由 `VisitorFactory` 构建成一个 `Visitor`（IP、User-Agent、请求头、会话、请求方法、路径）。`Firewall` 让它依次通过 `InspectionPipeline`：即你按顺序传入的各个阶段。第一个返回裁决的阶段做出决定；通过所有阶段的访客会被放行。

Shieldon 自带的顺序（`BuiltinStages.CLASSES`，与 PHP 版默认配置的顺序相同）：

| 阶段                 | 判断依据                                                          |
| -------------------- | ----------------------------------------------------------------- |
| `IpRule`             | IP 允许列表和拒绝列表。                                           |
| `RuleListRule`       | 规则存储中保存的允许和封禁记录。                                  |
| `TrustedBotRule`     | 可信爬虫：经过 DNS 验证的搜索引擎。                               |
| `HoneypotRule`       | 对[诱饵 URL](honeypot.md) 的请求。                                |
| `ProbeRule`          | [漏洞扫描器](scanner-probes.md)尝试访问的路径。                   |
| `UserAgentRule`      | User-Agent。                                                      |
| `HeaderRule`         | 请求头。                                                          |
| `RdnsRule`           | 客户端的反向 DNS 名称。                                           |
| `FrequencyFilter`    | 客户端发送了多少请求。                                            |
| `CookieFilter`       | 客户端是否运行了 [JavaScript Cookie](javascript-cookie.md) 脚本。 |
| `RefererFilter`      | 缺少 `Referer` 的请求。                                           |
| `MultiSessionFilter` | 每个客户端的会话数。                                              |
| `SessionLimitFilter` | 同时在线的访客数。                                                |

只放入你需要的阶段：没有放入的阶段不会带来任何开销。请把规则放在过滤器之前：被允许的 IP 或可信爬虫会跳过其规则之后的所有阶段。`OrderJudge` 会检查一个顺序并指出其中的问题（过滤器排在允许列表之前、开启临时封禁时却遗漏了存储规则……）；请参阅[规则组件](rule-components.md#the-order-check)。没有任何阶段做出决定的请求会得到 `Verdict.undecided()`，即放行：判断裁决时请使用 `isAllowed()` 或其 `action`，切勿与 `Verdict.allow()` 进行比较。

## 裁决 {#verdicts}

| 裁决      | 访客从中间件得到的响应                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------------- |
| allow     | 你的应用。                                                                                                        |
| deny      | 403 拒绝页面。                                                                                                    |
| challenge | 带有[验证码](captcha.md)的 403 页面。完成验证即可解除该访客的临时封禁、重新开始计数，并把访客送回原本请求的页面。 |
| queue     | 提示站点繁忙的 503 页面（在线人数上限）。                                                                         |

要求 JSON 的客户端（其 `Accept` 的第一个类型是 JSON）则会收到 `{"message", "action"}`；当封禁有结束时间时附带 `retry_after` 和 `Retry-After` 响应头，排队时则附带队列位置 `position`。403 页面同样会发送 `Retry-After`，这是刻意的：临时封禁会结束，而这正是客户端本来就会读取的、表示“稍后再来”的响应头。

内部原因代码（例如 `minutely_limit`）永远不会显示，除非你向中间件传入 `showReason: true`：这对技术支持很有用，但也会告诉爬虫它触发了哪一项限制。裁决的详细信息永远不会显示。页面上的文字可以翻译；请参阅[配置](configuration.md#pages-and-translations)。

## 规则 {#rules}

**规则**根据请求的特征做出判断：

- `IpRule`：IPv4、IPv6 地址和 CIDR 网段。允许列表优先；`denyAll` 会拒绝所有未被允许的地址。
- `RuleListRule`：规则存储中的允许和封禁记录（手动允许与封禁、临时封禁、各阶段请求的封禁），以及升级封禁。
- `TrustedBotRule`：Google、Bing、Yahoo、Yandex、Facebook 和 Twitter，以及你添加的任何爬虫，通过反向和正向 DNS 验证。可信爬虫会被放行；冒用其 User-Agent 的冒充者会被拒绝。每个结果都会按地址记住，新地址会在单个客户端和全局的查询预算内验证（`lookupsPerClient`、`lookupsTotal`），因此大量伪造的爬虫也无法让解析器一直忙碌。
- `HoneypotRule`：封禁请求诱饵 URL 的客户端；请参阅[蜜罐](honeypot.md)。
- `ProbeRule`：拒绝漏洞扫描器会尝试的路径，例如 `/.env` 或 `/wp-login.php`，并封禁持续尝试的客户端；请参阅[扫描器探测](scanner-probes.md)。
- `UserAgentRule`：要拒绝的 User-Agent 片段，也可以选择拒绝空的 User-Agent。
- `HeaderRule`：要拒绝的请求头值，以及每个浏览器都会发送、请求必须带有的请求头。
- `RdnsRule`：拒绝你列出的域名下的主机名，也可以选择拒绝没有主机名、或主机名无法反向解析回来的客户端。它在每个请求上都会查询 DNS（按地址缓存），且没有查询预算，因此只应在有其他机制加以限制时使用，例如 CDN 或代理的速率限制。

[配置](configuration.md#the-stages)一页列出了每个阶段的选项。

## 过滤器 {#filters}

**过滤器**在 `CounterStore` 中统计每个客户端的行为，并对超过限制的客户端发起质询：

- `FrequencyFilter`：每秒、每分钟、每小时和每天的请求数；未设置（或设为 `null`）的限制即为关闭。PHP 版的默认值分别为 5、60、1,000 和 5,000。
- `CookieFilter`：由 JavaScript 设置的 Cookie；请参阅 [JavaScript Cookie](javascript-cookie.md)。
- `RefererFilter`：缺少 `Referer` 的请求。
- `MultiSessionFilter`：每个客户端的不同会话数。它需要中间件的 `sessionId` 选项。
- `SessionLimitFilter`：同时在线的访客数。超过上限的访客不会被质询，而是进入排队（503）。访客按会话计数，所以丢弃会话 Cookie 的机器人每个请求都会占用一个新名额：请把频率过滤器放在它前面。

一个客户端指的是一个 IPv4 地址或一个 IPv6 `/64`（`ipv6Prefix`）。所有处理请求的进程都必须共享计数器存储；请参阅[在多台服务器上运行](several-servers.md)。

## 封禁 {#bans}

- **临时封禁**：当 `Firewall` 传入了 `TemporaryBans` 时，被某个阶段质询的访客会被封禁其 `seconds`（3,600，即一小时），在完成验证码或封禁结束之前，每个请求都会看到验证码。如果没有传入，质询只会持续到触发它的统计时间窗口结束为止。
- **升级封禁**（默认关闭）：带有 `Escalation` 的 `RuleListRule` 会永久封禁持续快速发送请求的已封禁访客：`attempts`（10）个请求，每个请求与上一个间隔不超过 `within`（5）秒；暂停超过 `resetAfter`（1,800）秒则重新计数。已封禁访客的每个请求都会对规则存储产生一次写入。请谨慎开启：永久封禁永不过期，而真人也会触发它（反复刷新质询页面的人、每次浏览都会发出多个请求的单页应用、共用同一个 IP 的大量用户、会多次抓取同一链接的社交媒体爬虫）。
- **手动封禁**通过 `BanIp` 创建；请参阅[配置](configuration.md#actions)。验证码无法解除手动封禁。
- **阶段请求的封禁**：[蜜罐](honeypot.md)和[扫描器探测](scanner-probes.md)会请求 `Firewall` 封禁客户端，默认为一天；请为其传入 `RequestedBans` 来存储这些封禁。[你自己的阶段](extending.md#asking-for-a-ban)也可以请求封禁。

封禁由 `RuleListRule` 读取：没有它，临时封禁虽会被存储，却不会有任何东西执行它们。永久封禁可以推送到[边缘防火墙](edge-firewalls.md)和 [fail2ban](fail2ban.md)。

## 事件 {#events}

为 `Firewall` 和各个动作传入一个 `EventDispatcher`，就能得知它们做了什么：来自防火墙的 `IpBanned`、`BanEscalated` 和 `VisitorBlocked`，来自 `ResolveChallenge` 的 `CaptchaPassed`，以及各个[动作](configuration.md#actions)的事件。[告警](alerts.md)就是这些事件的监听器，[fail2ban](fail2ban.md) 日志也是。

## 另请参阅 {#see-also}

- [规则组件](rule-components.md)：顺序检查和由数据构建的阶段。
- [配置](configuration.md)：规则、过滤器和封禁的所有选项。
- [已知限制](known-limitations.md)。
