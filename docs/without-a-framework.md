# Without a framework

[All documentation](README.md)

Shieldon needs nothing but Node.js. You build the stages, the stores and
the `Firewall` yourself, and put them in front of your server with the
middleware. This page shows a plain `node:http` server, the middleware's
options, then adds the honeypot, the scanner probes, ban alerts, the edge
firewall sync and the real client IP behind an edge. For Express, Fastify,
Koa and the others, see [Frameworks](frameworks.md).

- [A server](#a-server)
- [The middleware](#the-middleware)
- [Honeypot](#honeypot)
- [Scanner probes](#scanner-probes)
- [Alerts](#alerts)
- [Edge firewall](#edge-firewall)
- [Scheduled jobs](#scheduled-jobs)

## A server

A `node:http` server with the stores in SQLite:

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

### Notes

- The SQL stores work with SQLite (built in), MySQL, MariaDB and
  PostgreSQL (a few lines over your driver; see [Storage](storage.md)).
  The table prefix is the second argument of `Database` (`shieldon_` by
  default), and the tables are those of the PHP package.
- Without a database, `CacheCounterStore` keeps the counters in any
  `Cache` (`MapCache`, `FileCache`, or an adapter over Redis).
- Pass an `EventDispatcher` to `Firewall` and the actions to log blocked
  visitors or send alerts (see [Alerts](#alerts)). The stores include
  `SqlLogRepository` for the logs.
- Schedule `PruneExpired` and `SqlCounterStore.prune()` instead of running
  them on requests; see [Scheduled jobs](#scheduled-jobs).
- With the JavaScript cookie filter, print `cookieFilter.script(nonce)` in
  your pages' `<head>`.

## The middleware

`shieldonHandler(options, listener)` wraps a `node:http` request
listener; `shieldonMiddleware(options)` is the same as connect / Express
middleware (`(req, res, next)`); and `new Shield(options).handle(req, res)`
is what both call, for any framework that gives you Node's `req` and `res`
(it resolves to `true` when it answered the request).

| Option           | Default                         | What it does                                                                                                                                                                                             |
| ---------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (required)                      | The `Firewall` that inspects every request.                                                                                                                                                              |
| `visitors`       | `new VisitorFactory()`          | Builds the `Visitor`: the trusted proxies, or `VisitorFactory.forEdge()`.                                                                                                                                |
| `captcha`        | none                            | The CAPTCHA a challenged visitor solves. Give it with `resolve`, or neither (one alone throws): without them, a challenged visitor gets the rejection page until the ban ends.                           |
| `resolve`        | none                            | A `ResolveChallenge`: checks the answer, lifts the temporary ban, resets the counts.                                                                                                                     |
| `challengePath`  | `'/shieldon/challenge'`         | Where the challenge form posts to. The middleware answers a POST there itself.                                                                                                                           |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | How many challenge posts one client (an IPv4 address, or an IPv6 /64; `ipv6Prefix` sets the bits) may make per window, as Laravel's `throttle:10,1`; over it, 429 with Retry-After. `null` turns it off. |
| `counters`       | an in-process store             | The `CounterStore` the challenge limit is counted in. Pass your shared store (`SqlCounterStore`, ...) when the app runs as several processes.                                                            |
| `clock`          | `new SystemClock()`             | The clock of the challenge limit.                                                                                                                                                                        |
| `sessionId`      | none                            | `(req) => string \| null`: the visitor's session, for the session filters.                                                                                                                               |
| `locale`         | `'en'`                          | The language of the pages and the CAPTCHA (a value or `(req, res) => value`), which also sets `dir="rtl"` for Arabic, Hebrew, Persian, ...                                                               |
| `nonce`          | none                            | The page's Content-Security-Policy nonce (a value or a function), put on the page's `<style>` and the CAPTCHA's scripts.                                                                                 |
| `texts`          | English                         | Translated page texts, keyed as `PAGE_TEXTS` (a value or a function).                                                                                                                                    |
| `captchaTexts`   | English                         | Translated CAPTCHA texts (`image.label`, `pow.working`, ...; see `FormOptions`).                                                                                                                         |
| `contactUrl`     | none                            | A link for a visitor who thinks the block is a mistake: an http(s) or mailto URL, or a path.                                                                                                             |
| `showReason`     | `false`                         | Show the reason code (`minutely_limit`, ...) on the pages and in JSON.                                                                                                                                   |
| `maxBodyBytes`   | `65536`                         | The largest challenge form read; a larger one gets 413.                                                                                                                                                  |
| `skip`           | none                            | `(req) => boolean`: requests the firewall leaves alone, such as a health check.                                                                                                                          |
| `onError`        | a bare 500                      | `shieldonHandler` only: what to do when the firewall or a store fails. `shieldonMiddleware` calls `next(error)` instead.                                                                                 |

- **The firewall fails closed.** When a store fails, the request is not
  let through unchecked: `shieldonHandler` answers 500 (and writes the
  error's name and message, never a secret, to standard error), the
  connect middleware passes the error to `next(error)`.
- **The challenge form** posts to `challengePath`, with a hidden `return`
  field holding the page asked for. Anything that could leave the site
  (`//host`, a scheme, a backslash) is sent back to `/` instead, so the
  form is no open redirect. A solved CAPTCHA answers 303 to that page (or
  `{"passed": true, "redirect": ...}` to JSON clients), a wrong one shows
  the page again with 422 and a new CAPTCHA, and a visitor banned for good
  gets the rejection page without the CAPTCHA being checked. The form is
  read from the request (`application/x-www-form-urlencoded`), or from
  `req.body` when a body parser ran first.
- **The challenge form is rate limited.** Every POST to `challengePath`
  counts against the client's `challengeLimit` (10 a minute by default,
  as the PHP integration's `throttle:10,1`), whatever the CAPTCHA driver.
  Without it, a scripted solver could solve, be let back in with its
  counts reset, and go again, and the reCAPTCHA and Turnstile drivers
  would call Google or Cloudflare once per post. Over the limit the client
  gets 429 with Retry-After and its post is not checked. Keep the limit on;
  with several processes, pass the shared `counters` so they count
  together.
- **The pages are never cached** (`Cache-Control: no-store, private`),
  and show only `Verdict.visibleContext()`: how long the ban lasts and a
  queue position.
- **Once per request.** A request goes through the firewall once, even
  when two layers use the middleware. `verdictOf(req)` gives the verdict
  of a request it let through.
- **CAPTCHA styles.** A driver with styles (the slider puzzle) has them
  put in the page's `<style>` for you.
- **Run it first**, before your routes and static files, and on every
  request: the scanner probes and the honeypot only see what reaches them.

## Honeypot

Make the trap file once with `TrapGenerator` and save it with `TrapFile`,
put `HoneypotRule` in the pipeline below the IP rule and the stored rules,
and give the `Firewall` a `RequestedBans` to store the bans the stage asks
for. Your server must send each trap's path to the firewall (any method),
and your build must put the paths in your scripts (`(await
traps.load())?.traps`, a list of `Trap` objects whose `path` is the URL;
`null` when the file is missing or unusable):

```ts
import { HoneypotRule, RequestedBans, TrapFile, TrapGenerator } from 'shieldon';

const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');
// Once: await traps.write(new TrapGenerator().generate(12)); // the default keywords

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

Any stage of yours can ask for a ban the same way: return
`Verdict.deny(reason, { ban: BanRequest.for(3600) })` (or
`BanRequest.forGood()`). `BanRequest.for(3600).waitingFor(3, 600)` waits
for the third such request from the address within 600 seconds;
`RequestedBans` counts them in the counter store you give it, and bans at
the first without one.

## Scanner probes

`DefaultCatalogue.groups()` is the shipped catalogue without the groups
switched off by default (`php_files`); pass the names to leave out
instead, or add your own groups. `ProbeRule` checks only the requests that
reach it, so run the firewall on every request. Pass an `AppRoutes` (one
method: the route that answers a visitor's path, or null) to let your
routes win over the patterns; `StaticAppRoutes` takes a list of paths,
written as patterns:

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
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

## Alerts

Shieldon sends ban alerts to a Slack or Discord webhook and to a Telegram
chat through the global `fetch`. Wire them into the firewall's events:

<!-- test/plain-node-alerts.test.ts runs this wiring. -->

```ts
import {
  AlertChannels,
  AlertComposer,
  AlertKind,
  AlertThrottle,
  BanIp,
  EventDispatcher,
  FetchWebhookPoster,
  SendBanAlerts,
  VisitorBlocked,
  listen,
} from 'shieldon';

// A short timeout: the request that caused the ban waits for the channels.
const poster = new FetchWebhookPoster({ timeout: 3000 });

// Only the channels you configured: an empty or missing setting leaves its
// channel out. A malformed one (a token with a typo) costs its own channel,
// reported, not the request. Telegram needs both its token and the chat id.
const channels = AlertChannels.fromSettings(poster, {
  slack_webhook_url: process.env['SHIELDON_SLACK_WEBHOOK_URL'] ?? null,
  discord_webhook_url: process.env['SHIELDON_DISCORD_WEBHOOK_URL'] ?? null,
  telegram_bot_token: process.env['SHIELDON_TELEGRAM_BOT_TOKEN'] ?? null,
  telegram_chat_id: process.env['SHIELDON_TELEGRAM_CHAT_ID'] ?? null,
});

const alerts = SendBanAlerts.throttled(
  channels,
  // One alert per kind every 10 minutes, then "N more bans during this period".
  new AlertThrottle(counters, clock, { window: 600 }),
  {
    writer: new AlertComposer({ site: 'example.com', timezone: 'Asia/Taipei' }),
    kinds: [AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan],
  },
);

// The alerts' listeners and your own, such as a log of blocked visitors.
const events = new EventDispatcher(alerts.listeners(), [
  listen(VisitorBlocked, (event) => {
    console.log(`Shieldon blocked ${event.visitor.ip}`);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
const ban = new BanIp(rules, clock, events); // manual bans alert too
```

- Keep the webhook URLs and the bot token in your configuration: they are
  secrets. The senders keep them in a `Secret`, so they never appear in
  what the senders throw or report, in `console.log()` of them, nor in
  `JSON.stringify()`, which refuses them.
- `AlertChannels.fromSettings()` leaves out a channel whose settings are
  malformed and reports it (to standard error, or to its third argument,
  a `report` callback); the other channels and the request carry on.
  `AlertComposer`, `AlertThrottle` and `SendBanAlerts` throw
  `InvalidAlertSettingError` for a malformed option, on purpose, so a typo
  is never quietly replaced: pass constants.
- `kinds` defaults to permanent bans only (`ban_escalated`). It takes the
  `AlertKind` values (`'ban_escalated'`, `'temporary_ban'`,
  `'manual_ban'`, `'honeypot_ban'`, `'probe_ban'`, `'stage_ban'`).
- With the throttle, a ban sends at most two messages per channel (the
  summary of earlier windows, then its own alert), so the request that
  caused it waits at worst about 2 x channels x the timeout. Send the
  alerts after the response instead (below) to keep visitors from
  waiting at all.
- The throttle counts in the `CounterStore`, so every process sharing it
  shares the limit. A window's summary goes out with the first alert of a
  later window; to send it even when no ban follows, call
  `alerts.flush()` from a scheduled job at least once per window, built
  as the requests build it (the same store, `window`, `scope` and
  `kinds`).
- Nothing is retried, and nothing is thrown into the request: a channel
  that fails is reported and the others go on.
- To check the channels, send a test message:
  `await channels.send(new AlertComposer().test(new Date()))` resolves to
  each channel's failure, or null when it was delivered.

### Sending alerts after the response

Hold the ban events with `DeferredAlerts` and send their alerts once the
response is out:

```ts
import { DeferredAlerts } from 'shieldon';

const deferred = new DeferredAlerts(alerts);
const events = new EventDispatcher(deferred.listeners());

// In your listener, or in a middleware of your own:
res.on('finish', () => {
  void deferred.send();
});
```

## Edge firewall

Permanent bans can be pushed to a Cloudflare IP list, AWS WAF IP sets,
Google Cloud Armor address groups or Azure WAF custom rules, so those
clients are dropped at the edge before they reach your server. `EdgeSync`
reconciles: each run reads the list, compares it with the active
permanent bans and applies the difference, so lifted and expired bans
leave the list, and a failed run or a hand edit is put right by the next
one. Give Shieldon a list of its own, blocked by one WAF rule. No cloud
SDK is needed. Run it from cron, for example every five minutes, with the
same configuration and rule store as your server:

<!-- test/plain-node-edge.test.ts runs this example. -->

```ts
import { DesiredBlocklist, EdgeProviders, EdgeSafety, EdgeSync, FetchEdgeHttp } from 'shieldon';

const http = new FetchEdgeHttp({ timeout: 10_000 });

const sync = new EdgeSync(
  new DesiredBlocklist(rules, {
    // Never pushed: your own servers and load balancers, and the list IpRule allows.
    safety: new EdgeSafety({ neverBlock: ['198.51.100.10', '2001:db8::10'], allowed: config.ipAllow }),
    maxEntries: 5000, // the most recent bans first; keep it within your plan's list limit
  }),
  await EdgeProviders.fromSettings(http, {
    cloudflare_api_token: process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] ?? null,
    cloudflare_account_id: process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] ?? null,
    cloudflare_list_id: process.env['SHIELDON_CLOUDFLARE_LIST_ID'] ?? null,
  }),
);

// node shieldon-edge.js --dry-run shows the difference and changes nothing.
for (const result of (await sync.run(process.argv.includes('--dry-run'))).values()) {
  console.log(result.summary());
}
```

- The settings keys of the other providers follow the same pattern:
  `aws_*`, `google_*` and `azure_*` (`SettingsSchema.EDGE_PROVIDERS` lists
  every field). `SyncEdge` runs the sync and keeps what each run did in an
  `EdgeStateRepository` for a dashboard.
- Only permanent bans are pushed: manual bans, escalated bans and bans a
  stage asked for without an expiry. Temporary bans stay with the
  firewall, whose CAPTCHA lifts them. Private, loopback, documentation and
  other special-purpose addresses are never pushed, nor anything in
  `neverBlock` or `allowed`; pass `isTrustedBot: (ip) =>
trustedBotRule.isVerified(ip)` to keep trusted crawlers off the list
  too. `KeepOffEdge` adds addresses to the `edge.never_block` run-time
  setting.
- `run()` never rejects: each provider's result says what changed and, on
  failure, why, with the credentials redacted. Nothing here runs on the
  request path, so an outage at the edge never slows your site.
- Run one sync at a time per list.

### The real client IP behind an edge

Behind an edge, build the visitors with
`VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: [...] })` (or
`Aws`, `Google`, `Azure`) instead of the trusted proxies above, and pass
it to the middleware as `visitors`. It reads the edge's header only when
the connection comes from the edge's published ranges or the proxies you
list. The ranges ship with the package; to use fresher ones, pass
`await EdgeRanges.load(edge, directory)` as its `ranges`.

## Scheduled jobs

Run these from cron or a scheduler, on one server, never on requests:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## See also

- [How it works](how-it-works.md): the stages and verdicts.
- [Frameworks](frameworks.md).
- [Run-time settings and actions](settings-and-actions.md).
- [Extending](extending.md): stages of your own.
