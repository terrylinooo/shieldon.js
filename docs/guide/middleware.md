# The middleware

[All documentation](README.md)

Shieldon needs nothing but Node.js. You build the stages, the stores and
the `Firewall` yourself ([Installation](installation.md)), and put them in
front of your server with the middleware. This page covers the three
forms of the middleware, every option, what it does with a blocked
request and with the challenge form, what happens when a store fails, and
how to answer the verdict yourself. For Express, Fastify, Koa and the
others, see [Frameworks](frameworks.md).

## Three forms

- `shieldonHandler(options, listener)` wraps a `node:http` request
  listener.
- `shieldonMiddleware(options)` is the same as connect / Express
  middleware (`(req, res, next)`).
- `new Shield(options).handle(req, res)` is what both call, for any
  framework that gives you Node's `req` and `res`. It resolves to `true`
  when it answered the request, and `false` when the request goes on to
  your application.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## Options

| Option           | Default                         | What it does                                                                                                                                                                                                     |
| ---------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (required)                      | The `Firewall` that inspects every request.                                                                                                                                                                      |
| `visitors`       | `new VisitorFactory()`          | Builds the `Visitor`: the trusted proxies, or `VisitorFactory.forEdge()`.                                                                                                                                        |
| `captcha`        | none                            | The CAPTCHA a challenged visitor solves. Give it with `resolve`, or neither (one alone throws): without them, a challenged visitor gets the rejection page until the ban ends.                                   |
| `resolve`        | none                            | A `ResolveChallenge`: checks the answer, lifts the temporary ban, resets the counts.                                                                                                                             |
| `challengePath`  | `'/shieldon/challenge'`         | Where the challenge form posts to. The middleware answers a POST there itself.                                                                                                                                   |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | How many challenge posts one client (an IPv4 address, or an IPv6 /64; `ipv6Prefix` sets the bits) may make per window, as the PHP package's `throttle:10,1`; over it, 429 with Retry-After. `null` turns it off. |
| `counters`       | an in-process store             | The `CounterStore` the challenge limit is counted in. Pass your shared store (`SqlCounterStore`, ...) when the app runs as several processes.                                                                    |
| `clock`          | `new SystemClock()`             | The clock of the challenge limit.                                                                                                                                                                                |
| `sessionId`      | none                            | `(req) => string \| null`: the visitor's session, for the session filters.                                                                                                                                       |
| `locale`         | `'en'`                          | The language of the pages and the CAPTCHA (a value or `(req, res) => value`), which also sets `dir="rtl"` for Arabic, Hebrew, Persian, ...                                                                       |
| `nonce`          | none                            | The page's Content-Security-Policy nonce (a value or a function), put on the page's `<style>` and the CAPTCHA's scripts.                                                                                         |
| `texts`          | English                         | Translated page texts, keyed as `PAGE_TEXTS` (a value or a function).                                                                                                                                            |
| `captchaTexts`   | English                         | Translated CAPTCHA texts (`image.label`, `pow.working`, ...; see `FormOptions`).                                                                                                                                 |
| `contactUrl`     | none                            | A link for a visitor who thinks the block is a mistake: an http(s) or mailto URL, or a path; anything else throws.                                                                                               |
| `showReason`     | `false`                         | Show the reason code (`minutely_limit`, ...) on the pages and in JSON.                                                                                                                                           |
| `maxBodyBytes`   | `65536`                         | The largest challenge form read; a larger one gets 413.                                                                                                                                                          |
| `skip`           | none                            | `(req) => boolean`: requests the firewall leaves alone, such as a health check.                                                                                                                                  |
| `onError`        | a bare 500                      | `shieldonHandler` only: what to do when the firewall or a store fails. `shieldonMiddleware` calls `next(error)` instead.                                                                                         |

## What the middleware does

- **The firewall fails closed.** When a store fails, the request is not
  let through unchecked: `shieldonHandler` answers 500 (and writes the
  error's name and message, never a secret, to standard error), the
  connect middleware passes the error to `next(error)`, and
  `Shield.handle()` rejects before anything was sent.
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
  as the PHP package's `throttle:10,1`), whatever the CAPTCHA driver.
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
  when two layers use the middleware.
- **CAPTCHA styles.** A driver with styles (the slider puzzle) has them
  put in the page's `<style>` for you.
- **Run it first**, before your routes and static files, and on every
  request: the scanner probes and the honeypot only see what reaches them.

## Reading the verdict

`verdictOf(req)` gives the verdict of a request the firewall let through,
for example to log it or to skip work for trusted crawlers; it is
`undefined` for a request the firewall has not inspected:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Answering the verdict yourself

For pages of your own, skip the middleware: build the `Visitor` with a
`VisitorFactory`, ask the `Firewall`, and answer the verdict:

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

A challenged visitor needs a form: `captcha.form(visitor, options)` gives
its fields, and `resolve.run(visitor, captcha, input)` checks the posted
answer, lifts the temporary ban and starts the counts over. Rate limit
that path yourself; the middleware does all of this for you.

## See also

- [Frameworks](frameworks.md).
- [How it works](how-it-works.md): the stages and verdicts.
- [Configuration](configuration.md#pages-and-translations): the pages'
  translations.
