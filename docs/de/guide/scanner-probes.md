# Scanner-Probes

[Gesamte Dokumentation](README.md)

Schwachstellen-Scanner probieren auf jeder Website dieselben Pfade aus:
`/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, den Namen einer Web-Shell. Die Stufe
`ProbeRule` lehnt diese Anfragen ab und sperrt einen Client, der es immer
wieder versucht. Diese Seite behandelt die Sperre, den Katalog der Pfade, wie
Sie Gruppen auswählen und Muster schreiben, warum Ihre eigenen Routen immer
Vorrang haben und wie die Stufe Anfragen sieht, die keine Route beantwortet.

## Was sie tut {#what-it-does}

`ProbeRule` lehnt eine Anfrage an einen Probe-Pfad mit beliebiger Methode und
dem Grund `scan_probe` ab und sperrt den Client, sobald er `banAfter` solcher
Anfragen innerhalb von `banWindow` Sekunden gestellt hat (standardmäßig 3
innerhalb von 10 Minuten), für `banSeconds` (einen Tag; `null` dauerhaft, was
die Sperre auch an die [Edge-Firewalls](edge-firewalls.md) weitergibt). Jede
Probe wird in jedem Fall abgelehnt: Die Zählung verschont nur einen Menschen,
der einem veralteten Link gefolgt ist, während ein Scanner Dutzende
ausprobiert.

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

- Die Stufe fordert die Sperre an; das `RequestedBans` der `Firewall`
  speichert sie und zählt die Probes in dem übergebenen Zähler-Store. Ohne
  `counters` sperrt bereits die erste Probe; ohne `requestedBans` wird
  niemand gesperrt.
- Die Zählung liegt im Zähler-Store und wird daher von Ihren Prozessen und
  Servern geteilt, wenn der Store geteilt wird.
- Ein IPv6-Client wird wie beim Frequenzfilter nach seinem Netz gezählt
  (`ipv6Prefix` von `RequestedBans`, standardmäßig /64); jede von der Zählung
  erfasste Adresse wird gesperrt.
- Die Sperre wird als `probe_ban` [gemeldet](alerts.md). Diese Art gehört
  nicht zu den standardmäßig gemeldeten Arten, da Probes das
  Hintergrundrauschen jeder öffentlichen Website sind.

## Der Katalog {#the-catalogue}

Die Pfade sind in Gruppen geordnet, die in `DefaultCatalogue.GROUPS` liegen
und mit dem Paket aktualisiert werden:

| Gruppe         | Beispiele                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, in beliebiger Tiefe                                  |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (nicht `wp-content/uploads`)                |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` in beliebiger Tiefe; `/pma/`, `/adminer/` ab dem Wurzelverzeichnis                                              |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                                     |
| `cms`          | Pfade von Drupal, Joomla, Magento, TYPO3 und anderen CMS                                                                                       |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; `/actuator/` ab dem Wurzelverzeichnis                                 |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                                           |
| `backups`      | `*.sql` und seine Archive, `backup.zip`, `site.tar.gz`, `*.php.bak` und andere Editor-Kopien; `/backup/`, `/backups/` ab dem Wurzelverzeichnis |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                               |
| `devices`      | Pfade von Routern, VPN-Gateways, Exchange, Tomcat, WebLogic und Solr                                                                           |
| `php_files`    | jede URL auf `.php`, `.asp`, `.aspx` oder `.jsp`; standardmäßig aus, für eine Anwendung, die keine solchen ausliefert                          |

Ein Muster, das ein gewöhnliches Wort ist (`backups`, `adminer`, `actuator`),
trifft nur ab dem Wurzelverzeichnis zu, sodass `/settings/backups` Ihnen
gehört.

## Gruppen und Muster auswählen {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` umfasst alle Gruppen außer denen in
  `DefaultCatalogue.OFF` (`php_files`). Übergeben Sie stattdessen die Namen
  der auszulassenden Gruppen, wie oben. Bauen Sie darauf auf, statt die
  Listen zu kopieren, damit ein Update die Pfade mitbringt, die Scanner
  seither aufgenommen haben.
- Eine Node.js-Anwendung liefert keine `.php`-Dateien aus, daher lohnt es
  sich oft, `php_files` einzuschalten: `DefaultCatalogue.groups([])` behält
  alle Gruppen.
- Fügen Sie dem Objekt eigene Gruppen hinzu, vor oder nach denen des
  Katalogs: Sie werden der Reihe nach geprüft, und ein Treffer nennt seine
  Gruppe.
- Das zweite Argument von `ProbeCatalogue` listet die Ausnahmen auf: Pfade,
  die nie Probes sind, etwa solche, die Ihre Website ohne die Anwendung
  ausliefert oder früher ausgeliefert hat (eine von WordPress umgezogene
  Website behält alte Links auf `/wp-content/...`).

