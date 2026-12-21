# Installation

[All documentation](README.md)

This guide installs Shieldon in a Node.js application: the package, its
tables, the firewall and the middleware, the client's address behind a
proxy, and the scheduled clean-up. It ends with a check to run and what
to do after updating Shieldon. For Express, Fastify, Koa and the other
frameworks, see [Frameworks](frameworks.md).

## Requirements

- Node.js 22.13 or later. The package is ESM only, written in strict
  TypeScript, and ships its type declarations.
- No runtime dependencies: Shieldon uses only `node:` builtins and the
  global `fetch`.
- A store for the stored rules, logs and settings: SQLite through
  `node:sqlite` (built in), or MySQL, MariaDB or PostgreSQL through a few
  lines over the driver you already use. See [Storage](storage.md).
- A counter store every process shares, for the filters' counts: the SQL
  store, or a cache every process reaches (`FileCache` on one host, an
  adapter over Redis or Memcached across hosts). An in-process store
  counts each process apart, so a client spreading its requests over
  them slips under the limits.
- Nothing for the image, proof-of-work and slider CAPTCHAs (they draw
  without any image library); Google reCAPTCHA and Cloudflare Turnstile
  need their keys. See [CAPTCHA drivers](captcha.md).

## Install the package

```sh
npm install shieldon
```

## Create the tables

The SQL stores use the tables of the PHP package's PDO stores, so a PHP
and a Node application can share one database. `SqlSchema` creates what
is missing and leaves the rest alone, so run it on each deploy:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

The table prefix is the second argument of `Database` (`shieldon_` by
default).

> **Create the tables before the firewall takes requests.** The stored
> rules are read on every request. Until the tables exist, and whenever
> the database is down, requests through the middleware fail with an
> error instead of going through unchecked: the firewall fails closed.

## Protect your server

Build the stages, the stores and the `Firewall` once at start-up, and put
the middleware in front of your application. A `node:http` server with
the stores in SQLite:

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

A request the firewall lets through reaches your listener. A blocked one
gets a 403 page (with the CAPTCHA when it is challenged) or a 503 queue
page, or JSON when the client asks for JSON. The CAPTCHA form posts to
`/shieldon/challenge`, and a visitor who solves it goes back to the page
they asked for.

- With Express or connect, use `shieldonMiddleware()` with the same
  options instead, before your routes; see [Frameworks](frameworks.md).
- [The middleware](middleware.md) lists every option, such as the
  session id for the session filters, the language of the pages and a
  Content-Security-Policy nonce.
- Add the stages you need: the [honeypot](honeypot.md), the
  [scanner probes](scanner-probes.md), the trusted crawlers and the other
  rules and filters in [How it works](how-it-works.md). Pass them to
  `InspectionPipeline` in the order they should run.
- Run the firewall first, before your routes and static files, and on
  every request: the scanner probes and the honeypot only see what
  reaches them.

## Behind a CDN or a load balancer

Behind a CDN or a load balancer, the connection comes from the proxy, not
the visitor. Until Shieldon is told, every visitor has the proxy's
address: they all share one set of counters, a few busy minutes
challenge everyone, and a ban falls on the proxy, and with it on every
visitor. Set this up before you put the middleware in front of real
traffic:

- **Behind an edge** (Cloudflare, Amazon CloudFront, Google's load
  balancer, Azure Front Door), build the visitors for it:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Shieldon then reads the client's address from the edge's header, and
  only when the connection comes from the edge's published ranges. See
  [The real client IP behind an edge](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Behind a load balancer or a reverse proxy of your own**, list its
  addresses: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  Shieldon walks `X-Forwarded-For` from the right past them. With an
  edge in front of it as well, see
  [Running on several servers](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Pass the factory to the middleware as `visitors`. Shieldon reads the
client IP itself: Express's `trust proxy` and similar framework settings
are not read.

## Schedule the clean-up

Run these from cron or a scheduler, on one server, never on requests:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Check the setup

Send one made-up request through the firewall from a script, with the
same configuration as the server, to see that the stores answer and what
the pipeline decides:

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

Running it counts one request for that address, as a real one would.

## After updating Shieldon

After `npm update shieldon`:

1. Run `new SqlSchema(db).create()` (on each deploy, as above) for new
   tables and columns.
2. Read [CHANGELOG.md](../../CHANGELOG.md) for what changed.

## See also

- [How it works](how-it-works.md): what the firewall does with each
  request.
- [The middleware](middleware.md): every option of the middleware.
- [Configuration](configuration.md): the options of each stage.
