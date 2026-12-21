# Shieldon for JavaScript documentation

The guides for installing, configuring and running Shieldon for
JavaScript / TypeScript (Node.js), the port of the Shieldon 3.x Core web
application firewall. Start with [Installation](installation.md) and
[How it works](how-it-works.md); the rest can be read in any order. The
project's front page is the [README](../../README.md).

The guides below are for people who install and run Shieldon. A guide
longer than 400 lines opens with a list of its sections.

## Getting started

| Document                          | What it covers                                                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Installation](installation.md)   | Requirements, the package, the tables, the middleware, the client's address behind a CDN or a load balancer, the scheduled jobs, updating Shieldon. |
| [How it works](how-it-works.md)   | The terms, the layers, the inspection pipeline, verdicts, rules, filters, bans and events.                                                          |
| [Configuration](configuration.md) | The options of each stage, run-time settings, the actions that ban and allow, and the visitor-facing pages and their translations.                  |
| [The middleware](middleware.md)   | `shieldonHandler`, `shieldonMiddleware` and `Shield`: every option, the challenge form, failures, and the verdict of a request let through.         |
| [Frameworks](frameworks.md)       | Express, Fastify, Koa, Hono, NestJS and Next.js.                                                                                                    |

## Protection

| Document                                                | What it covers                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [Rule components](rule-components.md)                   | The order of the stages and the order check, components built from data without code, trying a request. |
| [Honeypot](honeypot.md)                                 | Decoy URLs hidden in your JavaScript that ban whoever requests one.                                     |
| [Scanner probes](scanner-probes.md)                     | Denying the paths vulnerability scanners try, and banning those who keep trying.                        |
| [Ban requests made for other sites](cross-site-bans.md) | Why a request a browser made for another site is not banned by default, and the switch that bans it.    |
| [The JavaScript cookie](javascript-cookie.md)           | Challenging clients that run no JavaScript, and keeping AJAX and API clients working.                   |
| [CAPTCHA drivers](captcha.md)                           | Image, proof of work, slider puzzle, reCAPTCHA and Turnstile: what each proves and costs.               |

## Operations

| Document                                            | What it covers                                                                                                                   |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [Storage](storage.md)                               | SQLite, MySQL, PostgreSQL and caches: the stores, their tables and their transactions.                                           |
| [Alerts](alerts.md)                                 | Ban alerts on Slack, Discord and Telegram, and the flood protection.                                                             |
| [Edge firewalls](edge-firewalls.md)                 | Pushing permanent bans to Cloudflare, AWS WAF, Google Cloud Armor or Azure WAF, and reading the client's address behind an edge. |
| [Blocking on the server with fail2ban](fail2ban.md) | Dropping banned addresses on a single server reached directly.                                                                   |
| [Running on several servers](several-servers.md)    | What state lives where and what every process and server must share.                                                             |
| [Known limitations](known-limitations.md)           | Trade-offs to know about.                                                                                                        |

## Beyond the built-in stages

| Document                  | What it covers                                            |
| ------------------------- | --------------------------------------------------------- |
| [Extending](extending.md) | Stages, CAPTCHA drivers, settings and stores of your own. |

## For contributors

[PORTING.md](../../PORTING.md) maps every PHP file to its TypeScript
counterpart and lists every intentional difference from the PHP package;
[CHANGELOG.md](../../CHANGELOG.md) lists the changes per release.
