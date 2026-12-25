<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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

如果位于 CDN 或负载均衡器之后，请先告知防火墙（`visitors: new VisitorFactory({ trustedProxies: [...] })` 或 `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`；使用 `Shieldon.create()` 时，则是“选择存储方式”中的 `trustedProxies` 键），否则每个访客看起来都是代理的地址，代理本身也会被封禁；请参阅[安装](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/installation.html#behind-a-cdn-or-a-load-balancer)。请在其中一台服务器上定时运行清理任务（`PruneExpired`、`counters.prune()`）。

[安装](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/installation.html)完整介绍了每个步骤，[框架集成](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/frameworks.html)则演示了 Express、Fastify、Koa、Hono、NestJS 和 Next.js 的用法。

## 选择存储方式

所有数据存放在哪里由配置决定，就像 PHP 包的 `config/shieldon.php` 一样：一个 `database` 存放所有数据表（规则、日志、设置、边缘状态，以及面板的账号、双因素认证策略和会话），`counters` 存放过滤器的计数和速率限制，`panel.sessions` 则存放面板的登录会话。`Shieldon.create()` 会据此构建每个存储，并连同需要它们的 Firewall 和中间件组件一起返回给您；没有任何全局状态，拿到什么由应用自行挂载。配置未涵盖的部分，仍然可以像上面的示例那样，用各自的构造函数构建每个存储。

由包通过 `node:sqlite` 打开的 SQLite 文件：

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

防火墙运行的是 `shieldon.pipeline`，即一个 `ArrangedPipeline`：包含配置的 `stages`、这些配置没有列出的 Shieldon 内置阶段（处于关闭状态），以及在面板中构建的组件，其顺序和开关遵循面板“规则组件”页面所保存的内容。每个请求都会读取已保存的设置（有组件开启时，也会读取组件表），只有在阶段或已开启的组件发生变化时才会重新构建阶段，因此在面板中所做的更改，无论来自当前进程还是同一数据库上的其他进程，都会从下一个请求起生效，无需重启。组件同样保存在数据库中（由 `migrate()` 创建的 `components` 表，`SqlComponentRepository`）；使用 `driver: 'memory'` 时，所有数据（包括组件）都只属于当前进程。关闭的阶段永远不会被构建。临时封禁的时长同样取自已保存的 `bans.temporary_seconds`（“设置”页面；`firewall({ banSeconds })` 可以覆盖它）。如果未指定 `stages`，配置会运行 PHP 包的默认列表（`StageRegistry.DEFAULT`：`ip`、`rule_list`、`trusted_bots`、`honeypot`、`probes`、`user_agent`、`header`、`frequency`）。

应用自己的阶段以其 id 放入 `stages`：可以是一个实例，也可以是只在该阶段开启时才会调用的工厂函数。带有静态 `describe()` 的阶段类，无需实例化就能告诉面板它的名称、判定结果和开销：

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

这些对象仍然可以手动构建：用您自己构造的阶段组成 `InspectionPipeline`，再放进您自己的 `Firewall`。此时面板只会描述这条管道（`panelOptions({ pipeline })`）：“规则组件”页面的顺序和开关不会作用于它，“系统”页面也会对此发出警告。`panelOptions({ pipeline })` 会把配置的 `components`、`traps` 和 `routes` 交给面板列出并试运行。

应用的工厂函数会收到它所要构建的设置和布局；面板的试运行会复用防火墙已经构建好的阶段，而不会再次调用它。如果在 Shieldon 内置阶段的 id（`ip`、`header`……）下放入工厂函数或实例，就会替换该阶段的构建方式，而面板仍会把它列为该 id 的 Shieldon 阶段。

MySQL、MariaDB 或 PostgreSQL 使用应用自己的连接：即[存储](https://terrylinooo.github.io/shieldon.js/zh-cn/guide/storage.html#sql-stores)中基于 `mysql2` 或 `pg` 的 `SqlConnection` 适配器（PostgreSQL 使用 `driver: 'pgsql'`）：

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

计数器和面板的会话可以放在所有进程共享的缓存（例如 Redis）中，而规则仍然留在数据库里（缓存可能会将它们淘汰）。任何 `Cache` 都可以：只需在应用所用的客户端上封装几行代码。

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

位于边缘网络或负载均衡器之后时，用 `trustedProxies` 为防火墙和面板统一声明一次即可（对应 PHP 包的 `shieldon.trusted_proxies`）：`shieldon.visitors`，也就是 `middleware()` 和 `panelOptions()` 都会提供的那个 `VisitorFactory`，会信任该预设（preset）公布的 IP 范围（`VisitorFactory.forEdge()`；如果 `rangesDirectory` 中有刷新过的范围，则改用它们）以及 `proxies`，并从边缘的请求头中读取客户端地址。面板的“边缘”页面和“系统”页面会显示这个预设，因此永远不会与防火墙不一致：

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

面板“边缘防火墙”页面配置的边缘防火墙（静态设置中的 `edge.*`，或从面板保存的设置）由 `shieldon.runEdgeSync()` 负责推送：请通过定时任务运行它。它会根据 `edge.drivers` 列出的驱动构建 `SyncEdge`（`shieldon.syncEdge()`），保留每次运行的结果供“边缘”页面显示，遵循“试运行”开关（`edge.dry_run`），并在 `edge.skip_trusted_bots` 开启时，不把可信爬虫阶段验证过的爬虫推送到边缘，正如“边缘封禁列表”页面所示。要使用“每次封禁或解封后尽快同步”（`edge.sync_on_change`），请把 `shieldon.edgeSyncOnChange()` 的监听器交给防火墙和各个动作（`BanIp`、`UnbanIp`……）派发事件所用的 `EventDispatcher`：开关开启时，它会在一连串更改发生后的几秒内，在当前进程中运行一次同步。

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` 会把所有数据保存在当前进程中，重启后即丢失，也不会在进程之间共享：仅适用于测试和演示。

单台还是多台服务器：

- `sqlite` 只限一台主机：本地磁盘上的一个文件，仅供该主机上的进程使用（不要放在网络共享上）。
- `mysql` 和 `pgsql` 由所有连接的服务器共享：规则、封禁、日志、账号，以及默认情况下的计数器和会话。它们的计数器（`SqlCounterStore`）以原子方式计数，因此多台服务器上相互竞争的请求不会丢失计数。
- `cache` 计数器和会话由使用该缓存的所有进程共享，但 `CacheCounterStore` 不是原子的：同一瞬间的两个请求可能只计一次。在共享的 MySQL 或 PostgreSQL 数据库上，`database` 计数器本身就是共享且精确的；缓存的作用是减轻数据库的负载。
- `memory` 计数器或会话即使在数据库共享时也是按进程独立的：每个进程各自计数，登录也只在发起登录的那个进程上有效。

缓存键以 `shieldon.` 开头：两个应用共用一个 Redis 时，需要各用一个数据库（`SELECT`），或者手动构建各自带有 `prefix` 的 `CacheCounterStore` 和 `CacheSessionStore`。`migrate()` 会创建所有数据表，即使这些存储放在缓存上，`counters` 和 `panel_sessions` 表也会创建（它们保持为空）。蜜罐的 `requestedBans` 不由 `firewall()` 构建：请基于 `shieldon.stores.rules` 构建，并通过它的选项传入。

| 键                                                                                             | 取值                                               | 默认值                                            |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- |
| `database.driver`                                                                              | `memory`、`sqlite`、`mysql`、`pgsql`               | 连接的驱动；有 `path` 时为 `sqlite`；其他情况必填 |
| `database.path`                                                                                | SQLite 文件                                        | `sqlite` 必填（或提供 `connection`）              |
| `database.connection`                                                                          | 应用的 `SqlConnection`                             | `mysql` 和 `pgsql` 必填                           |
| `database.prefix`                                                                              | 表前缀                                             | `shieldon_`                                       |
| `counters.driver`                                                                              | `database`、`cache`、`memory`                      | `database`（内存数据库时为 `memory`）             |
| `counters.cache`                                                                               | 应用的 `Cache`                                     | `cache` 必填                                      |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | 面板的选项                                         | 同 `PanelOptions`；没有 `secretKey` 就没有面板    |
| `panel.sessions.driver`                                                                        | `database`、`cache`、`memory`                      | 同 `counters.driver`                              |
| `panel.sessions.cache`                                                                         | 应用的 `Cache`                                     | `cache` 必填                                      |
| `trustedProxies.preset`                                                                        | `cloudflare`、`aws`、`google`（或 `gcp`）、`azure` | 无：连接的地址即客户端地址                        |
| `trustedProxies.proxies`                                                                       | 地址和 CIDR 范围                                   | 无                                                |
| `trustedProxies.rangesDirectory`                                                               | `EdgeRanges.write()` 存放刷新后 IP 范围的位置      | Shieldon 自带的 IP 范围                           |

不需要应用对象的驱动也可以来自环境变量：`SHIELDON_DB_DRIVER`、`SHIELDON_DB_PATH`、`SHIELDON_DB_PREFIX`、`SHIELDON_COUNTERS_DRIVER`、`SHIELDON_PANEL_SESSIONS_DRIVER`、`SHIELDON_PANEL_PATH`、`SHIELDON_PANEL_SECRET_KEY`、`SHIELDON_PANEL_SESSION_MINUTES` 和 `SHIELDON_TRUSTED_PROXY_PRESET`。配置中设置的键优先于对应的环境变量，环境变量又优先于默认值：代码写明必须的部分，其余由部署补全。数据库的位置算作同一个键：当配置指定了驱动、路径或连接时，就不会读取 `SHIELDON_DB_DRIVER`，而 `SHIELDON_DB_PATH` 只会在配置指定了 `sqlite` 驱动却没有给出路径时，为它提供文件。空的环境变量或空的 `panel.secretKey` 都视为未设置。被拒绝的配置会指出出错的键，如果是环境变量导致的也会一并指出（`database.connection is required for driver mysql: ...`）；它绝不会显示可能包含机密的值。`console.log(shieldon)` 不会显示密钥：检查后的配置是私有的，`shieldon.drivers` 则说明选用了哪些驱动。

命令行读取的是同一份配置：一个包含相同键的 JSON 文件（`--config shieldon.json`），或者只用环境变量。它只读取数据库和 `panel.sessions`（以及 `SHIELDON_DB_*` 和 `SHIELDON_PANEL_SESSIONS_DRIVER` 环境变量）：面板的密钥和计数器属于服务器，因此共享的 `shieldon.json` 在没有这些设置的 shell 上也能使用。存放在命令没有拿到的缓存上的会话会被跳过；不过设置新密码时它们仍会失效，因为每个会话都保存了登录时所用密码的指纹。

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

JSON 文件无法保存连接，因此使用 MySQL 和 PostgreSQL 时，应用要通过自己的脚本运行该命令，由脚本提供连接：

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## 管理面板（预览版）

本包自带 Shieldon 3.x 的管理面板：与 PHP 包相同的 React 前端，已经构建好并随包发布（无需为它运行任何 Node 工具链），由本包在您网站的某个路径下提供服务，默认为 `/shieldon`。这个预览版提供登录页面、面板的各个页面及其构建文件、登录流程（先输入密码，再输入身份验证器应用生成的验证码或恢复码）、“账号”页面（密码、双因素认证、恢复码），以及只读页面：“仪表盘”“规则”“日志”“审计日志”“用户”“设置”和“系统”页面，“边缘防火墙”相关页面（各服务商的配置、连接测试、已封禁或等待推送的地址，以及边缘网络的 IP 范围），还有“规则组件”页面（检查管道及其顺序存在的问题、请求的试运行，以及带路径测试工具的扫描器探测）。“系统”页面的健康检查，是 PHP 包 `shieldon:doctor` 中适用于本包的那些项：每个存储都能响应读取（账号、会话、双因素认证策略、规则、日志、审计日志和边缘同步状态）、计数器存储能够计数、已保存的凭据能用密钥解开、防火墙的检查管道能够构建且其顺序通过顺序检查；此外还会在以下情况下发出警告：还没有 Owner（请运行 `npx shieldon admin create`）、计数器只存在于单个进程的内存或单个 SQLite 文件中、`edge.dry_run` 已开启，以及列出的边缘防火墙尚未同步过。从面板修改规则、设置、账号、组件和边缘配置的功能将在后续版本中提供。

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

使用 Express 或 connect 时：`app.use(shieldonPanelMiddleware(panel))`，它会把面板路径以外的所有请求交给后续处理。请把防火墙的 `visitors`（带有您可信代理设置的 `VisitorFactory`）交给面板，让两者看到相同的客户端地址；“边缘”页面会显示由 `VisitorFactory.forEdge()` 构建的 factory 所用的预设（`Shieldon.panelOptions()` 会提供配置好的那个）。

“规则组件”页面会显示并排列防火墙自己的检查管道：把防火墙运行的 `ArrangedPipeline` 作为 `pipeline` 交给面板（`Shieldon.panelOptions()` 就是这样做的），它保存的顺序和开关就会从下一个请求起生效。页面上的阶段、组件（`ComponentRepository`：数据库用 `SqlComponentRepository`，内存用 `InMemoryComponentRepository`）、蜜罐 `traps` 和 `routes` 都来自这条管道，试运行和探测测试工具也使用它们；此时面板会读取管道的设置，因此请不要传入面板的 `settings` 和 `staticSettings`。手动构建的 `InspectionPipeline` 在那里只会被描述：页面的顺序和开关不会作用于它，“系统”页面也会对此发出警告；请把该管道的 `components`、`traps` 和 `routes` 交给面板，让面板列出它们，试运行时也会执行它们。

面板有自己的账号。第一个 Owner 只能在命令行上创建，绝不能通过网页创建：

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

密码会在不回显的情况下询问两次（在脚本中可以改用 `--password-stdin` 从标准输入读取）。该命令也会读取“选择存储方式”中的配置（`--config shieldon.json`、`SHIELDON_DB_*` 环境变量，或者 MySQL 和 PostgreSQL 所用的、基于 `shieldonCli()` 的应用自有脚本），或者读取一个默认导出为面板选项、或为解析出面板选项的函数的模块：此时命令会使用其中的 `accounts`（以及 `sessions`、`hasher`）。`npx shieldon admin --help` 会列出所有任务和选项。密码使用 PBKDF2-HMAC-SHA256，迭代 600 000 次。设置新密码后，所有用旧密码登录的会话都会结束，无论服务器把会话保存在哪个存储中（包括它自己的内存）：每个会话都保存了登录时密码哈希的指纹，面板会在每个请求中检查它。

登录遵循面板的约定：错误的密码按用户名加地址（每分钟 5 次）和按地址（20 次）限流，错误的验证码按账号限流（同一地址每分钟 5 次，所有地址合计 15 分钟内 15 次）；设置新密码必须在同一个请求中提供当前密码；开启或关闭双因素认证以及生成新的恢复码，都需要在最近 15 分钟内输入过密码（或验证码）。每次登录和账号事件都会写入审计日志，并显示在“审计日志”页面中；`shieldon admin` 所做的每项更改（create、password、reset-2fa）也是如此，记录为命令行所做的更改：`SqlAuditStore` 把它保存在 `panel_audit` 表中（由 `PanelSqlSchema` 创建），`InMemoryAuditStore` 则保存在当前进程的内存中，保留最新的 10 000 条。在面板的审计日志完成之前，`audit` 选项及其类型仍属实验性质：可能会在次版本中更改。使用 `Shieldon.create()` 时，`panelOptions()` 会根据配置提供上述每一个存储，以及防火墙的 `ArrangedPipeline` 和它的 `visitors`，因此“边缘”页面会显示 `trustedProxies` 的预设。
面板页面在全部 15 种语言中讲的都是本包（应用的静态设置和检查管道、`npx shieldon` 命令、Node.js），而不是 PHP 包的 `config/shieldon.php`、`.env` 或 `php artisan`，但有三个例外：这些文字是前端写在组件里而不是消息文件中的，约定会在后续阶段解决。在第一个 Owner 创建之前，登录页面的初始化提示写的是 `php artisan shieldon:admin create`（请改为运行上面的 `npx shieldon admin create`）；而“系统”页面的备用配置路径，以及“API 密钥”页面的 MCP 安装命令（本移植版尚未提供的页面或状态），写的是 `config/shieldon.php` 和 `composer require laravel/mcp`。
[PANEL.md](../PANEL.md) 列出了这些例外。
[PANEL.md](../PANEL.md) 还说明了前端如何从 PHP 仓库复制并构建，以及这个服务器与 PHP 版本有哪些不同。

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

文档站点位于 `docs/`：在该目录下运行 `npm run docs:dev` 即可启动本地预览，运行 `npm run docs:check -- <code>` 则可检查某个翻译。

## 作者

由 **Terry Lin** 创建 — [terryl.in](https://terryl.in) · [Blog (简体中文)](https://terryl.in/zh-cn/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## 许可证

MIT，请参阅 [LICENSE](../LICENSE)。
