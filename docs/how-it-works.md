# How it works

[All documentation](README.md)

This page explains what Shieldon does with a request: the terms it uses,
the inspection pipeline every request goes through, the verdicts it can
reach, the rules and filters that reach them, and the bans that follow.

## Terms

| Term                | Meaning                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stage               | One step of the inspection pipeline: a rule or a filter.                                                                                                 |
| Rule                | A stage that decides from what the request looks like (its address, user agent, headers, path).                                                          |
| Filter              | A stage that decides from how the client behaves over time (its counts).                                                                                 |
| Verdict             | What a stage decides: allow, deny, challenge or queue.                                                                                                   |
| Blocked             | A request that got any verdict but allow.                                                                                                                |
| Trusted crawler     | A search engine crawler (Google, Bing and others) verified by DNS.                                                                                       |
| Temporary ban       | A ban that starts when a stage (usually a filter) challenges a visitor; it ends after a while, or when the visitor solves the CAPTCHA.                   |
| Permanent ban       | A ban that never ends on its own and that a CAPTCHA cannot lift: an escalated ban, a manual ban without an expiry, or a stage-requested ban without one. |
| Manual ban          | A ban made by an administrator (`BanIp`), with or without an expiry. A CAPTCHA cannot lift it.                                                           |
| Stage-requested ban | A ban a stage asks for when it denies, such as the honeypot's: for a day by default, or without an expiry.                                               |

## The inspection pipeline

Each request becomes a `Visitor` (IP, user agent, headers, session,
method, path), built by a `VisitorFactory`. The `Firewall` runs it through
the `InspectionPipeline`: the stages you give it, in order. The first
stage that returns a verdict decides; a visitor that passes every stage
is allowed.

The order the PHP package ships (`BuiltinStages.CLASSES`):

| Stage                | What it decides from                                                        |
| -------------------- | --------------------------------------------------------------------------- |
| `IpRule`             | The IP allow and deny lists.                                                |
| `RuleListRule`       | The allows and bans stored in the rule store.                               |
| `TrustedBotRule`     | Trusted crawlers: search engines, verified by DNS.                          |
| `HoneypotRule`       | A request for a [decoy URL](without-a-framework.md#honeypot).               |
| `ProbeRule`          | A path [vulnerability scanners](without-a-framework.md#scanner-probes) try. |
| `UserAgentRule`      | The user agent.                                                             |
| `HeaderRule`         | The request's headers.                                                      |
| `RdnsRule`           | The client's reverse DNS name.                                              |
| `FrequencyFilter`    | How many requests the client sent.                                          |
| `CookieFilter`       | Whether the client ran the JavaScript cookie script.                        |
| `RefererFilter`      | Requests without a `Referer`.                                               |
| `MultiSessionFilter` | Sessions per client.                                                        |
| `SessionLimitFilter` | Visitors online at once.                                                    |

Keep the rules before the filters: an allowed IP or a trusted crawler
skips every stage after its rule. `OrderJudge` checks an order and says
what is wrong with it (a filter above the allow list, the stored rules
switched off while temporary bans are on, ...). A request no stage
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

## Rules

- `IpRule`: IPv4 and IPv6 addresses and CIDR ranges. The allow list
  wins; `denyAll` denies everyone not allowed.
- `RuleListRule`: the allows and bans in the rule store (manual allows and
  bans, temporary bans, the bans stages asked for), and escalation.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook and Twitter, and
  any crawler you add, verified by reverse and forward DNS. A trusted
  crawler is allowed; impostors using their user agent are denied. New
  addresses are verified within a lookup budget per client and in all, so
  a flood of fake crawlers cannot keep the resolver busy.
- `HoneypotRule`: bans a client that requests a decoy URL.
- `ProbeRule`: denies the paths vulnerability scanners try, such as
  `/.env` or `/wp-login.php`, and bans a client that keeps trying.
- `UserAgentRule`: fragments of user agents to deny, and optionally an
  empty user agent.
- `HeaderRule`: header values to deny, and headers every browser sends
  that a request must have.
- `RdnsRule`: denies hostnames under the domains you list, and optionally
  clients without a hostname or whose hostname does not resolve back. It
  looks up DNS on every request (cached per address) with no budget, so
  use it only behind something that bounds that.

## Filters

Filters count what each client does in the `CounterStore`, and challenge
a client over a limit:

- `FrequencyFilter`: requests per second, minute, hour and day; each
  limit you leave out (or set to `null`) is off.
- `CookieFilter`: a cookie set by JavaScript; print `filter.script(nonce)`
  in your pages' `<head>`.
- `RefererFilter`: requests without a `Referer`.
- `MultiSessionFilter`: distinct sessions per client (give the middleware
  a `sessionId`).
- `SessionLimitFilter`: visitors online at once. Instead of a challenge,
  a visitor over the limit is queued (a 503).

A client is an IPv4 address or an IPv6 `/64` (`ipv6Prefix`). Every
process that serves requests must share the counter store; see
[Storage](storage.md).

## Bans

- **Temporary bans.** With `TemporaryBans`, a visitor a stage challenges
  is banned for its `seconds` (an hour) and sees the CAPTCHA on every
  request until they solve it or the ban ends.
- **Escalation** (off by default). `RuleListRule` with an `Escalation`
  bans for good a banned visitor that keeps sending requests in quick
  succession: `attempts` (10) requests, each at most `within` (5) seconds
  after the last; a pause longer than `resetAfter` (1,800) seconds starts
  the count over. People trip it too (someone reloading the challenge
  page, many users behind one shared IP), so turn it on with care.
- **Manual bans** are made with `BanIp`; see
  [Run-time settings and actions](settings-and-actions.md). A CAPTCHA
  cannot lift them.
- **Bans a stage asks for.** The honeypot and the scanner probes ask the
  `Firewall` to ban the client, for a day by default; give it a
  `RequestedBans` to store them. A [stage of your own](extending.md) can
  ask too.

Bans are read by `RuleListRule`: without it, temporary bans are stored
but nothing acts on them. Permanent bans can be pushed to the
[edge firewalls](without-a-framework.md#edge-firewall).

## Events

Give the `Firewall` and the actions an `EventDispatcher` to hear what
they do: `IpBanned`, `BanEscalated` and `VisitorBlocked` from the
firewall, `CaptchaPassed` from `ResolveChallenge`, and the events of the
[actions](settings-and-actions.md). The alerts are listeners of these
events.

## See also

- [Without a framework](without-a-framework.md): every piece wired by hand.
- [Known limitations](known-limitations.md).
