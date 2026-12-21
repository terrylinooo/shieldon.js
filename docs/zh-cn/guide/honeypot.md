# 蜜罐

[全部文档](README.md)

扫描器会从网站的脚本中提取 API 接口并逐一试探。蜜罐正是为它们准备的“陷阱”：在你构建后的 JavaScript 中埋入看似支付、订单和账号操作接口的诱饵 URL，正常用户绝不会请求这些地址。本页介绍诱饵被请求时会发生什么、哪些请求会被拒绝但不封禁、如何部署诱饵，以及如何让它们持续生效。

![蜜罐工作原理：TrapGenerator 将诱饵路径写入 shieldon-honeypot.json；你的构建流程将引用这些路径的诱饵代码放入构建后的 JavaScript；请求诱饵的扫描器会被拒绝并封禁，而默认情况下浏览器发起的跨站请求会被拒绝但不会封禁。](../../images/honeypot.svg)

## 诱饵的作用 {#what-a-trap-does}

任何对诱饵的请求（无论使用何种 HTTP 方法）都会被拒绝，且该地址会被封禁 `banSeconds` 秒（86,400，即一天；设为 `null` 表示永久封禁，同时会推送至[边缘防火墙](edge-firewalls.md)；带过期时间的封禁则保留在应用内）。裁决的原因为 `honeypot`，该封禁会以 `honeypot_ban` 发送[告警通知](alerts.md)。

该阶段只负责请求封禁：请为 `Firewall` 提供一个 `RequestedBans` 来保存封禁。如果没有提供，每次诱饵请求只会被拒绝，不会有其他处理。

## 不触发封禁的命中 {#hits-that-do-not-ban}

部分命中只会拒绝请求而不会封禁地址，这样就没有人能利用蜜罐来陷害你的正常访客：

- 并非由本站脚本发起的浏览器请求：只有 `Sec-Fetch-Site` 为 `same-origin`（或 `none`）、`Sec-Fetch-Dest` 为 `empty`、`Sec-Fetch-Mode` 为 `cors`（或 `same-origin`）且不带 `Sec-Purpose` 的请求才会被封禁。其他站点上指向诱饵的 `<img>`、指向诱饵的链接，以及用户发布的 HTML 中的 `<a ping>` 或 `<link rel=prefetch>`，都不会让任何人被封禁。完全不带这些请求头的请求（扫描器、脚本、命令行客户端）会被封禁，除非它发送了 `Sec-Purpose`（预取或预渲染）。

  这些请求头由客户端自行声明：每次请求都发送 `Sec-Fetch-Site: cross-site` 的扫描器可以避开封禁。它对诱饵的每次请求依然会被拒绝，但其地址不会在全站范围内被封禁。如果仍想封禁它，请传入 `banCrossSite: true`：此后声明为 `Sec-Fetch-Site: cross-site` 或 `same-site` 的请求，无论其他请求头如何都会被封禁。代价正是默认设置所防范的攻击：访客打开的任何网页都可以在 `<img>` 中放入一个诱饵，让该访客遭到封禁。诱饵隐藏在你的脚本中，网页必须先读取你的打包代码才能找到它；请参阅[封禁发往其他站点的请求](cross-site-bans.md)。

- 内网地址（回环地址、私有地址、CGNAT）。在 `VisitorFactory` 未信任的代理之后，所有客户端看起来都像是该代理；封禁它就等于封禁所有人。请先配置可信代理（请参阅[安装](installation.md#behind-a-cdn-or-a-load-balancer)）。

## 配置步骤 {#setting-it-up}

1. 生成一次诱饵文件，并随应用一起保存（提交到代码库，或写在服务器上并在每次部署之间保留）：

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   这会写入类似 `/api/v2/orders/8507519/refund` 或 `/api/internal/invoices/9447806/pdf` 的路径，格式与 PHP 包的 `shieldon-honeypot.json` 相同。向 `generate()` 传入 `allowed: (path) => boolean`，即可排除由应用路由响应的路径。

2. 将 `HoneypotRule` 放入检查管道，位于 IP 规则和已存储规则之后，并为 `Firewall` 提供一个 `RequestedBans`：

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. 将诱饵放入构建后的脚本中，也就是扫描器寻找接口的地方。`(await traps.load())?.traps` 会列出所有诱饵（文件不存在或无法使用时为 `null`）；每个 `Trap` 都有一个 `path`，以及一个读起来像接口名称的 `name`（`ordersRefund`）。将它们写入一个前端以副作用方式导入的模块，这样打包工具就会保留它：

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   这段代码永远不会被调用：它不执行任何逻辑，也不发起任何请求。

4. 部署上线，并让每个请求（无论何种 HTTP 方法）都经过防火墙：诱饵不匹配你的任何路由，因此中间件必须在路由器返回 404 之前运行。

## 管理诱饵 {#managing-the-traps}

`await traps.problem()` 会说明诱饵文件为何无法使用，否则返回 `null`；`await traps.exists()` 则告诉你该文件是否存在。如需轮换诱饵，请写入新文件，重新构建前端，并将两者一同部署。该阶段会在下一次请求时读取新建或修改后的诱饵文件（每次请求执行一次 `stat()`，文件变化时再解析一次）。没有诱饵文件时，该阶段会放行所有请求。

该文件是纯 JSON，因此你也可以手动编辑其中的路径；每个路径必须由 2 到 12 个路径段组成，每段只能包含字母、数字、`.`、`_`、`~` 和 `-`。请求会以小写形式进行匹配，因此 `/API/V2/...` 也会命中诱饵 `/api/v2/...`。

## 在检查顺序中的位置 {#where-it-sits-in-the-order}

请将 `HoneypotRule` 保持在 IP 规则、已存储规则和可信爬虫之后（否则[顺序检查](rule-components.md#the-order-check)会发出警告）：这样被允许的地址，以及会渲染脚本并可能跟随其中 URL 的可信爬虫，都会跳过蜜罐。

如果某个客户端声称自己是爬虫的 User-Agent，而可信爬虫阶段未能完成验证（查询预算已用完或 DNS 故障），在你传入 `crawlers` 时它最多只会被封禁 10 分钟；如果没有传入，或者前面没有会拒绝冒充者的可信爬虫阶段，就不会有任何机制校验这一声明，它会像普通客户端一样被封禁。已处于临时封禁中的访客访问诱饵时，会像访问其他页面一样看到质询页面：因为封禁的判断位于临时封禁之后。在让你自己的监控程序和安全扫描器访问站点之前，请先将它们加入允许列表。

## 另请参阅 {#see-also}

- [扫描器探测](scanner-probes.md)：另一个针对正常访客绝不会请求的 URL 执行封禁的阶段。
- [封禁发往其他站点的请求](cross-site-bans.md)。
