# shieldon

A web application firewall for Node.js: the TypeScript port of
[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core.

Shieldon looks at every request before your application does. It denies
addresses and crawlers you do not want, verifies search engines by DNS,
counts how fast and how strangely each client browses, and shows a CAPTCHA
to the ones that look like scripts. A visitor who solves it goes on
browsing; a script that keeps hammering can be banned for good, and
permanent bans can be pushed to your edge firewall (Cloudflare, AWS WAF,
Google Cloud Armor, Azure WAF).

- Plain Node.js: a request listener for `node:http` and a
  connect / Express middleware, and recipes for the other frameworks.
- No runtime dependencies: only `node:` builtins. ESM only, Node.js 22.13
  or later, written in strict TypeScript with its declarations shipped.
- Everything that does I/O (DNS, HTTP, storage, cache) is asynchronous and
  sits behind a small interface you can replace.
- The same detection, defaults, data formats and database schema as the
  PHP package, so a PHP and a Node application can share one database.

## How it defends

Every request runs through a pipeline of stages. Rules decide from what
the request looks like, filters from how the client behaves. A suspicious
client gets a CAPTCHA and a temporary ban; one that keeps going can be
banned for good. See [How it works](docs/how-it-works.md).

## Features

- **[Rules](docs/how-it-works.md#rules)**: IP allow and deny lists, stored
  bans, user agents, headers and reverse DNS.
- **[Trusted crawlers](docs/how-it-works.md#rules)**: Google, Bing and
  others verified by DNS; impostors are denied.
- **[Behaviour filters](docs/how-it-works.md#filters)**: request rates, a
  JavaScript cookie, the referer, sessions per client and visitors online.
- **[CAPTCHA](docs/captcha.md)**: an image, proof of work or a slider
  puzzle with no third party, or reCAPTCHA and Turnstile.
- **[Honeypot](docs/without-a-framework.md#honeypot)**: decoy URLs hidden in
  your JavaScript ban the scanners that request them.
- **[Scanner probes](docs/without-a-framework.md#scanner-probes)**: `/.env`,
  `/wp-login.php` and the other paths scanners try are denied, and a
  scanner that keeps trying is banned.
- **[Edge firewalls](docs/without-a-framework.md#edge-firewall)**: permanent
  bans pushed to Cloudflare, AWS WAF, Google Cloud Armor or Azure WAF.
- **[Alerts](docs/without-a-framework.md#alerts)**: Slack, Discord and
  Telegram, with flood protection.
- **[Run-time settings and actions](docs/settings-and-actions.md)**: ban,
  allow and unban addresses, and change the limits without a deploy.
- **[Storage](docs/storage.md)**: SQLite built in, MySQL and PostgreSQL
  through a few lines over your driver, or any cache for the counters.

## Install

```sh
npm install shieldon
```

## Quick start

Put the firewall in front of a `node:http` server. The stores here are
SQLite through `node:sqlite`; see [Storage](docs/storage.md) for MySQL,
PostgreSQL and caches.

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
page, or JSON when the client asks for JSON. The CAPTCHA form posts to
`/shieldon/challenge`, and a visitor who solves it goes back to the page
they asked for. That path is rate limited to 10 posts a minute per client,
as in the PHP package, so nobody can loop solve-and-reset or flood a
CAPTCHA provider through it; with several processes, pass the shared store
as `counters` so they count together.

With Express or connect, use the middleware instead, before your routes:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve }));
```

Behind a CDN or a load balancer, tell the firewall first
(`visitors: new VisitorFactory({ trustedProxies: [...] })`, or
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), or every visitor looks
like the proxy's address and the proxy itself gets banned.

- [Frameworks](docs/frameworks.md): Express, Fastify, Koa, Hono, NestJS
  and Next.js.
- [Without a framework](docs/without-a-framework.md): the middleware's
  options, the honeypot, the scanner probes, alerts and the edge firewall.

## Documentation

- [How it works](docs/how-it-works.md): stages, verdicts, rules, filters
  and bans.
- [Without a framework](docs/without-a-framework.md) and
  [Frameworks](docs/frameworks.md).
- [CAPTCHA drivers](docs/captcha.md).
- [Run-time settings and actions](docs/settings-and-actions.md).
- [Storage](docs/storage.md).
- [Extending](docs/extending.md): stages and CAPTCHA drivers of your own.
- [Known limitations](docs/known-limitations.md).

[PORTING.md](PORTING.md) maps every PHP file to its TypeScript
counterpart and lists every intentional difference from PHP.
[CHANGELOG.md](CHANGELOG.md) lists the changes per release.

## Development

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

## Author

Created by **Terry Lin** — [terryl.in](https://terryl.in).

## License

MIT, see [LICENSE](LICENSE).
