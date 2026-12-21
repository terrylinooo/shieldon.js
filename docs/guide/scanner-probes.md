# Scanner probes

[All documentation](README.md)

Vulnerability scanners try the same paths on every site: `/.env`,
`/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, a web shell's name. The `ProbeRule`
stage denies those requests and bans a client that keeps trying. This
page covers the ban, the catalogue of paths, how to choose groups and
write patterns, why your own routes always win, and how the stage sees
requests that no route answers.

## What it does

`ProbeRule` denies a request for a probe path, with any method, with the
reason `scan_probe`, and bans the client once it has made `banAfter` such
requests within `banWindow` seconds (3 within 10 minutes by default) for
`banSeconds` (a day; `null` for good, which also pushes it to the
[edge firewalls](edge-firewalls.md)). Each probe is denied either way:
the count only spares a person who followed one stale link, where a
scanner tries dozens.

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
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

- The stage asks for the ban; the `Firewall`'s `RequestedBans` stores it,
  and counts the probes in the counter store you give it. Without
  `counters` the first probe bans; without `requestedBans` nothing is
  banned.
- The count is kept in the counter store, so it is shared by your
  processes and servers when the store is.
- It counts an IPv6 client by its network (`ipv6Prefix` of
  `RequestedBans`, /64 by default), as the frequency filter does; each
  address the count catches is banned.
- The ban is [alerted](alerts.md) as `probe_ban`, which is not among the
  alerts' default kinds, as probes are the background noise of any
  public site.

## The catalogue

The paths come in groups, kept in `DefaultCatalogue.GROUPS` and updated
with the package:

| Group          | Examples                                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, at any depth                            |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (not `wp-content/uploads`)     |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` at any depth; `/pma/`, `/adminer/` from the root                                                   |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                        |
| `cms`          | Drupal, Joomla, Magento, TYPO3 and other CMS paths                                                                                |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; `/actuator/` from the root                               |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                              |
| `backups`      | `*.sql` and its archives, `backup.zip`, `site.tar.gz`, `*.php.bak` and other editor copies; `/backup/`, `/backups/` from the root |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                  |
| `devices`      | router, VPN gateway, Exchange, Tomcat, WebLogic and Solr paths                                                                    |
| `php_files`    | any `.php`, `.asp`, `.aspx` or `.jsp` URL; off by default, for an app that serves none                                            |

A pattern that is an ordinary word (`backups`, `adminer`, `actuator`)
matches from the root only, so `/settings/backups` stays yours.

## Choosing groups and patterns

- `DefaultCatalogue.groups()` is every group but those in
  `DefaultCatalogue.OFF` (`php_files`). Pass the names to leave out
  instead, as above. Build on it rather than copying the lists, so an
  update brings the paths scanners took up since.
- A Node.js app serves no `.php` files, so `php_files` is often worth
  switching on: `DefaultCatalogue.groups([])` keeps every group.
- Add groups of your own to the object, before or after the catalogue's:
  they are tried in order, and a match names its group.
- The second argument of `ProbeCatalogue` lists the exceptions: paths
  that are never probes, such as those your site serves without the app,
  or used to serve (a site that moved off WordPress keeps old links to
  `/wp-content/...`).

To see what the catalogue says of a path, ask it:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Writing a pattern

A pattern is written the way the catalogue's are, with no regular
expression:

| Pattern         | Matches                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------- |
| `/wp-login.php` | That path, from the root.                                                                       |
| `/wp-admin/`    | A trailing `/`: the path and everything below it.                                               |
| `/*.sql`        | `*` stands for any characters within one segment.                                               |
| `**/.env`       | A first segment `**` matches at any depth: `/.env`, `/api/.env` and `/laravel/core/.env` alike. |

Letter case is ignored. A pattern needs at least 3 characters besides
`*` and `/`, and at most 8 stars, so none can take every path. A pattern
cannot end a segment with a dot, which no path compared keeps. A pattern
that does not fit throws `InvalidProbePatternError` when the catalogue is
built.

Paths are compared decoded and resolved, a `\` read as `/`, each segment
cut at a NUL byte and without trailing dots and spaces, so `/%2eenv`,
`//.env`, `/x/../.env`, `/.ENV` and `/.env.` are all `/.env`.

## A route of your app always wins

A path your app serves is never a probe, whatever the patterns say: an
app that serves `/info.php` keeps it. Tell the stage which paths are
yours with `routes`, an `AppRoutes`: one method, `answering(visitor)`,
that names what of the app answers the visitor's path, or returns `null`.

- `StaticAppRoutes` takes the list of paths your app serves, written as
  patterns (`'/info.php'`, `'/admin/'`, `'**/status.json'`).
- Over a router of your own, implement `answering()` from the router's
  matching. It must answer at once (the stage decides in memory) and
  never throw: a path it cannot place is not the app's.
- A catch-all route (a single-page app's fallback, `app.get('*')`)
  answers every path, so it must not count: return `null` for it, or a
  catch-all would let every probe through.

## Reaching the probes no route answers

![How a scanner probe reaches the firewall: the middleware runs before your router on every request, so a path no route answers, one a catch-all takes and one a route of yours serves all reach the scanner probes stage; a probe is denied with a 403 logged as scan_probe and the client is banned at the third probe within 10 minutes, while a path your app serves (AppRoutes) goes to your handler.](../images/probes.svg)

Most probes match no route of your app. Shieldon's middleware runs
before your router, on every request, so it sees them anyway: put it
first, before the routes, the static files and the 404 handler. A
request the firewall never sees cannot be denied: a page cached in front
of the app (a CDN, a static file the web server serves) never reaches
Node.js, and neither does a probe the web server answers itself.

## Hits that do not ban

The rest works as for the [honeypot](honeypot.md#hits-that-do-not-ban):

- An internal address is denied but never banned.
- A manual ban stays as it is.
- A client that claims a trusted crawler's user agent without being
  verified is banned for 10 minutes at most, when you pass `crawlers`.
- A browser's request made for another site (an `<img>` on someone's page
  pointing at `/.env`) is denied but not banned unless you pass
  `banCrossSite: true`; see
  [Ban requests made for other sites](cross-site-bans.md) for what the
  switch catches and what it does not.

Keep the stage below the IP rule, the stored rules and the trusted
crawlers; allow your own security scanners before you point them at the
site.

## See also

- [Honeypot](honeypot.md).
- [Ban requests made for other sites](cross-site-bans.md).
- [Rule components](rule-components.md): the order check.
