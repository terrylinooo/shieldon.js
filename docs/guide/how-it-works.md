# How it works

[All documentation](README.md)

This page explains what Shieldon does with a request: the terms it uses,
the layers it defends in, the inspection pipeline every request goes
through, the verdicts it can reach, the rules and filters that reach
them, and the bans that follow. The pages linked from here cover each
piece in full.

## Terms

| Term                | Meaning                                                                                                                                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stage               | One step of the inspection pipeline: a rule or a filter.                                                                                                                                                                                                  |
| Rule                | A stage that decides from what the request looks like (its address, user agent, headers, path).                                                                                                                                                           |
| Filter              | A stage that decides from how the client behaves over time (its counts).                                                                                                                                                                                  |
| Component           | A stage built from data, without code; see [Rule components](rule-components.md).                                                                                                                                                                         |
| Verdict             | What a stage decides: allow, deny, challenge or queue.                                                                                                                                                                                                    |
| Blocked             | A request that got any verdict but allow.                                                                                                                                                                                                                 |
| Trusted crawler     | A search engine crawler (Google, Bing and others) verified by DNS.                                                                                                                                                                                        |
| Temporary ban       | A ban that starts when a stage (usually a filter) challenges a visitor; it ends after a while, or when the visitor solves the CAPTCHA.                                                                                                                    |
| Permanent ban       | A ban that never ends on its own and that a CAPTCHA cannot lift: an escalated ban, a manual ban without an expiry, or a stage-requested ban without one. These, and manual bans with an expiry, can be pushed to the [edge firewalls](edge-firewalls.md). |
| Manual ban          | A ban made by an administrator (`BanIp`), with or without an expiry. A CAPTCHA cannot lift it.                                                                                                                                                            |
| Stage-requested ban | A ban a stage asks for when it denies, such as the honeypot's: for a day by default, or without an expiry.                                                                                                                                                |

## Layers

![Shieldon's layers: requests pass the edge blocklist (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) which drops banned clients, then an optional server layer running fail2ban, then your JavaScript / TypeScript (Node.js) app's firewall middleware and inspection pipeline returning allow, deny 403, challenge CAPTCHA or queue 503; bans that expire stay in the app while permanent bans (by escalation, off by default) and manual bans are pushed to the edge and written to a log for fail2ban.](../images/layers.svg)

Shieldon defends in layers. From the outside in, a request meets:

- **Edge.** Cloudflare, AWS WAF, Google Cloud Armor or Azure WAF, in front
  of the server. Permanent bans can be pushed there, so a banned client
  is dropped before it costs the server anything. Behind an edge,
  Shieldon reads the client's real address from the edge's header. See
  [Edge firewalls](edge-firewalls.md).
- **Server** (optional). fail2ban, between the edge and the app.
  Shieldon never changes the server's own firewall, but a few lines of
  your own can write each permanent ban to a log that fail2ban reads, so
  the server's firewall drops the client before Node.js runs. This suits
  a single server that visitors reach directly; behind an edge, the
  server only sees the edge's address. See [fail2ban](fail2ban.md).
- **Application.** Shieldon runs in front of your code. Its rules decide
  from what a request looks like, its filters from how the client
  behaves; a suspicious client gets a CAPTCHA and a temporary ban, and
  one that keeps going can be banned for good.

## The inspection pipeline

![How a request moves through the inspection pipeline: the stages run in order, the IP rule and the stored rules first, then the trusted crawlers, the honeypot, the scanner probes and the other rules, then the filters; the first stage that returns a verdict decides; allow lets the request through to the app, deny answers 403, challenge shows a CAPTCHA and starts a temporary ban, queue answers 503; a request no stage decides is allowed.](../images/pipeline.svg)

Each request becomes a `Visitor` (IP, user agent, headers, session,
method, path), built by a `VisitorFactory`. The `Firewall` runs it through
the `InspectionPipeline`: the stages you give it, in order. The first
stage that returns a verdict decides; a visitor that passes every stage
is allowed.

