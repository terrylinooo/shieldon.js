<h1><img src="docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <strong>English</strong> ·
  <a href="readmes/README.zh-tw.md">繁體中文</a> ·
  <a href="readmes/README.zh-cn.md">简体中文</a> ·
  <a href="readmes/README.ja.md">日本語</a> ·
  <a href="readmes/README.ko.md">한국어</a> ·
  <a href="readmes/README.fr.md">Français</a> ·
  <a href="readmes/README.de.md">Deutsch</a> ·
  <a href="readmes/README.es.md">Español</a> ·
  <a href="readmes/README.pt.md">Português</a> ·
  <a href="readmes/README.it.md">Italiano</a> ·
  <a href="readmes/README.ru.md">Русский</a> ·
  <a href="readmes/README.tr.md">Türkçe</a> ·
  <a href="readmes/README.vi.md">Tiếng Việt</a> ·
  <a href="readmes/README.id.md">Bahasa Indonesia</a> ·
  <a href="readmes/README.ar.md">العربية</a>
</p>

A web application firewall for JavaScript / TypeScript (Node.js): the
port of [Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core.

Shieldon looks at every request before your application does. It denies
addresses and crawlers you do not want, verifies search engines by DNS,
counts how fast and how strangely each client browses, and shows a CAPTCHA
to the ones that look like scripts. A visitor who solves it goes on
browsing; a script that keeps hammering can be banned for good, and
permanent bans can be pushed to your edge firewall.

It runs in plain Node.js: a request listener for `node:http` and a
connect / Express middleware, with recipes for Fastify, Koa, Hono, NestJS
and Next.js. It has no runtime dependencies (only `node:` builtins), is
written in strict TypeScript with its declarations shipped, and keeps
the detection, defaults, data formats and database schema of the PHP
package, so a PHP and a Node.js application can share one database.

## How it defends

![Shieldon's layers: requests pass the edge blocklist (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) which drops banned clients, then an optional server layer running fail2ban, then your JavaScript / TypeScript (Node.js) app's firewall middleware and inspection pipeline returning allow, deny 403, challenge CAPTCHA or queue 503; bans that expire stay in the app while permanent bans (by escalation, off by default) and manual bans are pushed to the edge and written to a log for fail2ban.](docs/images/layers.svg)

Every request runs through a pipeline of stages in your app. Rules decide
from what the request looks like, filters from how the client behaves. A
suspicious client gets a CAPTCHA and a temporary ban; one that keeps going
can be banned for good, and permanent bans can be pushed out to your edge
firewall, so the client is dropped before it reaches the server. On a
single server with no edge in front,
[fail2ban](https://terrylinooo.github.io/shieldon.js/guide/fail2ban.html)
can drop them at the server's own firewall instead. See
[How it works](https://terrylinooo.github.io/shieldon.js/guide/how-it-works.html).

## Features

- **[Rules](https://terrylinooo.github.io/shieldon.js/guide/how-it-works.html#rules)**:
  IP allow and deny lists, stored bans, user agents, headers and reverse
  DNS.
- **[Trusted crawlers](https://terrylinooo.github.io/shieldon.js/guide/how-it-works.html#rules)**:
  Google, Bing and others verified by DNS; impostors are denied.
- **[Behaviour filters](https://terrylinooo.github.io/shieldon.js/guide/how-it-works.html#filters)**:
  request rates, a JavaScript cookie, the referer, sessions per client and
  visitors online.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/guide/captcha.html)**:
  an image, proof of work or a slider puzzle with no third party, or
  reCAPTCHA and Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/guide/honeypot.html)**:
  decoy URLs hidden in your JavaScript ban the scanners that request them.
- **[Scanner probes](https://terrylinooo.github.io/shieldon.js/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` and the other paths scanners try are denied,
  and a scanner that keeps trying is banned.
- **[Rule components](https://terrylinooo.github.io/shieldon.js/guide/rule-components.html)**:
  an order check for your pipeline, and stages built from data without
  code.
- **[Edge firewalls](https://terrylinooo.github.io/shieldon.js/guide/edge-firewalls.html)**:
  permanent bans pushed to Cloudflare, AWS WAF, Google Cloud Armor or
  Azure WAF.
- **[Alerts](https://terrylinooo.github.io/shieldon.js/guide/alerts.html)**:
  Slack, Discord and Telegram, with flood protection.
- **[Run-time settings and actions](https://terrylinooo.github.io/shieldon.js/guide/configuration.html#run-time-settings)**:
  ban, allow and unban addresses, and change the limits without a deploy.
- **[Storage](https://terrylinooo.github.io/shieldon.js/guide/storage.html)**:
  SQLite built in, MySQL and PostgreSQL through a few lines over your
  driver, or any cache for the counters.
- **[Several servers](https://terrylinooo.github.io/shieldon.js/guide/several-servers.html)**:
  shared stores, one scheduled sync, no per-process state.

## Requirements

- Node.js 22.13 or later (ESM only).
- No runtime dependencies.
- A store for the rules: SQLite through `node:sqlite`, or MySQL, MariaDB
  or PostgreSQL through your driver; a counter store every process
  shares.

[Installation](https://terrylinooo.github.io/shieldon.js/guide/installation.html#requirements)
has the details.

## Quick start

Install the package:

```sh
npm install shieldon
```

Put the firewall in front of a `node:http` server. The stores here are
SQLite through `node:sqlite`; see
[Storage](https://terrylinooo.github.io/shieldon.js/guide/storage.html)
for MySQL, PostgreSQL and caches.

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

A request the firewall lets through reaches your listener. A blocked one
gets a 403 page (with the CAPTCHA when it is challenged) or a 503 queue
page, or JSON when the client asks for JSON. A visitor who solves the
CAPTCHA goes back to the page they asked for.

With Express or connect, use the middleware instead, before your routes:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Behind a CDN or a load balancer, tell the firewall first
(`visitors: new VisitorFactory({ trustedProxies: [...] })`, or
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; with `Shieldon.create()`,
the `trustedProxies` key of "Choosing the storage"), or every visitor looks
like the proxy's address and the proxy itself gets banned; see
[Installation](https://terrylinooo.github.io/shieldon.js/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Schedule the clean-up (`PruneExpired`, `counters.prune()`) on one server.

[Installation](https://terrylinooo.github.io/shieldon.js/guide/installation.html)
covers each step in full, and
[Frameworks](https://terrylinooo.github.io/shieldon.js/guide/frameworks.html)
shows Express, Fastify, Koa, Hono, NestJS and Next.js.

## Choosing the storage

Where everything is kept is a choice of the configuration, as in the PHP
package's `config/shieldon.php`: one `database` for every table (the
rules, logs, settings, edge state and the panel's accounts, two-factor
policy and sessions), `counters` for the filters' counts and the rate
limits, and `panel.sessions` for the panel's sign-ins. `Shieldon.create()`
builds every store from it and gives them back with the Firewall and
middleware pieces that need them; nothing is global, the app mounts what
it gets. Building each store with its constructor, as the examples above
do, stays the way for anything the configuration does not cover.

A SQLite file, opened by the package with `node:sqlite`:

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

The firewall runs `shieldon.pipeline`, an `ArrangedPipeline`: the
configured `stages`, Shieldon's own stages they leave out (switched off)
and the components built in the panel, in the order and with the
switches the panel's Rule components page stores. Each request reads the
stored settings (and, while a component is switched on, the components
table), and the stages are built again only when they or the components
switched on have changed, so a change made in the panel, by this process
or any other on the same database, is in force from the next request,
without a restart. The components are kept in the database too (the
`components` table `migrate()` creates, `SqlComponentRepository`); with
`driver: 'memory'` everything, the components included, is this
process's only. A stage switched off is never built. The length of a
temporary ban is the stored `bans.temporary_seconds` too (the Settings
page; `firewall({ banSeconds })` overrides it).
Without `stages`, the configuration runs the PHP package's default list
(`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`, `honeypot`,
`probes`, `user_agent`, `header`, `frequency`).

An app's own stage goes in `stages` under its id: an instance, or a
factory called only while the stage is switched on. A stage class with a
static `describe()` tells the panel its name, its verdicts and its cost
without being built:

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

The same objects can still be built by hand: an `InspectionPipeline` of
stages you construct, in a `Firewall` of your own. The panel then only
describes that pipeline (`panelOptions({ pipeline })`): the Rule
components page's order and switches do not reach it, and the System
page warns so. `panelOptions({ pipeline })` gives the panel the
configured `components`, `traps` and `routes` to list and dry-run.

An app's factory gets the settings and the layout it is built for; the
panel's dry run reuses the stages the firewall built rather than calling
it again. A factory or instance under the id of one of Shieldon's own
stages (`ip`, `header`...) replaces how that stage is built, and the
panel still lists it as Shieldon's stage of that id.

MySQL, MariaDB or PostgreSQL run on the app's own connection: the
`SqlConnection` adapter of
[Storage](https://terrylinooo.github.io/shieldon.js/guide/storage.html#sql-stores)
over `mysql2` or `pg` (`driver: 'pgsql'` for PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

The counters and the panel's sessions can go to a cache every process
shares, such as Redis, while the rules stay in the database (a cache may
evict them). Any `Cache` works: a few lines over the client the app uses.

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

Behind an edge network or a load balancer, `trustedProxies` says so once
for the firewall and the panel (the PHP package's
`shieldon.trusted_proxies`): `shieldon.visitors`, the `VisitorFactory`
`middleware()` and `panelOptions()` both give, trusts the preset's
published ranges (`VisitorFactory.forEdge()`, refreshed ones from
`rangesDirectory` when it holds them) and `proxies`, and reads the
client's address from the edge's header. The panel's Edge pages and
System page show that preset, so they never disagree with the firewall:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

The edge firewalls the panel's Edge firewalls page sets up (`edge.*` in
the static settings or stored from the panel) are pushed by
`shieldon.runEdgeSync()`: run it from a scheduled job. It builds a
`SyncEdge` (`shieldon.syncEdge()`) over the drivers `edge.drivers`
lists, keeps what each run did for the Edge pages, honours the "Dry run"
switch (`edge.dry_run`), and keeps the crawlers the trusted-crawler stage
verified off the edge while `edge.skip_trusted_bots` is on, as the
Edge blocklist page shows. For "Sync soon after each ban or unban"
(`edge.sync_on_change`), give the listeners of
`shieldon.edgeSyncOnChange()` to the `EventDispatcher` the firewall and
the actions (`BanIp`, `UnbanIp`, ...) dispatch to: it runs one sync a few
seconds after a burst of changes, in this process, while the switch is
on.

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

`database.driver: 'memory'` keeps everything in this process, lost on a
restart and not shared between processes: for tests and demos only.

One server or several:

- `sqlite` is one host: one file on its local disk, for the processes of
  that host only (not on a network share).
- `mysql` and `pgsql` are shared by every server that connects: the
  rules, bans, logs, accounts and, by default, the counters and sessions.
  Their counters (`SqlCounterStore`) count atomically, so racing requests
  on several servers never lose a count.
- `cache` counters and sessions are shared by every process on that
  cache, but `CacheCounterStore` is not atomic: two requests at the same
  instant may count once. On a shared MySQL or PostgreSQL database the
  `database` counters are already shared and exact; a cache is for taking
  the load off the database.
- `memory` counters or sessions are per process even when the database
  is shared: each process counts on its own, and a sign-in lasts only on
  the process that made it.

The cache keys start with `shieldon.`: two apps on one Redis need a
database each (`SELECT`) or their own `CacheCounterStore` and
`CacheSessionStore` with a `prefix`, built by hand. `migrate()` creates
every table, the `counters` and `panel_sessions` tables included when
those stores are on a cache (they stay empty). The honeypot's
`requestedBans` is not built by `firewall()`: pass it in its options over
`shieldon.stores.rules`.

| Key                                                                                            | Values                                                | Default                                                                |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                  | the connection's driver, or `sqlite` with a `path`; required otherwise |
| `database.path`                                                                                | the SQLite file                                       | required for `sqlite` (or a `connection`)                              |
| `database.connection`                                                                          | the app's `SqlConnection`                             | required for `mysql` and `pgsql`                                       |
| `database.prefix`                                                                              | the table prefix                                      | `shieldon_`                                                            |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                         | `database` (`memory` with a memory database)                           |
| `counters.cache`                                                                               | the app's `Cache`                                     | required for `cache`                                                   |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | the panel's options                                   | as `PanelOptions`; no panel without `secretKey`                        |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                         | as `counters.driver`                                                   |
| `panel.sessions.cache`                                                                         | the app's `Cache`                                     | required for `cache`                                                   |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (or `gcp`), `azure`     | none: the connection's address is the client's                         |
| `trustedProxies.proxies`                                                                       | addresses and CIDR ranges                             | none                                                                   |
| `trustedProxies.rangesDirectory`                                                               | where `EdgeRanges.write()` keeps the refreshed ranges | the ranges Shieldon ships                                              |

The drivers that need no object of the app's can also come from the
environment: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`, `SHIELDON_DB_PREFIX`,
`SHIELDON_COUNTERS_DRIVER`, `SHIELDON_PANEL_SESSIONS_DRIVER`,
`SHIELDON_PANEL_PATH`, `SHIELDON_PANEL_SECRET_KEY`,
`SHIELDON_PANEL_SESSION_MINUTES` and `SHIELDON_TRUSTED_PROXY_PRESET`. A key the configuration sets wins over
its variable, and the variable over the default: the code says what it
must, the deploy fills in the rest. Where the database is counts as one
key: when the configuration names a driver, a path or a connection,
`SHIELDON_DB_DRIVER` is not read, and `SHIELDON_DB_PATH` only gives the
file of a `sqlite` driver the configuration names without one. An empty
variable, or an empty `panel.secretKey`, counts as unset. A refused
configuration names its key, and the variable when one is at fault
(`database.connection is required for driver mysql: ...`); it never shows
a value that may hold a secret. `console.log(shieldon)` shows no secret
key: the checked configuration is private, and `shieldon.drivers` says
which drivers were chosen.

The command line reads the same configuration: a JSON file of the same
keys (`--config shieldon.json`), or the variables alone. It reads only
the database and `panel.sessions` (with the `SHIELDON_DB_*` and
`SHIELDON_PANEL_SESSIONS_DRIVER` variables): the panel's secret key and
the counters are the server's, so a shared `shieldon.json` works on a
shell without them. Sessions on a cache the command is not given are left
out; a new password still ends them, as each session keeps a fingerprint
of the password it signed in with.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

A JSON file cannot hold a connection, so for MySQL and PostgreSQL the app
runs the command from a script of its own, which gives it the connection:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Admin panel (preview)

The package carries the admin panel of Shieldon 3.x: the same React
frontend as the PHP package, built and shipped in the package (no Node
tooling to run for it), served by this package under a path of your site,
`/shieldon` by default. This preview serves the login page, the panel's
pages and its built files, signing in (a password, then a code from an
authenticator app or a recovery code), the Account page (password,
two-factor authentication, recovery codes) and the read-only pages: the
Dashboard, Rules, Logs, Audit log, Users, Settings and System pages, the
Edge firewalls pages (each provider's setup, a connection test, the
addresses it holds or waits for, and the edge networks' ranges) and the
Rule components page (the pipeline with what is wrong with its order, a
dry run of a request, and the scanner probes with a path tester). The
System page's health checks are those of the PHP package's
`shieldon:doctor` that apply here: each store answers a
read (the accounts, sessions, two-factor policy, rules, logs, audit log
and edge sync state), the counter store counts, the stored credentials
open with the secret key, the firewall's pipeline builds and its order
passes the order check, and warnings when there is no Owner yet (run
`npx shieldon admin create`), when the counters are one process's memory
or one SQLite file, when `edge.dry_run` is on and when a listed edge
firewall has not synced yet. Changing rules, settings, accounts,
components and the edge from the panel comes in the next releases.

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

With Express or connect: `app.use(shieldonPanelMiddleware(panel))`, which
passes every request outside the panel's path on. Give the panel the
firewall's `visitors` (a `VisitorFactory` with your trusted proxies) so
both see the same client address; the Edge page shows the preset of a
factory `VisitorFactory.forEdge()` built (`Shieldon.panelOptions()` gives
the configured one).

The Rule components page shows and arranges the firewall's own pipeline:
give the panel the `ArrangedPipeline` the firewall runs as `pipeline`
(`Shieldon.panelOptions()` does), and the order and switches it stores
are in force from the next request. Its stages, components
(`ComponentRepository`: `SqlComponentRepository` on a database,
`InMemoryComponentRepository` in memory),
honeypot `traps` and `routes` are the pipeline's, which its dry run and
probe tester use too; the panel then reads the pipeline's settings, so
leave its `settings` and `staticSettings` out. An `InspectionPipeline`
built by hand is only described there: its order and switches do not
reach it, and the System page warns so; give the panel that pipeline's
`components`, `traps` and `routes` so it lists them and its dry run
runs them.

The panel has its own accounts. The first Owner is created on the command
line only, never on the web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

The password is asked for twice without echo (`--password-stdin` reads it
from standard input instead, for scripts). The command also reads the
configuration of "Choosing the storage" (`--config shieldon.json`, the
`SHIELDON_DB_*` variables, or the app's own script with `shieldonCli()`
for MySQL and PostgreSQL), or a module whose default export is the
panel's options, or a function that resolves to them: the command then
uses its `accounts` (and `sessions`, `hasher`). `npx shieldon admin --help`
lists every task and option. Passwords are PBKDF2-HMAC-SHA256 with
600 000 iterations. A new password ends every session signed in with
the old one, in whatever store the server keeps its sessions (its own
memory included): each session keeps a fingerprint of the password hash
it signed in with, and the panel checks it on every request.

Signing in follows the panel's contract: wrong passwords are throttled
per username and address (5 a minute) and per address (20), wrong codes
per account (5 a minute from one address, 15 in 15 minutes from all);
a new password needs the current one in the same request; turning
two-factor authentication on or off and new recovery codes need the
password (or a code) given within the last 15 minutes. Every sign-in and
account event goes to the audit log, which the Audit log page lists, and
so does each change `shieldon admin` makes (create, password, reset-2fa),
as the command line's: `SqlAuditStore` keeps it in the `panel_audit`
table (`PanelSqlSchema` creates it), `InMemoryAuditStore` in this
process's memory, the newest 10 000 entries. The `audit`
option and its types are experimental until the panel's audit log is
complete: they may change in a minor release. With `Shieldon.create()`,
`panelOptions()` gives every one of these stores from the configuration
the firewall's `ArrangedPipeline` and its `visitors`, so the Edge page
shows the preset of `trustedProxies`.
The pages speak of this package in all 15 languages (the app's static
settings and pipeline, `npx shieldon` commands, Node.js), not of the PHP
package's `config/shieldon.php`, `.env` or `php artisan`, with three
exceptions the frontend writes in its components rather than its
messages, which the contract settles in a later stage: until the first
Owner exists, the sign-in page's setup hint reads
`php artisan shieldon:admin create` (run `npx shieldon admin create`
instead, above); and the System page's fallback config path and the API
keys page's MCP install command (pages or states this port does not
serve yet) name `config/shieldon.php` and `composer require laravel/mcp`.
[PANEL.md](PANEL.md) lists them.
[PANEL.md](PANEL.md) says how the frontend is copied from the PHP
repository and built, and where this server differs from the PHP one.

## Documentation

The [documentation index](https://terrylinooo.github.io/shieldon.js/guide/)
describes each document.

- **Getting started:** [Installation](https://terrylinooo.github.io/shieldon.js/guide/installation.html),
  [How it works](https://terrylinooo.github.io/shieldon.js/guide/how-it-works.html),
  [Configuration](https://terrylinooo.github.io/shieldon.js/guide/configuration.html),
  [The middleware](https://terrylinooo.github.io/shieldon.js/guide/middleware.html),
  [Frameworks](https://terrylinooo.github.io/shieldon.js/guide/frameworks.html).
- **Protection:** [Rule components](https://terrylinooo.github.io/shieldon.js/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/guide/honeypot.html),
  [Scanner probes](https://terrylinooo.github.io/shieldon.js/guide/scanner-probes.html),
  [Ban requests made for other sites](https://terrylinooo.github.io/shieldon.js/guide/cross-site-bans.html),
  [The JavaScript cookie](https://terrylinooo.github.io/shieldon.js/guide/javascript-cookie.html),
  [CAPTCHA drivers](https://terrylinooo.github.io/shieldon.js/guide/captcha.html).
- **Operations:** [Storage](https://terrylinooo.github.io/shieldon.js/guide/storage.html),
  [Alerts](https://terrylinooo.github.io/shieldon.js/guide/alerts.html),
  [Edge firewalls](https://terrylinooo.github.io/shieldon.js/guide/edge-firewalls.html),
  [Blocking on the server with fail2ban](https://terrylinooo.github.io/shieldon.js/guide/fail2ban.html),
  [Running on several servers](https://terrylinooo.github.io/shieldon.js/guide/several-servers.html),
  [Known limitations](https://terrylinooo.github.io/shieldon.js/guide/known-limitations.html).
- **Beyond the built-in stages:** [Extending](https://terrylinooo.github.io/shieldon.js/guide/extending.html).

[PORTING.md](PORTING.md) maps every PHP file to its TypeScript
counterpart and lists every intentional difference from PHP.
[CHANGELOG.md](CHANGELOG.md) lists the changes per release.

## Also available for

- [PHP](https://github.com/terrylinooo/shieldon), the original, with
  first-class Laravel integration and an admin panel
  ([documentation](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Development

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

The documentation site lives in `docs/`: `npm run docs:dev` there serves
it, and `npm run docs:check -- <code>` checks a translation.

## Author

Created by **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (English)](https://terryl.in/en/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## License

MIT, see [LICENSE](LICENSE).
