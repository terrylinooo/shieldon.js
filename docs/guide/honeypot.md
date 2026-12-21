# Honeypot

[All documentation](README.md)

Scanners pull API endpoints out of a site's scripts and try them. The
honeypot gives them some to find: decoy URLs that look like payment,
order and account endpoints, hidden in your built JavaScript, that no
person ever requests. This page covers what happens when one is
requested, the requests that are denied without a ban, how to set the
traps up, and how to keep them working.

![The honeypot: TrapGenerator writes decoy paths to shieldon-honeypot.json; your build puts decoy code naming them in the built JavaScript; a scanner that requests a decoy is denied and banned, while a cross-site browser request is denied but not banned by default.](../images/honeypot.svg)

## What a trap does

A request to a trap, with any method, is denied and the address banned
for `banSeconds` (86,400, a day; `null` for good, which also pushes it to
the [edge firewalls](edge-firewalls.md); a ban that expires stays in the
app). The verdict's reason is `honeypot`, and the ban is
[alerted](alerts.md) as `honeypot_ban`.

The stage only asks for the ban: give the `Firewall` a `RequestedBans`
to store it. Without one, each trap request is denied and nothing more.

## Hits that do not ban

Some hits are denied without a ban, so nobody can turn the honeypot on
your own visitors:

- A browser's request that is not the site's own script fetching: only
  `Sec-Fetch-Site` `same-origin` (or `none`), `Sec-Fetch-Dest` `empty`,
  `Sec-Fetch-Mode` `cors` (or `same-origin`) and no `Sec-Purpose` are
  banned. An `<img>` on another site pointing at a trap, a link to one,
  and an `<a ping>` or `<link rel=prefetch>` in HTML your users post ban
  nobody. A request without any of these headers (scanners, scripts,
  command-line clients) is banned, unless it sends `Sec-Purpose` (a
  prefetch or prerender).

  The headers are the client's word: a scanner that sends
  `Sec-Fetch-Site: cross-site` with every request escapes the ban. Each
  of its requests to a trap is still denied, but its address is not
  banned for the rest of the site. To ban it anyway, pass
  `banCrossSite: true`: a request that says `Sec-Fetch-Site: cross-site`
  or `same-site` then bans whatever its other headers say. The price is
  the attack the default prevents: any page your visitors open can then
  put a trap in an `<img>` and get them banned. A trap is hidden in your
  scripts, so a page must read your bundle to find one; see
  [Ban requests made for other sites](cross-site-bans.md).

- An internal address (loopback, private, CGNAT). Behind a proxy that the
  `VisitorFactory` does not trust, every client looks like the proxy;
  banning it would ban everyone. Trust your proxies first (see
  [Installation](installation.md#behind-a-cdn-or-a-load-balancer)).

## Setting it up

1. Make the trap file once, and keep it with the app (commit it, or
   write it on the server and keep it across deploys):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   This writes paths such as `/api/v2/orders/8507519/refund` or
   `/api/internal/invoices/9447806/pdf`, in the same format as the PHP
   package's `shieldon-honeypot.json`. Pass `allowed: (path) => boolean`
   to `generate()` to refuse paths a route of your app answers.

2. Put `HoneypotRule` in the pipeline, below the IP rule and the stored
   rules, and give the `Firewall` a `RequestedBans`:

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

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

3. Put the traps in your built scripts, where scanners look for
   endpoints. `(await traps.load())?.traps` lists them (`null` when the
   file is missing or unusable); each `Trap` has a `path`, and a `name`
   that reads like an endpoint's (`ordersRefund`). Write them
   into a module your front end imports for its side effects, so the
   bundler keeps it:

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   The code is never called: it runs nothing and requests nothing.

4. Deploy, and send every request through the firewall, with any method:
   a trap matches no route of yours, so the middleware must run before
   your router's 404.

## Managing the traps

`await traps.problem()` says why a trap file cannot be used, or `null`;
`await traps.exists()` whether it is there. To rotate the traps, write a
new file, rebuild the front end and deploy both together. The stage reads
a new or edited trap file on the next request (one `stat()` per request,
and a parse when the file changed). Without a trap file the stage lets
everyone through.

The file is plain JSON, so you can also edit the paths by hand; a path
must be two to twelve segments of letters, digits, `.`, `_`, `~` and `-`.
Requests are matched in lower case, so `/API/V2/...` is the trap
`/api/v2/...`.

## Where it sits in the order

Keep `HoneypotRule` below the IP rule, the stored rules and the trusted
crawlers (the [order check](rule-components.md#the-order-check) warns
otherwise): an allowed address and a trusted crawler, which renders
scripts and may follow a URL it finds, skip it.

A client that claims a crawler's user agent the trusted crawlers stage
could not verify (its lookup budget spent, or DNS failing) is banned for
10 minutes at most when you pass `crawlers`; without them, or without a
trusted crawlers stage above that denies impostors, nothing checks the
claim, and it is banned like anyone. A visitor already under a temporary
ban gets the challenge page on a trap, as on any page: the ban comes
after the temporary ban. Allow your own monitors and security scanners
before you point them at the site.

## See also

- [Scanner probes](scanner-probes.md): the other stage that bans for a
  URL no visitor asks for.
- [Ban requests made for other sites](cross-site-bans.md).
