# 在多台服务器上运行

[全部文档](README.md)

只要共享下文所述的状态，Shieldon 在单个进程和多个进程中的运行方式完全相同：无论是 cluster、PM2、多个容器，还是负载均衡器之后的多台服务器。本页列出各项状态存放在哪里、哪些必须共享、未共享时会出现什么问题，以及如何跨服务器运行定时任务和信任代理。

单个进程不需要以上任何配置：内存存储和 SQLite 存储即可正常工作。

## 简要说明 {#in-short}

所有处理请求的进程必须共享同一个规则存储和同一个计数器存储，并且自托管的验证码驱动在每个进程中都需要使用相同的密钥。否则每个进程都会各自计数，客户端只需将请求分散到多个进程上就能绕过限制。请通过一个定时任务来运行清理、告警汇总和边缘同步，而不要放在请求路径上执行。

## 各项状态的存放位置 {#what-state-lives-where}

| 状态                                                                                                                                                                  | 存放位置                                                                  | 共享方式                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 规则（封禁、允许记录、临时封禁及其升级封禁的尝试次数）                                                                                                                | `RuleRepository`：`SqlRuleRepository`，数据表 `shieldon_rules`            | 数据库                                                        |
| 日志                                                                                                                                                                  | `LogRepository`：`SqlLogRepository`，数据表 `shieldon_logs`               | 数据库                                                        |
| 运行时设置、管道顺序和开关                                                                                                                                            | `SettingsRepository`：`SqlSettingsRepository`，数据表 `shieldon_settings` | 数据库；你自己对它们的缓存必须在收到 `SettingsUpdated` 时刷新 |
| 边缘同步状态（上次运行时间、已持有的条目）                                                                                                                            | `EdgeStateRepository`：`SqlEdgeStateRepository`                           | 数据库                                                        |
| 过滤器计数器（频率、Cookie、Referer、多会话）、封禁前统计的探测次数、会话上限池、已使用的验证码令牌、滑块的失败次数限制、质询表单的限制、可信爬虫的查询预算、告警限流 | `CounterStore`：`SqlCounterStore`，或基于 `Cache` 的 `CacheCounterStore`  | 数据库，或所有进程都能访问的缓存                              |
| 可信爬虫规则和 rDNS 规则的 DNS 解析结果                                                                                                                               | `CachedResolver` 的 `Cache`                                               | 无需共享：进程内缓存最多只是重新查询一次                      |
| 验证码令牌                                                                                                                                                            | 访客的表单，使用驱动的密钥签名                                            | 每个进程使用相同的密钥                                        |
| 滑块背景图的缩放副本                                                                                                                                                  | 进程内，以及每台服务器本地磁盘上的 `cacheDirectory`                       | 无需共享：每个进程只解码一次图片                              |
| 蜜罐诱饵文件                                                                                                                                                          | `TrapFile` 的路径                                                         | 随部署分发：每台服务器获得相同的文件                          |

图片验证码、工作量证明和滑块拼图都不在会话中保存任何内容：它们的令牌针对访客的 IP 签名，并在计数器存储中标记为已使用，因此只有当两个进程拥有相同的密钥和相同的计数器存储时，一个进程签发的令牌才会被另一个进程接受。滑块的失败次数限制同样存放在计数器存储中。reCAPTCHA 和 Turnstile 则交由服务商校验。

## 必须共享的内容 {#what-must-be-shared}

- **同一个规则存储**，供所有进程使用：位于同一个数据库上的 SQL 存储。每次部署时创建一次数据表即可（`SqlSchema.create()` 是幂等的）。
- **同一个计数器存储**，供所有进程使用：位于同一个数据库上的 `SqlCounterStore`（原子操作），或基于所有进程都能访问的缓存的 `CacheCounterStore`：同一主机上的多个进程可使用共享目录中的 `FileCache`，跨主机则可使用你自己基于 Redis 或 Memcached 编写的适配器。
- **中间件的 `counters`。** 质询表单的速率限制在中间件自己的存储中计数；除非你将共享存储作为 `counters` 传入，否则它使用的是进程内存储。
- **相同的验证码密钥**，所有进程都需一致（同时还需要相同的计数器存储，见上文）。
- **会话 ID。** 会话过滤器（`MultiSessionFilter`、`SessionLimitFilter`）按中间件的 `sessionId` 提供的会话 ID 计数，从不依赖会话中保存的内容。每个进程都必须从访客的 Cookie 中读取到相同的 ID；它们需要的是共享的计数器存储，而不是共享的会话存储或粘性会话（sticky sessions）。

## 未共享时会出现的问题 {#what-breaks-when-it-is-not}

- **计数器位于各进程的内存中**（`InMemoryCounterStore`、`MapCache`）。每个进程各自计数。攻击者只要将请求分散到 N 个进程上，就能在触发过滤器之前发送 N 倍于限制的请求；在一个进程中已使用过的验证码令牌，在另一个进程中会被再次接受；并且每个进程都会消耗各自的可信爬虫查询预算。
- **规则位于各进程的内存中**（`InMemoryRuleRepository`）。在一个进程中作出的封禁，其他进程并不知道。
- **多个进程共用 `node:sqlite`。** 它的调用是同步的，因此当一条语句在等待另一个进程的锁时，整个事件循环都会随之等待；请参阅[存储](storage.md)。请使用较短的 `timeout` 和 WAL，或者改用 MySQL 或 PostgreSQL。
- **每个进程使用不同的验证码密钥。** 在一个进程中签名的令牌会被另一个进程拒绝。

## 定时调度 {#scheduling}

作用于共享存储或云服务商的任务，每个集群只运行一次：在一台服务器上通过 cron 运行，或者使用你自己的锁。

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- 边缘同步（`EdgeSync.run()`，参见[边缘防火墙](edge-firewalls.md)）每五分钟运行一次，每个列表同一时间只运行一个实例。
- 刷新后的边缘网段（`EdgeRanges.write()`）是本地磁盘上的文件：请在每台服务器上都刷新，或者将该目录放在服务器共享的存储上。

## 负载均衡器与边缘之后的可信代理 {#trusted-proxies-behind-a-load-balancer-and-an-edge}

客户端的地址必须在每一跳中都得以保留：

- **仅有负载均衡器。** 列出它的地址或子网：`new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`。
- **负载均衡器前方还有边缘（Cloudflare、CloudFront、Google、Azure Front Door）。** 为该边缘构建访客，并将负载均衡器的子网列为 `proxies`：`VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`。Shieldon 随后会同时信任边缘的网段和你的负载均衡器，并从右向左跳过这两层读取 `X-Forwarded-For`。请参阅[边缘防火墙](edge-firewalls.md#the-real-client-ip-behind-an-edge)。
- 请确保服务器只能通过负载均衡器访问，否则客户端可以直接连接服务器，并在请求头中填写任意地址。
- 将各服务器、负载均衡器以及 NAT 网关的地址列入边缘同步的 `neverBlock` 和 IP 允许列表中，以免它们被推送到边缘或被封禁。

## 另请参阅 {#see-also}

- [存储](storage.md)。
- [安装](installation.md)。