Um zu sehen, was der Katalog zu einem Pfad sagt, fragen Sie ihn:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Muster schreiben {#writing-a-pattern}

Ein Muster wird so geschrieben wie die des Katalogs, ohne regulären Ausdruck:

| Muster          | Trifft zu auf                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | Genau diesen Pfad, ab dem Wurzelverzeichnis.                                                                        |
| `/wp-admin/`    | Ein abschließender `/`: den Pfad und alles darunter.                                                                |
| `/*.sql`        | `*` steht für beliebige Zeichen innerhalb eines Segments.                                                           |
| `**/.env`       | Ein erstes Segment `**` trifft in beliebiger Tiefe zu: `/.env`, `/api/.env` und `/laravel/core/.env` gleichermaßen. |

Groß- und Kleinschreibung wird ignoriert. Ein Muster braucht neben `*` und
`/` mindestens 3 Zeichen und höchstens 8 Sterne, damit keines alle Pfade
erfassen kann. Ein Muster darf ein Segment nicht mit einem Punkt beenden, da
kein verglichener Pfad einen solchen behält. Ein unpassendes Muster wirft beim
Aufbau des Katalogs `InvalidProbePatternError`.

Pfade werden dekodiert und aufgelöst verglichen, ein `\` wird als `/`
gelesen, jedes Segment wird an einem NUL-Byte abgeschnitten und ohne
abschließende Punkte und Leerzeichen betrachtet, sodass `/%2eenv`, `//.env`,
`/x/../.env`, `/.ENV` und `/.env.` alle `/.env` sind.

## Eine Route Ihrer App hat immer Vorrang {#a-route-of-your-app-always-wins}

Ein Pfad, den Ihre Anwendung ausliefert, ist nie eine Probe, was auch immer
die Muster sagen: Eine Anwendung, die `/info.php` ausliefert, behält ihn.
Teilen Sie der Stufe über `routes` mit, welche Pfade Ihnen gehören, mit einem
`AppRoutes`: eine Methode, `answering(visitor)`, die benennt, welcher Teil
der Anwendung den Pfad des Besuchers beantwortet, oder `null` zurückgibt.

- `StaticAppRoutes` nimmt die Liste der Pfade entgegen, die Ihre Anwendung
  ausliefert, geschrieben als Muster (`'/info.php'`, `'/admin/'`,
  `'**/status.json'`).
- Bei einem eigenen Router implementieren Sie `answering()` anhand des
  Routings dieses Routers. Die Methode muss sofort antworten (die Stufe
  entscheidet im Arbeitsspeicher) und darf nie werfen: Ein Pfad, den sie
  nicht zuordnen kann, gehört nicht zur Anwendung.
- Eine Catch-all-Route (der Fallback einer Single-Page-App, `app.get('*')`)
  beantwortet jeden Pfad und darf daher nicht zählen: Geben Sie für sie
  `null` zurück, sonst ließe eine Catch-all-Route jede Probe durch.

## Wie Probes erreicht werden, wenn keine Route antwortet {#reaching-the-probes-no-route-answers}

![Wie eine Scanner-Probe die Firewall erreicht: Die Middleware läuft bei jeder Anfrage vor Ihrem Router, daher erreichen ein Pfad, den keine Route beantwortet, einer, den eine Catch-all-Route übernimmt, und einer, den eine Ihrer Routen ausliefert, allesamt die Stufe der Scanner-Probes; eine Probe wird mit einem 403 abgelehnt und als scan_probe protokolliert, und der Client wird bei der dritten Probe innerhalb von 10 Minuten gesperrt, während ein Pfad, den Ihre Anwendung ausliefert (AppRoutes), an Ihren Handler geht.](../../images/probes.svg)

Die meisten Probes passen auf keine Route Ihrer Anwendung. Die Middleware von
Shieldon läuft bei jeder Anfrage vor Ihrem Router und sieht sie daher
trotzdem: Setzen Sie sie an die erste Stelle, vor die Routen, die statischen
Dateien und den 404-Handler. Eine Anfrage, die die Firewall nie sieht, kann
nicht abgelehnt werden: Eine vor der Anwendung gecachte Seite (ein CDN, eine
statische Datei, die der Webserver ausliefert) erreicht Node.js nie, ebenso
wenig eine Probe, die der Webserver selbst beantwortet.

## Treffer, die nicht sperren {#hits-that-do-not-ban}

Im Übrigen gilt dasselbe wie beim [Honeypot](honeypot.md#hits-that-do-not-ban):

- Eine interne Adresse wird abgelehnt, aber nie gesperrt.
- Eine manuelle Sperre bleibt unverändert.
- Ein Client, der sich mit dem User-Agent eines vertrauenswürdigen Crawlers
  ausgibt, ohne verifiziert zu sein, wird höchstens 10 Minuten gesperrt, wenn
  Sie `crawlers` übergeben.
- Eine Browser-Anfrage für eine andere Website (ein `<img>` auf einer fremden
  Seite, das auf `/.env` zeigt) wird abgelehnt, aber nicht gesperrt, sofern
  Sie nicht `banCrossSite: true` übergeben; siehe
  [Anfragen für andere Websites sperren](cross-site-bans.md) dazu, was der
  Schalter erfasst und was nicht.

Belassen Sie die Stufe unterhalb der IP-Regel, der gespeicherten Regeln und
der vertrauenswürdigen Crawler; lassen Sie Ihre eigenen Sicherheitsscanner zu,
bevor Sie sie auf die Website ansetzen.

## Siehe auch {#see-also}

- [Honeypot](honeypot.md).
- [Anfragen für andere Websites sperren](cross-site-bans.md).
- [Regelkomponenten](rule-components.md): die Reihenfolgeprüfung.
