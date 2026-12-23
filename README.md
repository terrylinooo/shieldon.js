<h1><img src="docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), or every visitor looks
like the proxy's address and the proxy itself gets banned; see
[Installation](https://terrylinooo.github.io/shieldon.js/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Schedule the clean-up (`PruneExpired`, `counters.prune()`) on one server.

[Installation](https://terrylinooo.github.io/shieldon.js/guide/installation.html)
covers each step in full, and
[Frameworks](https://terrylinooo.github.io/shieldon.js/guide/frameworks.html)
shows Express, Fastify, Koa, Hono, NestJS and Next.js.

## Admin panel (preview)

The package carries the admin panel of Shieldon 3.x: the same React
frontend as the PHP package, built and shipped in the package (no Node
tooling to run for it), served by this package under a path of your site,
`/shieldon` by default. This preview serves the login page, the panel's
pages and its built files, signing in (a password, then a code from an
authenticator app or a recovery code) and the Account page (password,
two-factor authentication, recovery codes); the other screens' API comes
in the next releases.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlCounterStore,
  SqlSchema,
  SqlSessionStore,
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
both see the same client address.

The panel has its own accounts. The first Owner is created on the command
line only, never on the web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

The password is asked for twice without echo (`--password-stdin` reads it
from standard input instead, for scripts). For MySQL, PostgreSQL or
another store, point `--config` at a module whose default export is the
panel's options, or a function that resolves to them: the command uses
its `accounts` (and `sessions`, `hasher`). `npx shieldon admin --help`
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
password (or a code) given within the last 15 minutes. The panel's audit
log comes in a later release; until then give an `audit` option (a
`PanelAuditTrail`) to keep its sign-in and account events. The `audit`
option and its types are experimental: they may change before that
release.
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
