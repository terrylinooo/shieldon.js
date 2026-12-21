# 已知限制

[全部文档](README.md)

Shieldon for JavaScript 不做的事情，或者在使用前应当了解其权衡的地方。

- **封禁按地址，计数按网段。** 临时封禁与升级封禁针对单个 IP 地址生效，而过滤器按 `/64` 网段（`ipv6Prefix`）对 IPv6 客户端计数。在自己的 `/64` 内轮换地址的客户端由于共享计数，会立即再次触发过滤器，但每个新地址都会得到各自的封禁。
- **防火墙采用故障关闭（fail-closed）策略。** 如果某个存储不可用，经过中间件的请求会直接失败（500，或 `next(error)`），而不会在未经检查的情况下放行。
- **`node:sqlite` 是同步的。** 当一条语句在等待另一个进程的锁时，整个事件循环都会随之等待；请参阅[存储](storage.md)。多个进程请使用 MySQL 或 PostgreSQL。
- **DNS 查询需要等待解析器。** 可信爬虫规则和 rDNS 规则会等待解析结果（每次尝试最长为 `SystemResolver` 的 `timeout`，默认 2 秒），然后请求才会继续。查询预算和 `CachedResolver` 限制了它们的影响；请将超时时间保持在较短水平，或运行本地缓存解析器。
- **没有管理面板、REST API 或 MCP 服务器。** 它们属于 PHP 包的 Laravel 集成，并未移植。它们所使用的动作、设置、顺序检查和组件已经移植：请参阅[配置](configuration.md)和[规则组件](rule-components.md)。
- **组件**无法读取查询字符串或请求体（`Visitor` 不包含这两者）。
- **页面是内置的。** 中间件的页面是带有可翻译文本的纯 HTML。如需使用自己的页面，请直接调用 `Firewall` 并自行响应裁决；请参阅[中间件](middleware.md#answering-the-verdict-yourself)。
- **Shieldon 绝不会修改服务器自身的防火墙。** Node.js 不应以 root 身份运行，因此在设计上不会触碰 nftables 和 iptables。如需在 Node.js 运行之前就丢弃被封禁的客户端，请使用[边缘防火墙](edge-firewalls.md)，或者在访客直连的单台服务器上使用 [fail2ban](fail2ban.md)。

## 另请参阅 {#see-also}

- [PORTING.md](../../../PORTING.md)：与 PHP 有意不同的每一处。
- [CHANGELOG.md](../../../CHANGELOG.md)。
