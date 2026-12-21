<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <strong>简体中文</strong> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

适用于 JavaScript / TypeScript（Node.js）的 Web 应用防火墙：[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core 的移植版本。

Shieldon 会在您的应用处理之前检查每一个请求。它会拒绝您不希望访问的地址和爬虫，通过 DNS 验证搜索引擎的身份，统计每个客户端的浏览速度和异常程度，并向看起来像脚本的客户端显示验证码。通过验证的访客可以继续浏览；持续猛烈请求的脚本则可以被永久封禁，而永久封禁还可以推送到您的边缘防火墙。

它直接运行在原生 Node.js 中：提供用于 `node:http` 的请求监听器和 connect / Express 中间件，并附有 Fastify、Koa、Hono、NestJS 和 Next.js 的集成示例。它没有任何运行时依赖（只使用 `node:` 内置模块），以严格模式的 TypeScript 编写并附带类型声明，同时沿用 PHP 包的检测逻辑、默认值、数据格式和数据库结构，因此 PHP 应用和 Node.js 应用可以共用同一个数据库。

## 防御方式

![Shieldon 的防御层级：请求先经过边缘封禁列表（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF），被封禁的客户端在此被丢弃；然后是可选的、运行 fail2ban 的服务器层；最后进入您的 JavaScript / TypeScript（Node.js）应用中的防火墙中间件和检查管道，返回放行、拒绝 403、验证码质询或排队 503。会过期的封禁保留在应用内，而永久封禁（升级封禁，默认关闭）和手动封禁会推送到边缘，并写入日志供 fail2ban 读取。](../docs/images/layers.svg)

每个请求都会在您的应用内依次通过由多个阶段组成的检查管道。规则根据请求的特征作出判断，过滤器则根据客户端的行为作出判断。可疑的客户端会收到验证码并被临时封禁；持续违规的客户端可以被永久封禁，而永久封禁可以推送到您的边缘防火墙，让客户端在到达服务器之前就被丢弃。如果是前方没有边缘防护的单台服务器，可以改用 [fail2ban](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/fail2ban.html) 在服务器自身的防火墙上丢弃它们。请参阅[工作原理](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/how-it-works.html)。

## 功能特性

- **[规则](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/how-it-works.html#rules)**：IP 允许列表与拒绝列表、已存储的封禁、User-Agent、请求头和反向 DNS。
- **[可信爬虫](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/how-it-works.html#rules)**：通过 DNS 验证 Google、Bing 等爬虫；冒充者一律拒绝。
- **[行为过滤器](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/how-it-works.html#filters)**：请求频率、JavaScript Cookie、Referer、每个客户端的会话数以及在线访客数。
- **[验证码](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/captcha.html)**：无需第三方服务的图片验证码、工作量证明或滑块拼图，也支持 reCAPTCHA 和 Turnstile。
- **[蜜罐](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/honeypot.html)**：隐藏在您的 JavaScript 中的诱饵 URL，会封禁请求它们的扫描器。
- **[扫描器探测](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/scanner-probes.html)**：拒绝 `/.env`、`/wp-login.php` 等扫描器常尝试的路径，并封禁持续尝试的扫描器。
- **[规则组件](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/rule-components.html)**：为您的检查管道提供顺序检查，以及无需编写代码、由数据构建的阶段。
- **[边缘防火墙](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/edge-firewalls.html)**：将永久封禁推送到 Cloudflare、AWS WAF、Google Cloud Armor 或 Azure WAF。
- **[告警通知](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/alerts.html)**：支持 Slack、Discord 和 Telegram，并带有防洪泛保护。
- **[运行时设置与动作](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/configuration.html#run-time-settings)**：封禁、放行和解封地址，无需重新部署即可调整限制。
- **[存储](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/storage.html)**：内置 SQLite，只需在您的驱动上封装几行代码即可使用 MySQL 和 PostgreSQL，计数器也可以存放在任意缓存中。
- **[多台服务器](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/several-servers.html)**：共享存储、一个定时同步任务，不依赖任何进程内状态。

## 系统要求

- Node.js 22.13 或更高版本（仅支持 ESM）。
- 没有任何运行时依赖。
- 一个保存规则的存储：通过 `node:sqlite` 使用 SQLite，或通过您的驱动使用 MySQL、MariaDB 或 PostgreSQL；以及一个所有进程共享的计数器存储。

详细内容请参阅[安装](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/installation.html#requirements)。

## 快速开始

安装包：

```sh
npm install shieldon
```

将防火墙放在 `node:http` 服务器前面。这里的存储通过 `node:sqlite` 使用 SQLite；MySQL、PostgreSQL 和缓存请参阅[存储](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/storage.html)。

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
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

防火墙放行的请求会进入您的监听器。被拦截的请求会收到 403 页面（需要质询时会附带验证码）或 503 排队页面；如果客户端请求 JSON，则返回 JSON。通过验证码的访客会回到原本请求的页面。

如果使用 Express 或 connect，请改用中间件，并放在您的路由之前：

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

如果位于 CDN 或负载均衡器之后，请先告知防火墙（`visitors: new VisitorFactory({ trustedProxies: [...] })` 或 `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`），否则每个访客看起来都是代理的地址，代理本身也会被封禁；请参阅[安装](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/installation.html#behind-a-cdn-or-a-load-balancer)。请在其中一台服务器上定时运行清理任务（`PruneExpired`、`counters.prune()`）。

[安装](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/installation.html)完整介绍了每个步骤，[框架集成](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/frameworks.html)则演示了 Express、Fastify、Koa、Hono、NestJS 和 Next.js 的用法。

## 文档

[文档索引](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/)介绍了每份文档的内容。

- **快速开始：** [安装](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/installation.html)、[工作原理](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/how-it-works.html)、[配置](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/configuration.html)、[中间件](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/middleware.html)、[框架集成](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/frameworks.html)。
- **防护功能：** [规则组件](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/rule-components.html)、[蜜罐](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/honeypot.html)、[扫描器探测](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/scanner-probes.html)、[封禁发往其他站点的请求](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/cross-site-bans.html)、[JavaScript Cookie](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/javascript-cookie.html)、[验证码驱动](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/captcha.html)。
- **运维部署：** [存储](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/storage.html)、[告警通知](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/alerts.html)、[边缘防火墙](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/edge-firewalls.html)、[使用 fail2ban 在服务器上封禁](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/fail2ban.html)、[在多台服务器上运行](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/several-servers.html)、[已知限制](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/known-limitations.html)。
- **内置阶段之外：** [扩展](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/extending.html)。

[PORTING.md](../PORTING.md) 列出了每个 PHP 文件对应的 TypeScript 文件，以及与 PHP 有意不同的每一处。[CHANGELOG.md](../CHANGELOG.md) 列出了每个版本的变更。

## 其他语言版本

- [PHP](https://github.com/terrylinooo/shieldon)：原始版本，提供一流的 Laravel 集成和管理面板（[文档](https://terrylinooo.github.io/shieldon/)）。
- [Python](https://github.com/terrylinooo/shieldon.py)。
- [Go](https://github.com/terrylinooo/shieldon.go)。

## 开发

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

文档站点位于 `docs/`：在该目录下运行 `npm run docs:dev` 即可启动本地预览，运行 `npm run docs:check -- <code>` 则可检查某个翻译。

## 作者

由 **Terry Lin** 创建 — [terryl.in](https://terryl.in) · [Blog (简体中文)](https://terryl.in/zh-cn/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## 许可证

MIT，请参阅 [LICENSE](../LICENSE)。
