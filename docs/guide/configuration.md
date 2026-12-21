# Configuration

[All documentation](README.md)

Shieldon has no configuration file: you build each stage, store and
action with its options, in code, once at start-up. This page lists the
options of each stage, says which settings can change at run time and how
to layer them over your static configuration, describes the actions that
ban, allow and reset, and covers the visitor-facing pages and their
translations. The middleware's own options are in
[The middleware](middleware.md#options).

## The stages

Each stage takes its options as an object. Every option has a default,
so `{}` (or nothing) works, but for the stores and resolvers a stage
needs.

| Stage                | Built with                                               | Options (defaults)                                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: addresses and CIDR ranges (none); `denyAll`: deny everyone not allowed (`false`).                                                                                                        |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | An `Escalation` to turn escalation on (none): `attempts` (10), `within` (5), `resetAfter` (1,800).                                                                                                        |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` for no limit), `rememberVerified` (3,600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86,400; `null` for good), `crawlers` (none), `banCrossSite` (`false`). See [Honeypot](honeypot.md).                                                                                         |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86,400; `null` for good), `banAfter` (3), `banWindow` (600), `crawlers` (none), `banCrossSite` (`false`), `routes` (none). See [Scanner probes](scanner-probes.md).                         |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: fragments of user agents (none); `denyEmpty` (`false`).                                                                                                                                           |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: a header name to a fragment or fragments (none); `require`: headers every request must send (none).                                                                                               |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: domains (none); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                     |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (each off when left out or `null`); `ipv6Prefix` (64).                                                                                                      |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3,600), `ipv6Prefix` (64). See [The JavaScript cookie](javascript-cookie.md).                                                                      |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3,600), `ipv6Prefix` (64).                                                                                                                                                        |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3,600), `ipv6Prefix` (64).                                                                                                                                                         |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1,000), `period` (300 seconds online after the last request), `ipv6Prefix` (64).                                                                                                                 |

The resolver of `TrustedBotRule` and `RdnsRule` is a `HostnameResolver`:
`new CachedResolver(new SystemResolver(), cache)` looks up DNS through
`node:dns` with a timeout and caches the answers in any `Cache`. The
`Firewall` takes `temporaryBans` (`new TemporaryBans(rules, clock, 3600)`),
`requestedBans` (`new RequestedBans(rules, clock, { counters })`), `events`
and `clock`. An option out of range throws `InvalidArgumentError` when
the stage is built, so a typo fails at start-up rather than on a request.

## Run-time settings

The PHP package's admin panel changes some options without a deploy. The
panel is part of the Laravel integration and is not ported, but what it
calls is: the settings, their schema and the actions. Build your own
admin screen, CLI or API on them.

`Settings.resolve(staticConfig, stored, schema)` layers the stored
settings (a `SettingsRepository`) over your static configuration, nested
by key segment, and types every key the schema knows: an environment
string such as `"60"` becomes `60`, `"false"` becomes `false`. A value
that does not fit its setting is refused with an `InvalidSettingError`
naming the setting (`error.key`), rather than skipped, so a store edited
by hand never quietly weakens the firewall.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` lists the keys an administrator may change
  (the IP lists, the filters' limits, the bans, the honeypot and probe
  bans, the CAPTCHA driver's name, the pages, the log retention, the
  alerts' kinds, the edge setup and the pipeline order). Anything that
  names a class, a connection or a file stays static on purpose. Add your
  own; see [Extending](extending.md#your-own-settings).
- `UpdateSettings` checks the whole result before anything is written (a
  range typed wrong, escalation windows the wrong way round), and passes
  it to your `check` callback for what only your app can tell. Nothing is
  written or announced when a value is refused.
- The settings feed your stages: read them when you build the stages
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`),
  and build the pipeline again when `SettingsUpdated` says they changed.
- **Credentials.** The edge providers' secrets
  (`edge.providers.cloudflare.api_token`, ...) may be stored, sealed by a
  `SecretBox` you give `UpdateSettings` as `secrets`; without one they are
  refused. `await settings.secret(key, box)` opens one into a `Secret`.
  A `SecretBox` is two methods, `seal()` and `open()`, for example
  AES-256-GCM with `node:crypto` and a key from your secret manager; an
  `open()` that cannot authenticate a value throws
  `UnreadableSecretError.sealedElsewhere()`, whose message names the
  setting, never the value.

## Actions

Each action is a class with one `run()` method, given the stores and,
optionally, an `EventDispatcher` that hears what it did:

| Action             | What it does                                                                             | Event             |
| ------------------ | ---------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Bans an address, for `seconds` or for good. A CAPTCHA cannot lift it. Replaces an allow. | `IpBanned`        |
| `UnbanIp`          | Lifts the ban of an address, temporary or permanent; leaves an allow alone.              | `IpUnbanned`      |
| `AllowIp`          | Allows an address, for `seconds` or for good: it skips every stage after `RuleListRule`. | `IpAllowed`       |
| `RevokeAllow`      | Takes the allow of an address back; leaves a ban alone.                                  | `AllowRevoked`    |
| `ResetCounters`    | Starts the filter counts of an address over, as a solved CAPTCHA does.                   | `CountersReset`   |
| `PruneExpired`     | Deletes expired rules and logs older than the retention. A scheduled job.                | `ExpiredPruned`   |
| `ResolveChallenge` | Checks a challenged visitor's answer (the middleware calls it).                          | `CaptchaPassed`   |
| `UpdateSettings`   | Stores run-time settings, checked against the schema.                                    | `SettingsUpdated` |
| `ArrangePipeline`  | Stores a new order of the stages, refused when `OrderJudge` finds an error.              | `SettingsUpdated` |
| `KeepOffEdge`      | Adds addresses to the `edge.never_block` setting, so the next edge sync removes them.    | `SettingsUpdated` |
| `SyncEdge`         | Pushes the permanent bans to the edge firewalls and records the run.                     | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

An address is accepted in any spelling and stored canonical
(`2001:DB8::1` as `2001:db8::1`); an invalid one, or a length outside one
second to a hundred years, rejects with `InvalidArgumentError`.

## Pages and translations

The challenge, rejection and queue pages are plain HTML built by the
middleware, in English by default. Translate them with the middleware's
options:

- `locale`: the language of the pages and the CAPTCHA (a value, or
  `(req, res) => value` per request), put in `<html lang>`. A language
  written right to left (Arabic, Hebrew, Persian, ...) also sets
  `dir="rtl"`.
- `texts`: the page texts, keyed as `PAGE_TEXTS` (`challenge.heading`,
  `rejection.message`, `queue.position`, ...); a key you leave out keeps
  its English text.
- `captchaTexts`: the CAPTCHA drivers' texts (`image.label`,
  `pow.working`, `slider.hint`, ...; see `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` adds a link for people blocked by mistake: an `http(s)` or
`mailto` URL, or a path. `showReason: true` adds the reason code, such as
`minutely_limit`, to pages and JSON; see
[Verdicts](how-it-works.md#verdicts). For pages of your own, call the
`Firewall` yourself and answer its verdict; see
[The middleware](middleware.md#answering-the-verdict-yourself).

## See also

- [Installation](installation.md).
- [The middleware](middleware.md): the middleware's options.
- [Extending](extending.md#your-own-settings): settings of your own.
