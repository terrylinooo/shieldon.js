# 安装

[全部文档](README.md)

本指南介绍如何在 Node.js 应用中安装 Shieldon：包括软件包、数据表、防火墙与中间件、代理之后的客户端地址，以及定时清理任务。最后还会给出一项可运行的检查，以及更新 Shieldon 之后需要做的事。Express、Fastify、Koa 及其他框架的用法请参阅[框架集成](frameworks.md)。

## 环境要求 {#requirements}

- Node.js 22.13 或更高版本。本软件包仅支持 ESM，使用严格模式的 TypeScript 编写，并自带类型声明。
- 没有任何运行时依赖：Shieldon 只使用 `node:` 内置模块和全局的 `fetch`。
- 一个用于保存存储规则、日志和设置的存储：通过 `node:sqlite`（内置）使用 SQLite，或者在你已经使用的数据库驱动之上写几行代码，接入 MySQL、MariaDB 或 PostgreSQL。请参阅[存储](storage.md)。
- 一个所有进程共享的计数器存储，用于过滤器的计数：可以是 SQL 存储，也可以是所有进程都能访问的缓存（单台主机上用 `FileCache`，多台主机之间用基于 Redis 或 Memcached 的适配器）。进程内存储会让每个进程各自计数，客户端只要把请求分散到不同进程，就能绕过限制。
- 图片验证码、工作量证明和滑块拼图不需要任何额外条件（它们不依赖任何图像库即可绘制）；Google reCAPTCHA 和 Cloudflare Turnstile 需要各自的密钥。请参阅[验证码驱动](captcha.md)。

## 安装软件包 {#install-the-package}

```sh
npm install shieldon
```

## 创建数据表 {#create-the-tables}

SQL 存储使用的是 PHP 版 PDO 存储的数据表，因此 PHP 应用和 Node 应用可以共用同一个数据库。`SqlSchema` 只会创建缺少的部分，其余保持不动，所以每次部署时都运行一次即可：

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

数据表前缀是 `Database` 的第二个参数（默认为 `shieldon_`）。

> **请在防火墙开始接收请求之前创建数据表**。每个请求都会读取存储规则。在数据表创建之前，以及数据库宕机期间，经过中间件的请求都会以错误结束，而不会在未经检查的情况下放行：防火墙采用故障关闭（fail closed）策略。

## 保护你的服务器 {#protect-your-server}

在启动时一次性构建各个阶段、存储和 `Firewall`，并把中间件放在应用之前。下面是一个将存储放在 SQLite 中的 `node:http` 服务器：

<!-- test/plain-node-setup.test.ts runs this wiring. -->

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

防火墙放行的请求会到达你的监听器。被拦截的请求会收到 403 页面（处于质询状态时附带验证码）或 503 排队页面；如果客户端要求 JSON，则返回 JSON。验证码表单会提交到 `/shieldon/challenge`，完成验证的访客会回到原本请求的页面。

- 使用 Express 或 connect 时，改用 `shieldonMiddleware()` 并传入相同的选项，放在路由之前；请参阅[框架集成](frameworks.md)。
- [中间件](middleware.md)一页列出了所有选项，例如供会话过滤器使用的会话 ID、页面语言，以及 Content-Security-Policy nonce。
- 按需添加阶段：[蜜罐](honeypot.md)、[扫描器探测](scanner-probes.md)、可信爬虫，以及[工作原理](how-it-works.md)中介绍的其他规则和过滤器。按照它们应有的执行顺序传给 `InspectionPipeline`。
- 让防火墙最先运行，放在路由和静态文件之前，并处理每一个请求：扫描器探测和蜜罐只能看到到达它们的请求。

## 位于 CDN 或负载均衡器之后 {#behind-a-cdn-or-a-load-balancer}

位于 CDN 或负载均衡器之后时，连接来自代理，而不是访客。在告知 Shieldon 之前，每位访客的地址都是代理的地址：所有人共用同一组计数器，几分钟的繁忙流量就会让所有人都被质询，而封禁会落在代理上，也就等于封禁了所有访客。请在中间件接入真实流量之前完成以下配置：

- **位于边缘网络之后**（Cloudflare、Amazon CloudFront、Google 负载均衡器、Azure Front Door），为其构建访客工厂：

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  这样 Shieldon 就会从边缘服务商的请求头中读取客户端地址，并且只在连接来自该边缘服务商公布的 IP 段时才这样做。请参阅[边缘网络之后的真实客户端 IP](edge-firewalls.md#the-real-client-ip-behind-an-edge)。

- **位于你自己的负载均衡器或反向代理之后**，列出它们的地址：`new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`。Shieldon 会从右往左遍历 `X-Forwarded-For`，跳过这些地址。如果前面还有边缘网络，请参阅[在多台服务器上运行](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)。

把这个工厂作为 `visitors` 传给中间件。Shieldon 会自行读取客户端 IP：不会读取 Express 的 `trust proxy` 以及其他框架的类似设置。

## 定时清理 {#schedule-the-clean-up}

请在一台服务器上通过 cron 或调度器运行以下代码，切勿在请求中运行：

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## 检查配置 {#check-the-setup}

在脚本中使用与服务器相同的配置，向防火墙发送一个虚构的请求，确认存储能够正常响应，并查看检查管道的裁决：

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

运行它会和真实请求一样，为该地址计入一次请求。

## 更新 Shieldon 之后 {#after-updating-shieldon}

执行 `npm update shieldon` 之后：

1. 运行 `new SqlSchema(db).create()`（如上所述，每次部署时都运行），以创建新的数据表和列。
2. 阅读 [CHANGELOG.md](../../../CHANGELOG.md) 了解变更内容。

## 另请参阅 {#see-also}

- [工作原理](how-it-works.md)：防火墙如何处理每个请求。
- [中间件](middleware.md)：中间件的所有选项。
- [配置](configuration.md)：各个阶段的选项。
