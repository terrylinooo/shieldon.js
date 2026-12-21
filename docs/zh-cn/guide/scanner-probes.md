# 扫描器探测

[全部文档](README.md)

漏洞扫描器会在每个站点上试探同一批路径：`/.env`、`/.git/config`、`/wp-login.php`、`/phpmyadmin/`、`/backup.sql`、`/vendor/phpunit/.../eval-stdin.php`，以及各类 WebShell 的文件名。`ProbeRule` 阶段会拒绝这些请求，并封禁持续试探的客户端。本页介绍该封禁机制、路径目录、如何选择分组与编写模式、为什么你自己的路由始终优先，以及该阶段如何看到没有任何路由响应的请求。

## 工作机制 {#what-it-does}

`ProbeRule` 会拒绝任何指向探测路径的请求（无论使用何种 HTTP 方法），原因为 `scan_probe`；一旦客户端在 `banWindow` 秒内发起了 `banAfter` 次此类请求（默认为 10 分钟内 3 次），就会将其封禁 `banSeconds` 秒（一天；设为 `null` 表示永久封禁，同时会推送至[边缘防火墙](edge-firewalls.md)）。无论是否封禁，每次探测都会被拒绝：次数阈值只是为了放过偶然点到一个过期链接的普通用户，而扫描器往往会一口气试探几十个路径。

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- 该阶段只负责请求封禁；由 `Firewall` 的 `RequestedBans` 保存封禁，并在你提供的计数器存储中统计探测次数。没有 `counters` 时，第一次探测就会触发封禁；没有 `requestedBans` 时，不会封禁任何人。
- 计数保存在计数器存储中，因此只要该存储是共享的，计数就会在你的各个进程和服务器之间共享。
- 与频率过滤器相同，它按网段对 IPv6 客户端计数（`RequestedBans` 的 `ipv6Prefix`，默认为 /64）；计数所涉及的每个地址都会被封禁。
- 该封禁会以 `probe_ban` 发送[告警通知](alerts.md)，它不在告警的默认类型之中，因为探测是任何公开站点都会遇到的背景噪声。

## 路径目录 {#the-catalogue}

探测路径按分组组织，维护在 `DefaultCatalogue.GROUPS` 中，并随包一起更新：

| 分组           | 示例                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | 任意深度下的 `.env`、`.env.*`、`.git/`、`.svn/`、`.aws/`、`.ssh/`、`.htpasswd`、`.DS_Store`、`.idea/`                           |
| `wordpress`    | `wp-login.php`、`xmlrpc.php`、`wp-config.php*`、`wp-admin/`、`wp-includes/`、`wp-content/plugins/`（不含 `wp-content/uploads`） |
| `db_admin`     | 任意深度下的 `phpmyadmin*/`、`adminer*.php`；根路径下的 `/pma/`、`/adminer/`                                                    |
| `server_info`  | `phpinfo.php`、`info.php`、`server-status`                                                                                      |
| `cms`          | Drupal、Joomla、Magento、TYPO3 及其他 CMS 的路径                                                                                |
| `frameworks`   | `_ignition/`、`telescope/`、`horizon/`、`_debugbar/`、`vendor/phpunit/`；根路径下的 `/actuator/`                                |
| `config_files` | `config.json`、`config.php.bak`、`web.config`、`docker-compose.yml`、`composer.json`                                            |
| `backups`      | `*.sql` 及其压缩包、`backup.zip`、`site.tar.gz`、`*.php.bak` 及其他编辑器副本；根路径下的 `/backup/`、`/backups/`               |
| `webshells`    | `shell*.php`、`c99.php`、`wso*.php`、`alfa*.php`                                                                                |
| `devices`      | 路由器、VPN 网关、Exchange、Tomcat、WebLogic 与 Solr 的路径                                                                     |
| `php_files`    | 任意 `.php`、`.asp`、`.aspx` 或 `.jsp` URL；默认关闭，适用于不提供此类文件的应用                                                |

普通单词形式的模式（`backups`、`adminer`、`actuator`）只从根路径开始匹配，因此 `/settings/backups` 依然属于你的应用。

## 选择分组与模式 {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` 包含除 `DefaultCatalogue.OFF`（`php_files`）之外的所有分组。也可以像上例那样传入要排除的分组名称。请在它的基础上构建，而不要复制其中的列表，这样每次更新都能带来扫描器后来开始试探的路径。
- Node.js 应用不会提供 `.php` 文件，因此通常值得开启 `php_files`：`DefaultCatalogue.groups([])` 会保留所有分组。
- 你可以在对象中添加自己的分组，放在内置目录的分组之前或之后：它们按顺序进行匹配，命中时会给出所属分组的名称。
- `ProbeCatalogue` 的第二个参数列出例外路径：永远不会被视为探测的路径，例如站点不经过应用直接提供的路径，或过去曾经提供过的路径（从 WordPress 迁移出来的站点仍会保留指向 `/wp-content/...` 的旧链接）。

