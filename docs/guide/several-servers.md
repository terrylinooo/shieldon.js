# Running on several servers

[All documentation](README.md)

Shieldon runs the same in one process and in several: a cluster, PM2,
several containers, or several servers behind a load balancer, provided
they share the state below. This page lists what state lives where, what
must be shared, what breaks when it is not, and how to run the scheduled
jobs and trust the proxies across servers.

One process needs nothing of this: the in-memory and SQLite stores work
there.

## In short

Every process that serves requests must share one rule store and one
counter store, and the self-hosted CAPTCHA drivers need the same secret
in each. Otherwise each process counts on its own, and a client spreading
its requests over them slips under the limits. Run the clean-up, the
alert summaries and the edge sync from one scheduled job, not on the
request path.

## What state lives where

| State                                                                                                                                                                                                                                         | Where                                                                        | Shared by                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Rules (bans, allows, temporary bans and their escalation attempts)                                                                                                                                                                            | the `RuleRepository`: `SqlRuleRepository`, table `shieldon_rules`            | the database                                                                |
| Logs                                                                                                                                                                                                                                          | the `LogRepository`: `SqlLogRepository`, table `shieldon_logs`               | the database                                                                |
| Run-time settings, the pipeline order and switches                                                                                                                                                                                            | the `SettingsRepository`: `SqlSettingsRepository`, table `shieldon_settings` | the database; your own cache of them must be refreshed on `SettingsUpdated` |
| Edge sync state (last run, entries held)                                                                                                                                                                                                      | the `EdgeStateRepository`: `SqlEdgeStateRepository`                          | the database                                                                |
| Filter counters (frequency, cookie, referer, multi-session), the probes counted before a ban, session-limit pools, used CAPTCHA tokens, the slider's miss limit, the challenge form's limit, trusted crawlers' lookup budgets, alert throttle | the `CounterStore`: `SqlCounterStore`, or `CacheCounterStore` over a `Cache` | the database, or a cache every process reaches                              |
| DNS answers for the trusted crawler and rDNS rules                                                                                                                                                                                            | the `Cache` of `CachedResolver`                                              | nothing needed: a per-process cache only looks up again                     |
| CAPTCHA tokens                                                                                                                                                                                                                                | the visitor's form, signed with the driver's secret                          | the same secret in every process                                            |
| Slider backgrounds' scaled copies                                                                                                                                                                                                             | the process, and `cacheDirectory` on each server's own disk                  | nothing needed: each process decodes a picture once                         |
| Honeypot trap file                                                                                                                                                                                                                            | the `TrapFile`'s path                                                        | the deploy: every server gets the same file                                 |

The image, proof-of-work and slider CAPTCHAs keep nothing in a session:
their tokens are signed for the visitor's IP and marked as used in the
counter store, so a token issued by one process is accepted by another
only when both have the same secret and the same counter store. The
slider's miss limit lives in the counter store too. reCAPTCHA and
Turnstile are verified with the provider.

## What must be shared

- **One rule store** for every process: the SQL stores on one database.
  Create the tables once per deploy (`SqlSchema.create()` is idempotent).
- **One counter store** for every process: `SqlCounterStore` on the same
  database (atomic), or `CacheCounterStore` over a cache every process
  reaches: `FileCache` in a directory shared by the processes of one
  host, or an adapter of yours over Redis or Memcached across hosts.
- **The middleware's `counters`.** The challenge form's rate limit is
  counted in the middleware's own store, an in-process one unless you
  pass the shared store as `counters`.
- **The same CAPTCHA secret** in every process (and the same counter
  store, above).
- **The session id.** The session filters (`MultiSessionFilter`,
  `SessionLimitFilter`) count by the session id the middleware's
  `sessionId` gives, never by what the session holds. Every process must
  read the same id from the visitor's cookie; they need the shared
  counter store, not a shared session store or sticky sessions.

## What breaks when it is not

- **Counters in each process's memory** (`InMemoryCounterStore`,
  `MapCache`). Each process counts on its own. An attacker who spreads
  requests over N processes sends N times the limit before a filter
  trips; a CAPTCHA token already used in one process is accepted again
  in another, and each process spends its own trusted crawler lookup
  budget.
- **Rules in each process's memory** (`InMemoryRuleRepository`). A ban
  made in one process is unknown to the others.
- **`node:sqlite` shared by several processes.** Its calls are
  synchronous, so while a statement waits for another process's lock the
  whole event loop waits with it; see [Storage](storage.md). Use a short
  `timeout` and WAL, or MySQL or PostgreSQL.
- **A different CAPTCHA secret in each process.** A token signed in one
  process is refused in another.

## Scheduling

Run the jobs that act on the shared stores or on a provider once per
cluster: from cron on one server, or under a lock of your own.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- The edge sync (`EdgeSync.run()`, [Edge firewalls](edge-firewalls.md))
  every five minutes, one run at a time per list.
- Refreshed edge ranges (`EdgeRanges.write()`) are files on the local
  disk: refresh them on every server, or keep the directory on storage
  they share.

## Trusted proxies behind a load balancer and an edge

The client's address must survive every hop:

- **A load balancer only.** List its addresses or subnet:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **An edge (Cloudflare, CloudFront, Google, Azure Front Door) in front
  of a load balancer.** Build the visitors for the edge and list the load
  balancer's subnet as `proxies`:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Shieldon then trusts the edge's ranges and your load balancer, and
  walks `X-Forwarded-For` from the right past both. See
  [Edge firewalls](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Make the servers reachable only through the load balancer, or a client
  can connect directly and name any address it likes in the headers.
- List the servers', the load balancer's and the NAT gateway's addresses
  in the edge sync's `neverBlock` and the IP allow list, so they are
  never pushed to the edge or banned.

## See also

- [Storage](storage.md).
- [Installation](installation.md).