The order Shieldon ships (`BuiltinStages.CLASSES`, the order of the PHP
package's default configuration):

| Stage                | What it decides from                                                         |
| -------------------- | ---------------------------------------------------------------------------- |
| `IpRule`             | The IP allow and deny lists.                                                 |
| `RuleListRule`       | The allows and bans stored in the rule store.                                |
| `TrustedBotRule`     | Trusted crawlers: search engines, verified by DNS.                           |
| `HoneypotRule`       | A request for a [decoy URL](honeypot.md).                                    |
| `ProbeRule`          | A path [vulnerability scanners](scanner-probes.md) try.                      |
| `UserAgentRule`      | The user agent.                                                              |
| `HeaderRule`         | The request's headers.                                                       |
| `RdnsRule`           | The client's reverse DNS name.                                               |
| `FrequencyFilter`    | How many requests the client sent.                                           |
| `CookieFilter`       | Whether the client ran the [JavaScript cookie](javascript-cookie.md) script. |
| `RefererFilter`      | Requests without a `Referer`.                                                |
| `MultiSessionFilter` | Sessions per client.                                                         |
| `SessionLimitFilter` | Visitors online at once.                                                     |

Put in only the stages you want: a stage you leave out costs nothing.
Keep the rules before the filters: an allowed IP or a trusted crawler
skips every stage after its rule. `OrderJudge` checks an order and says
what is wrong with it (a filter above the allow list, the stored rules
left out while temporary bans are on, ...); see
[Rule components](rule-components.md#the-order-check). A request no stage
decides gets `Verdict.undecided()`, an allow: test a verdict with
`isAllowed()` or its `action`, never by comparing it with
`Verdict.allow()`.

## Verdicts

| Verdict   | What the visitor gets from the middleware                                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| allow     | Your application.                                                                                                                                               |
| deny      | A 403 rejection page.                                                                                                                                           |
| challenge | A 403 page with a [CAPTCHA](captcha.md). Solving it lifts the visitor's temporary ban, starts their counts over and sends them back to the page they asked for. |
| queue     | A 503 page saying the site is busy (the online limit).                                                                                                          |

Clients that ask for JSON (their first `Accept` type is JSON) get
`{"message", "action"}` instead, with `retry_after` and a `Retry-After`
header when the block ends, or a queue `position`. `Retry-After` is sent
with the 403 pages too, on purpose: a temporary ban ends, and it is the
header clients already read for "come back later".

Internal reason codes (such as `minutely_limit`) are never shown unless
you pass `showReason: true` to the middleware: useful for support, but it
tells a scraper which limit it hit. The verdict's detail is never shown.
The pages' texts can be translated; see
[Configuration](configuration.md#pages-and-translations).

## Rules

**Rules** decide from what the request looks like:

- `IpRule`: IPv4 and IPv6 addresses and CIDR ranges. The allow list
  wins; `denyAll` denies everyone not allowed.
- `RuleListRule`: the allows and bans in the rule store (manual allows and
  bans, temporary bans, the bans stages asked for), and escalation.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook and Twitter, and
  any crawler you add, verified by reverse and forward DNS. A trusted
  crawler is allowed; impostors using their user agent are denied. Each
  outcome is remembered per address, and new addresses are verified
  within a lookup budget per client and in all (`lookupsPerClient`,
  `lookupsTotal`), so a flood of fake crawlers cannot keep the resolver
  busy.
- `HoneypotRule`: bans a client that requests a decoy URL; see
  [Honeypot](honeypot.md).
- `ProbeRule`: denies the paths vulnerability scanners try, such as
  `/.env` or `/wp-login.php`, and bans a client that keeps trying; see
  [Scanner probes](scanner-probes.md).
- `UserAgentRule`: fragments of user agents to deny, and optionally an
  empty user agent.
- `HeaderRule`: header values to deny, and headers every browser sends
  that a request must have.
- `RdnsRule`: denies hostnames under the domains you list, and optionally
  clients without a hostname or whose hostname does not resolve back. It
  looks up DNS on every request (cached per address) with no lookup
  budget, so use it only behind something that bounds that, such as a
  CDN or a proxy rate limit.

[Configuration](configuration.md#the-stages) lists each stage's options.

## Filters

**Filters** count what each client does in the `CounterStore`, and
challenge a client over a limit:

- `FrequencyFilter`: requests per second, minute, hour and day; each
  limit you leave out (or set to `null`) is off. The PHP package's
  defaults are 5, 60, 1,000 and 5,000.
- `CookieFilter`: a cookie set by JavaScript; see
  [The JavaScript cookie](javascript-cookie.md).
- `RefererFilter`: requests without a `Referer`.
- `MultiSessionFilter`: distinct sessions per client. It needs the
  middleware's `sessionId` option.
- `SessionLimitFilter`: visitors online at once. Instead of a challenge,
  a visitor over the limit is queued (a 503). Visitors are counted by
  session, so a bot that drops its session cookie takes a new seat per
  request: keep the frequency filter in front.

A client is an IPv4 address or an IPv6 `/64` (`ipv6Prefix`). Every
process that serves requests must share the counter store; see
[Running on several servers](several-servers.md).

## Bans

- **Temporary bans.** With `TemporaryBans` given to the `Firewall`, a
  visitor a stage challenges is banned for its `seconds` (3,600, an hour)
  and sees the CAPTCHA on every request until they solve it or the ban
  ends. Without it, the challenge lasts only as long as the window that
  tripped.
- **Escalation** (off by default). `RuleListRule` with an `Escalation`
  bans for good a banned visitor that keeps sending requests in quick
  succession: `attempts` (10) requests, each at most `within` (5) seconds
  after the last; a pause longer than `resetAfter` (1,800) seconds starts
  the count over. It costs one write to the rule store per request from a
  banned visitor. Turn it on with care: a permanent ban never expires,
  and people trip it too (someone reloading the challenge page, a
  single-page app that fires several requests per view, many users behind
  one shared IP, social media crawlers that fetch a link several times).
- **Manual bans** are made with `BanIp`; see
  [Configuration](configuration.md#actions). A CAPTCHA cannot lift them.
- **Bans a stage asks for.** The [honeypot](honeypot.md) and the
  [scanner probes](scanner-probes.md) ask the `Firewall` to ban the
  client, for a day by default; give it a `RequestedBans` to store them.
  A [stage of your own](extending.md#asking-for-a-ban) can ask too.

Bans are read by `RuleListRule`: without it, temporary bans are stored
but nothing acts on them. Permanent bans can be pushed to the
[edge firewalls](edge-firewalls.md) and to [fail2ban](fail2ban.md).

## Events

Give the `Firewall` and the actions an `EventDispatcher` to hear what
they do: `IpBanned`, `BanEscalated` and `VisitorBlocked` from the
firewall, `CaptchaPassed` from `ResolveChallenge`, and the events of the
[actions](configuration.md#actions). The [alerts](alerts.md) are
listeners of these events, and so is the [fail2ban](fail2ban.md) log.

## See also

- [Rule components](rule-components.md): the order check and stages built
  from data.
- [Configuration](configuration.md): every option of the rules, filters
  and bans.
- [Known limitations](known-limitations.md).