要查看目录如何归类某个路径，直接问它即可：

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## 编写模式 {#writing-a-pattern}

模式的写法与内置目录相同，不使用正则表达式：

| 模式            | 匹配范围                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------- |
| `/wp-login.php` | 从根路径开始的该路径。                                                                    |
| `/wp-admin/`    | 以 `/` 结尾：该路径及其下的所有内容。                                                     |
| `/*.sql`        | `*` 代表单个路径段内的任意字符。                                                          |
| `**/.env`       | 首个路径段为 `**` 时匹配任意深度：`/.env`、`/api/.env` 和 `/laravel/core/.env` 都会命中。 |

匹配时忽略大小写。每个模式除 `*` 和 `/` 之外至少需要 3 个字符，且最多只能有 8 个星号，因此任何模式都无法匹配所有路径。模式中的路径段不能以点号结尾，因为参与比对的路径都不会保留末尾的点号。不符合规则的模式会在构建目录时抛出 `InvalidProbePatternError`。

路径会以解码并规范化后的形式进行比对：`\` 视为 `/`，每个路径段在 NUL 字节处截断，并去掉末尾的点号和空格，因此 `/%2eenv`、`//.env`、`/x/../.env`、`/.ENV` 和 `/.env.` 都等同于 `/.env`。

## 应用自身的路由始终优先 {#a-route-of-your-app-always-wins}

只要是你的应用提供的路径，无论模式如何配置，都绝不会被视为探测：提供 `/info.php` 的应用可以继续正常提供它。请通过 `routes` 告诉该阶段哪些路径属于你，它是一个 `AppRoutes`：只有一个方法 `answering(visitor)`，用于指出应用中由什么来响应该访客的路径，或返回 `null`。

- `StaticAppRoutes` 接收应用提供的路径列表，以模式的形式书写（`'/info.php'`、`'/admin/'`、`'**/status.json'`）。
- 如果使用自己的路由器，请基于路由器的匹配逻辑实现 `answering()`。它必须立即返回结果（该阶段在内存中作出判断），并且绝不能抛出异常：无法归属的路径就不属于应用。
- 兜底路由（单页应用的 fallback、`app.get('*')`）会响应所有路径，因此不能算数：请为它返回 `null`，否则兜底路由会放行所有探测。

## 捕获无路由响应的探测 {#reaching-the-probes-no-route-answers}

![扫描器探测如何到达防火墙：中间件在每个请求上都先于你的路由器运行，因此没有路由响应的路径、被兜底路由接管的路径以及由你的路由提供的路径都会到达扫描器探测阶段；探测会以 403 被拒绝并以 scan_probe 记录，客户端在 10 分钟内第三次探测时被封禁，而应用自身提供的路径（AppRoutes）则会交给你的处理器。](../../images/probes.svg)

大多数探测不会匹配应用的任何路由。Shieldon 的中间件在每个请求上都先于你的路由器运行，因此依然能看到它们：请将它放在最前面，位于路由、静态文件和 404 处理器之前。防火墙看不到的请求是无法拒绝的：缓存在应用前面的页面（CDN、Web 服务器直接提供的静态文件）永远不会到达 Node.js，由 Web 服务器自行响应的探测同样如此。

## 不触发封禁的命中 {#hits-that-do-not-ban}

其余规则与[蜜罐](honeypot.md#hits-that-do-not-ban)相同：

- 内网地址会被拒绝，但绝不会被封禁。
- 已有的手动封禁保持不变。
- 声称自己是可信爬虫的 User-Agent 但未通过验证的客户端，在你传入 `crawlers` 时最多只会被封禁 10 分钟。
- 浏览器为其他站点发起的请求（某人页面上指向 `/.env` 的 `<img>`）会被拒绝，但除非传入 `banCrossSite: true`，否则不会被封禁；关于该开关能捕获和无法捕获的情况，请参阅[封禁发往其他站点的请求](cross-site-bans.md)。

请将该阶段保持在 IP 规则、已存储规则和可信爬虫之后；在让你自己的安全扫描器访问站点之前，请先将其加入允许列表。

## 另请参阅 {#see-also}

- [蜜罐](honeypot.md)。
- [封禁发往其他站点的请求](cross-site-bans.md)。
- [规则组件](rule-components.md)：顺序检查。
