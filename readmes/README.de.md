<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <strong>Deutsch</strong> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

Eine Web Application Firewall für JavaScript / TypeScript (Node.js): die
Portierung von [Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core.

Shieldon prüft jede Anfrage, noch bevor sie Ihre Anwendung erreicht. Sie
blockiert unerwünschte Adressen und Crawler, verifiziert Suchmaschinen per
DNS, zählt, wie schnell und wie ungewöhnlich sich jeder Client bewegt, und
zeigt Clients, die wie Skripte aussehen, ein CAPTCHA an. Wer das Rätsel
löst, kann normal weitersurfen; ein Skript, das weiter angreift, kann
dauerhaft gesperrt werden, und dauerhafte Sperren lassen sich an Ihre
Edge-Firewall übertragen.

Shieldon läuft in reinem Node.js: als Request-Listener für `node:http` und
als connect- / Express-Middleware, mit Rezepten für Fastify, Koa, Hono,
NestJS und Next.js. Es hat keine Laufzeitabhängigkeiten (nur `node:`-Builtins),
ist in striktem TypeScript geschrieben, liefert seine Typdeklarationen mit
und übernimmt Erkennung, Standardwerte, Datenformate und Datenbankschema
des PHP-Pakets, sodass sich eine PHP- und eine Node.js-Anwendung eine
Datenbank teilen können.

## So funktioniert der Schutz

![Die Schutzebenen von Shieldon: Anfragen passieren zunächst die Edge-Sperrliste (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), die gesperrte Clients verwirft, danach eine optionale Server-Ebene mit fail2ban und schließlich die Firewall-Middleware und Inspektions-Pipeline Ihrer JavaScript-/TypeScript-Anwendung (Node.js) mit den Ergebnissen allow, deny 403, challenge CAPTCHA oder queue 503; ablaufende Sperren bleiben in der Anwendung, während dauerhafte Sperren (durch Eskalation, standardmäßig deaktiviert) und manuelle Sperren an den Edge übertragen und für fail2ban in ein Protokoll geschrieben werden.](../docs/images/layers.svg)

Jede Anfrage durchläuft eine Pipeline aus Stufen in Ihrer Anwendung. Regeln
entscheiden anhand der Merkmale der Anfrage, Filter anhand des Verhaltens
des Clients. Ein verdächtiger Client erhält ein CAPTCHA und eine temporäre
Sperre; wer weitermacht, kann dauerhaft gesperrt werden, und dauerhafte
Sperren lassen sich an Ihre Edge-Firewall übertragen, sodass der Client
verworfen wird, noch bevor er den Server erreicht. Auf einem einzelnen
Server ohne vorgeschalteten Edge kann stattdessen
[fail2ban](https://terrylinooo.github.io/shieldon.js/de/guide/fail2ban.html)
den Client direkt an der servereigenen Firewall verwerfen. Siehe
[Funktionsweise](https://terrylinooo.github.io/shieldon.js/de/guide/how-it-works.html).

## Funktionen

- **[Regeln](https://terrylinooo.github.io/shieldon.js/de/guide/how-it-works.html#rules)**:
  IP-Zulassungs- und Ablehnungslisten, gespeicherte Sperren, User-Agents, Header
  und Reverse-DNS.
- **[Vertrauenswürdige Crawler](https://terrylinooo.github.io/shieldon.js/de/guide/how-it-works.html#rules)**:
  Google, Bing und weitere per DNS verifiziert; Nachahmer werden abgelehnt.
- **[Verhaltensfilter](https://terrylinooo.github.io/shieldon.js/de/guide/how-it-works.html#filters)**:
  Anfrageraten, ein JavaScript-Cookie, der Referer, Sessions pro Client
  und gleichzeitige Besucher online.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/de/guide/captcha.html)**:
  Bild-, Proof-of-Work- oder Slider-Puzzle ohne Drittanbieter – oder
  reCAPTCHA und Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/de/guide/honeypot.html)**:
  In Ihrem JavaScript versteckte Köder-URLs sperren Scanner, die diese
  aufrufen.
- **[Scanner-Probes](https://terrylinooo.github.io/shieldon.js/de/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` und weitere typische Scanner-Pfade werden
  abgelehnt; ein Scanner, der es weiter versucht, wird gesperrt.
- **[Regelkomponenten](https://terrylinooo.github.io/shieldon.js/de/guide/rule-components.html)**:
  eine Reihenfolgeprüfung für Ihre Pipeline und aus Daten erstellte Stufen
  ohne Code.
- **[Edge-Firewalls](https://terrylinooo.github.io/shieldon.js/de/guide/edge-firewalls.html)**:
  Dauerhafte Sperren an Cloudflare, AWS WAF, Google Cloud Armor oder
  Azure WAF übertragen.
- **[Benachrichtigungen](https://terrylinooo.github.io/shieldon.js/de/guide/alerts.html)**:
  Slack, Discord und Telegram mit Flood-Schutz.
- **[Laufzeiteinstellungen und Aktionen](https://terrylinooo.github.io/shieldon.js/de/guide/configuration.html#run-time-settings)**:
  Adressen sperren, zulassen und entsperren sowie die Limits ändern – ohne
  Deployment.
- **[Speicher](https://terrylinooo.github.io/shieldon.js/de/guide/storage.html)**:
  SQLite integriert, MySQL und PostgreSQL über ein paar Zeilen auf Ihrem
  Treiber oder ein beliebiger Cache für die Zähler.
- **[Mehrere Server](https://terrylinooo.github.io/shieldon.js/de/guide/several-servers.html)**:
  Gemeinsame Stores, eine geplante Synchronisation, kein Zustand pro
  Prozess.

## Anforderungen

- Node.js 22.13 oder neuer (nur ESM).
- Keine Laufzeitabhängigkeiten.
- Ein Store für die Regeln: SQLite über `node:sqlite` oder MySQL, MariaDB
  bzw. PostgreSQL über Ihren Treiber; dazu ein Zähler-Store, den sich alle
  Prozesse teilen.

Weitere Details finden Sie unter
[Installation](https://terrylinooo.github.io/shieldon.js/de/guide/installation.html#requirements).

## Schnellstart

Installieren Sie das Paket:

```sh
npm install shieldon
```

Setzen Sie die Firewall vor einen `node:http`-Server. Die Stores sind hier
SQLite über `node:sqlite`; siehe
[Speicher](https://terrylinooo.github.io/shieldon.js/de/guide/storage.html)
für MySQL, PostgreSQL und Caches.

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
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Eine Anfrage, die die Firewall durchlässt, erreicht Ihren Listener. Eine
blockierte Anfrage erhält eine 403-Seite (mit dem CAPTCHA, wenn sie
herausgefordert wird) oder eine 503-Warteschlangenseite – bzw. JSON, wenn
der Client JSON anfordert. Ein Besucher, der das CAPTCHA löst, gelangt
zurück zu der Seite, die er aufrufen wollte.

Mit Express oder connect verwenden Sie stattdessen die Middleware, vor
Ihren Routen:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Hinter einem CDN oder Load Balancer müssen Sie dies der Firewall zuerst
mitteilen (`visitors: new VisitorFactory({ trustedProxies: [...] })` oder
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; mit `Shieldon.create()`
der Schlüssel `trustedProxies` aus „Speicher wählen“), da sonst jeder Besucher
wie die Adresse des Proxys aussieht und der Proxy selbst gesperrt wird;
siehe
[Installation](https://terrylinooo.github.io/shieldon.js/de/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Planen Sie die Bereinigung (`PruneExpired`, `counters.prune()`) auf einem
einzigen Server ein.

[Installation](https://terrylinooo.github.io/shieldon.js/de/guide/installation.html)
beschreibt jeden Schritt ausführlich, und
[Frameworks](https://terrylinooo.github.io/shieldon.js/de/guide/frameworks.html)
zeigt Express, Fastify, Koa, Hono, NestJS und Next.js.

## Speicher wählen

Wo alles gespeichert wird, legt die Konfiguration fest, wie in `config/shieldon.php` des PHP-Pakets: eine `database` für alle Tabellen (Regeln, Logs, Einstellungen, Edge-Zustand sowie die Konten, die Zwei-Faktor-Richtlinie und die Sessions des Panels), `counters` für die Zählungen der Filter und die Ratenlimits und `panel.sessions` für die Anmeldungen im Panel. `Shieldon.create()` baut daraus jeden Store und gibt ihn zusammen mit den Firewall- und Middleware-Bausteinen zurück, die ihn brauchen; nichts ist global, die Anwendung bindet ein, was sie erhält. Für alles, was die Konfiguration nicht abdeckt, bleibt es dabei, jeden Store wie in den Beispielen oben mit seinem Konstruktor zu bauen.

Eine SQLite-Datei, die das Paket mit `node:sqlite` öffnet:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

Die Firewall führt `shieldon.pipeline` aus, eine `ArrangedPipeline`: die konfigurierten `stages`, die eigenen Stufen von Shieldon, die darin fehlen (ausgeschaltet), und die im Panel erstellten Komponenten, in der Reihenfolge und mit den Schaltern, die die Seite „Regelkomponenten“ des Panels speichert. Jede Anfrage liest die gespeicherten Einstellungen (und, solange eine Komponente eingeschaltet ist, die Komponententabelle), und die Stufen werden nur dann neu gebaut, wenn sie selbst oder die eingeschalteten Komponenten sich geändert haben. Eine Änderung im Panel, ob von diesem Prozess oder einem anderen auf derselben Datenbank, gilt daher ab der nächsten Anfrage, ohne Neustart. Auch die Komponenten liegen in der Datenbank (die Tabelle `components`, die `migrate()` anlegt, `SqlComponentRepository`); mit `driver: 'memory'` gehört alles, die Komponenten eingeschlossen, nur diesem Prozess. Eine ausgeschaltete Stufe wird nie gebaut. Auch die Dauer einer temporären Sperre ist das gespeicherte `bans.temporary_seconds` (die Seite „Einstellungen“; `firewall({ banSeconds })` überschreibt es). Ohne `stages` führt die Konfiguration die Standardliste des PHP-Pakets aus (`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`, `frequency`).

Eine eigene Stufe der Anwendung kommt unter ihrer ID in `stages`: als Instanz oder als Factory, die nur aufgerufen wird, solange die Stufe eingeschaltet ist. Eine Stufenklasse mit einer statischen Methode `describe()` teilt dem Panel ihren Namen, ihre Urteile und ihre Kosten mit, ohne gebaut zu werden:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

Dieselben Objekte lassen sich weiterhin von Hand bauen: eine `InspectionPipeline` aus selbst erzeugten Stufen in einer eigenen `Firewall`. Das Panel beschreibt diese Pipeline dann nur (`panelOptions({ pipeline })`): Reihenfolge und Schalter der Seite „Regelkomponenten“ erreichen sie nicht, und die Seite „System“ warnt davor. `panelOptions({ pipeline })` übergibt dem Panel die konfigurierten `components`, `traps` und `routes` zum Auflisten und für den Probelauf.

Eine Factory der Anwendung erhält die Einstellungen und das Layout, für die sie baut; der Probelauf des Panels verwendet die Stufen wieder, die die Firewall gebaut hat, statt sie erneut aufzurufen. Eine Factory oder Instanz unter der ID einer eigenen Stufe von Shieldon (`ip`, `header` …) ersetzt, wie diese Stufe gebaut wird, und das Panel führt sie weiterhin als Shieldons Stufe mit dieser ID.

MySQL, MariaDB und PostgreSQL laufen über die eigene Verbindung der Anwendung: den `SqlConnection`-Adapter aus [Speicher](https://terrylinooo.github.io/shieldon.js/de/guide/storage.html#sql-stores) über `mysql2` oder `pg` (`driver: 'pgsql'` für PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Die Zähler und die Sessions des Panels können in einen Cache, den alle Prozesse teilen, etwa Redis, während die Regeln in der Datenbank bleiben (ein Cache kann sie verdrängen). Jeder `Cache` funktioniert: ein paar Zeilen über dem Client, den die Anwendung verwendet.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

Hinter einem Edge-Netzwerk oder Load Balancer sagt `trustedProxies` das einmal für Firewall und Panel (entspricht `shieldon.trusted_proxies` im PHP-Paket): `shieldon.visitors`, die `VisitorFactory`, die sowohl `middleware()` als auch `panelOptions()` liefern, vertraut den veröffentlichten Bereichen des Presets (`VisitorFactory.forEdge()`, aktualisierte aus `rangesDirectory`, wenn es welche enthält) und den `proxies` und liest die Adresse des Clients aus dem Header des Edge. Die Edge-Seiten und die Seite „System“ des Panels zeigen dieses Preset an und widersprechen der Firewall daher nie:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Die Edge-Firewalls, die die Seite „Edge-Firewalls“ des Panels einrichtet (`edge.*` in den statischen Einstellungen oder aus dem Panel gespeichert), überträgt `shieldon.runEdgeSync()`: Führen Sie es aus einem geplanten Job aus. Es baut einen `SyncEdge` (`shieldon.syncEdge()`) über die Treiber, die `edge.drivers` aufführt, bewahrt das Ergebnis jedes Laufs für die Edge-Seiten auf, beachtet den Schalter „Probelauf“ (`edge.dry_run`) und hält die Crawler, die die Stufe für vertrauenswürdige Crawler verifiziert hat, vom Edge fern, solange `edge.skip_trusted_bots` eingeschaltet ist, wie die Seite „Edge-Sperrliste“ zeigt. Für „Kurz nach jeder Sperre oder Entsperrung synchronisieren“ (`edge.sync_on_change`) übergeben Sie die Listener von `shieldon.edgeSyncOnChange()` an den `EventDispatcher`, an den die Firewall und die Aktionen (`BanIp`, `UnbanIp`, …) ihre Ereignisse senden: Solange der Schalter eingeschaltet ist, führt er wenige Sekunden nach einer Reihe von Änderungen eine Synchronisation in diesem Prozess aus.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` hält alles in diesem Prozess, geht bei einem Neustart verloren und wird nicht zwischen Prozessen geteilt: nur für Tests und Demos.

Ein Server oder mehrere:

- `sqlite` ist ein Host: eine Datei auf dessen lokaler Festplatte, nur für die Prozesse dieses Hosts (nicht auf einer Netzwerkfreigabe).
- `mysql` und `pgsql` teilen sich alle Server, die sich verbinden: Regeln, Sperren, Logs, Konten und standardmäßig auch Zähler und Sessions. Ihre Zähler (`SqlCounterStore`) zählen atomar, sodass konkurrierende Anfragen auf mehreren Servern nie eine Zählung verlieren.
- `cache`-Zähler und -Sessions teilen sich alle Prozesse an diesem Cache, aber `CacheCounterStore` ist nicht atomar: Zwei Anfragen im selben Augenblick werden womöglich nur einmal gezählt. Auf einer gemeinsamen MySQL- oder PostgreSQL-Datenbank sind die `database`-Zähler bereits geteilt und exakt; ein Cache dient dazu, die Datenbank zu entlasten.
- `memory`-Zähler oder -Sessions gelten pro Prozess, auch wenn die Datenbank geteilt ist: Jeder Prozess zählt für sich, und eine Anmeldung gilt nur auf dem Prozess, auf dem sie erfolgt ist.

Die Cache-Schlüssel beginnen mit `shieldon.`: Zwei Anwendungen auf einem Redis brauchen je eine eigene Datenbank (`SELECT`) oder eigene, von Hand gebaute `CacheCounterStore` und `CacheSessionStore` mit einem `prefix`. `migrate()` legt alle Tabellen an, auch die Tabellen `counters` und `panel_sessions`, wenn diese Stores in einem Cache liegen (sie bleiben leer). Die `requestedBans` des Honeypots baut `firewall()` nicht: Übergeben Sie sie in dessen Optionen, gebaut über `shieldon.stores.rules`.

| Schlüssel                                                                                      | Werte                                                      | Standard                                                                      |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                       | der Treiber der Verbindung oder `sqlite` mit einem `path`; sonst erforderlich |
| `database.path`                                                                                | die SQLite-Datei                                           | erforderlich für `sqlite` (oder eine `connection`)                            |
| `database.connection`                                                                          | die `SqlConnection` der Anwendung                          | erforderlich für `mysql` und `pgsql`                                          |
| `database.prefix`                                                                              | das Tabellenpräfix                                         | `shieldon_`                                                                   |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                              | `database` (`memory` bei einer Memory-Datenbank)                              |
| `counters.cache`                                                                               | der `Cache` der Anwendung                                  | erforderlich für `cache`                                                      |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | die Optionen des Panels                                    | wie `PanelOptions`; ohne `secretKey` kein Panel                               |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                              | wie `counters.driver`                                                         |
| `panel.sessions.cache`                                                                         | der `Cache` der Anwendung                                  | erforderlich für `cache`                                                      |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (oder `gcp`), `azure`        | keins: die Adresse der Verbindung ist die des Clients                         |
| `trustedProxies.proxies`                                                                       | Adressen und CIDR-Bereiche                                 | keine                                                                         |
| `trustedProxies.rangesDirectory`                                                               | wo `EdgeRanges.write()` die aktualisierten Bereiche ablegt | die Bereiche, die Shieldon mitliefert                                         |

Die Treiber, die kein Objekt der Anwendung brauchen, können auch aus der Umgebung kommen: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`, `SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`, `SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`, `SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES` und `SHIELDON_TRUSTED_PROXY_PRESET`. Ein Schlüssel, den die Konfiguration setzt, hat Vorrang vor seiner Variablen, und die Variable vor dem Standardwert: Der Code sagt, was er muss, das Deployment ergänzt den Rest. Der Ort der Datenbank zählt als ein Schlüssel: Nennt die Konfiguration einen Treiber, einen Pfad oder eine Verbindung, wird `SHIELDON_DB_DRIVER` nicht gelesen, und `SHIELDON_DB_PATH` liefert nur die Datei für einen `sqlite`-Treiber, den die Konfiguration ohne Pfad nennt. Eine leere Variable oder ein leerer `panel.secretKey` gilt als nicht gesetzt. Eine abgelehnte Konfiguration nennt ihren Schlüssel und, wenn eine Variable schuld ist, auch diese (`database.connection is required for driver mysql: ...`); sie zeigt nie einen Wert, der ein Geheimnis enthalten könnte. `console.log(shieldon)` zeigt keinen geheimen Schlüssel: Die geprüfte Konfiguration ist privat, und `shieldon.drivers` gibt an, welche Treiber gewählt wurden.

Die Kommandozeile liest dieselbe Konfiguration: eine JSON-Datei mit denselben Schlüsseln (`--config shieldon.json`) oder nur die Variablen. Sie liest nur die Datenbank und `panel.sessions` (mit den Variablen `SHIELDON_DB_*` und `SHIELDON_PANEL_SESSIONS_DRIVER`): Der geheime Schlüssel des Panels und die Zähler gehören dem Server, sodass eine gemeinsame `shieldon.json` auch in einer Shell ohne sie funktioniert. Sessions in einem Cache, den der Befehl nicht erhält, bleiben außen vor; ein neues Passwort beendet sie dennoch, da jede Session einen Fingerabdruck des Passworts speichert, mit dem sie angemeldet wurde.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Eine JSON-Datei kann keine Verbindung enthalten, daher führt die Anwendung den Befehl für MySQL und PostgreSQL aus einem eigenen Skript aus, das ihm die Verbindung übergibt:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Admin-Panel (Vorschau)

Das Paket enthält das Admin-Panel von Shieldon 3.x: dasselbe React-Frontend wie das PHP-Paket, gebaut und im Paket mitgeliefert (dafür muss kein Node-Tooling laufen), ausgeliefert von diesem Paket unter einem Pfad Ihrer Website, standardmäßig `/shieldon`. Diese Vorschau liefert die Anmeldeseite, die Seiten des Panels und seine gebauten Dateien, die Anmeldung (ein Passwort, dann ein Code aus einer Authenticator-App oder ein Wiederherstellungscode), die Seite „Konto“ (Passwort, Zwei-Faktor-Authentifizierung, Wiederherstellungscodes) und die schreibgeschützten Seiten: „Dashboard“, „Regeln“, „Logs“, „Audit-Log“, „Benutzer“, „Einstellungen“ und „System“, die Seiten „Edge-Firewalls“ (die Einrichtung jedes Anbieters, ein Verbindungstest, die Adressen, die er hält oder die auf ihn warten, und die Bereiche der Edge-Netzwerke) sowie die Seite „Regelkomponenten“ (die Pipeline mit den Problemen ihrer Reihenfolge, ein Probelauf einer Anfrage und die Scanner-Probes mit einem Pfadtester). Die Zustandsprüfungen der Seite „System“ sind die von `shieldon:doctor` aus dem PHP-Paket, die hier zutreffen: Jeder Store beantwortet einen Lesezugriff (Konten, Sessions, Zwei-Faktor-Richtlinie, Regeln, Logs, Audit-Log und Edge-Sync-Zustand), der Zähler-Store zählt, die gespeicherten Zugangsdaten lassen sich mit dem geheimen Schlüssel öffnen, die Pipeline der Firewall lässt sich bauen und ihre Reihenfolge besteht die Reihenfolgeprüfung; dazu Warnungen, wenn es noch keinen Owner gibt (führen Sie `npx shieldon admin create` aus), wenn die Zähler im Speicher eines einzelnen Prozesses oder in einer einzelnen SQLite-Datei liegen, wenn `edge.dry_run` eingeschaltet ist und wenn eine aufgeführte Edge-Firewall noch nicht synchronisiert hat. Regeln, Einstellungen, Konten, Komponenten und den Edge im Panel zu ändern, kommt in den nächsten Versionen.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Mit Express oder connect: `app.use(shieldonPanelMiddleware(panel))`, das jede Anfrage außerhalb des Panel-Pfads weiterreicht. Geben Sie dem Panel die `visitors` der Firewall (eine `VisitorFactory` mit Ihren vertrauenswürdigen Proxys), damit beide dieselbe Client-Adresse sehen; die Edge-Seite zeigt das Preset einer Factory an, die `VisitorFactory.forEdge()` gebaut hat (`Shieldon.panelOptions()` liefert die konfigurierte).

Die Seite „Regelkomponenten“ zeigt und ordnet die eigene Pipeline der Firewall: Geben Sie dem Panel die `ArrangedPipeline`, die die Firewall ausführt, als `pipeline` (so macht es `Shieldon.panelOptions()`), dann gelten die Reihenfolge und die Schalter, die die Seite speichert, ab der nächsten Anfrage. Ihre Stufen, Komponenten (`ComponentRepository`: `SqlComponentRepository` auf einer Datenbank, `InMemoryComponentRepository` im Speicher), die Honeypot-`traps` und die `routes` sind die der Pipeline, die auch ihr Probelauf und der Probe-Tester verwenden; das Panel liest dann die Einstellungen der Pipeline, lassen Sie also seine `settings` und `staticSettings` weg. Eine von Hand gebaute `InspectionPipeline` wird dort nur beschrieben: Reihenfolge und Schalter erreichen sie nicht, und die Seite „System“ warnt davor; geben Sie dem Panel die `components`, `traps` und `routes` dieser Pipeline, damit es sie auflistet und der Probelauf sie ausführt.

Das Panel hat eigene Konten. Der erste Owner wird nur auf der Kommandozeile angelegt, nie über das Web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

Das Passwort wird zweimal ohne Echo abgefragt (`--password-stdin` liest es stattdessen von der Standardeingabe, für Skripte). Der Befehl liest auch die Konfiguration aus „Speicher wählen“ (`--config shieldon.json`, die Variablen `SHIELDON_DB_*` oder das eigene Skript der Anwendung mit `shieldonCli()` für MySQL und PostgreSQL) oder ein Modul, dessen Default-Export die Optionen des Panels ist oder eine Funktion, die zu ihnen auflöst: Der Befehl verwendet dann dessen `accounts` (sowie `sessions`, `hasher`). `npx shieldon admin --help` listet alle Aufgaben und Optionen auf. Passwörter werden mit PBKDF2-HMAC-SHA256 und 600 000 Iterationen gehasht. Ein neues Passwort beendet jede Session, die mit dem alten angemeldet wurde, in welchem Store der Server seine Sessions auch hält (einschließlich seines eigenen Speichers): Jede Session speichert einen Fingerabdruck des Passwort-Hashes, mit dem sie angemeldet wurde, und das Panel prüft ihn bei jeder Anfrage.

Die Anmeldung folgt dem Vertrag des Panels: Falsche Passwörter werden pro Benutzername und Adresse (5 pro Minute) und pro Adresse (20) gedrosselt, falsche Codes pro Konto (5 pro Minute von einer Adresse, 15 in 15 Minuten von allen); ein neues Passwort erfordert das aktuelle in derselben Anfrage; das Ein- oder Ausschalten der Zwei-Faktor-Authentifizierung und neue Wiederherstellungscodes erfordern das Passwort (oder einen Code), eingegeben innerhalb der letzten 15 Minuten. Jede Anmeldung und jedes Kontoereignis landet im Audit-Log, das die Seite „Audit-Log“ auflistet, ebenso jede Änderung, die `shieldon admin` vornimmt (create, password, reset-2fa), als die der Kommandozeile: `SqlAuditStore` speichert es in der Tabelle `panel_audit` (die `PanelSqlSchema` anlegt), `InMemoryAuditStore` im Speicher dieses Prozesses, jeweils die neuesten 10 000 Einträge. Die Option `audit` und ihre Typen sind experimentell, bis das Audit-Log des Panels vollständig ist: Sie können sich in einer Minor-Version ändern. Mit `Shieldon.create()` liefert `panelOptions()` jeden dieser Stores aus der Konfiguration, dazu die `ArrangedPipeline` der Firewall und ihre `visitors`, sodass die Edge-Seite das Preset von `trustedProxies` anzeigt.
Die Seiten sprechen in allen 15 Sprachen von diesem Paket (den statischen Einstellungen und der Pipeline der Anwendung, den `npx shieldon`-Befehlen, Node.js), nicht von `config/shieldon.php`, `.env` oder `php artisan` des PHP-Pakets – mit drei Ausnahmen, die das Frontend in seinen Komponenten statt in seinen Meldungen schreibt und die der Vertrag in einer späteren Phase regelt: Bis der erste Owner existiert, lautet der Einrichtungshinweis der Anmeldeseite `php artisan shieldon:admin create` (führen Sie stattdessen `npx shieldon admin create` aus, siehe oben); und der Fallback-Konfigurationspfad der Seite „System“ sowie der MCP-Installationsbefehl der Seite „API-Schlüssel“ (Seiten oder Zustände, die diese Portierung noch nicht ausliefert) nennen `config/shieldon.php` und `composer require laravel/mcp`.
[PANEL.md](../PANEL.md) führt sie auf.
[PANEL.md](../PANEL.md) beschreibt, wie das Frontend aus dem PHP-Repository kopiert und gebaut wird und wo dieser Server vom PHP-Server abweicht.

## Dokumentation

Der [Dokumentationsindex](https://terrylinooo.github.io/shieldon.js/de/guide/)
beschreibt jedes Dokument.

- **Erste Schritte:** [Installation](https://terrylinooo.github.io/shieldon.js/de/guide/installation.html),
  [Funktionsweise](https://terrylinooo.github.io/shieldon.js/de/guide/how-it-works.html),
  [Konfiguration](https://terrylinooo.github.io/shieldon.js/de/guide/configuration.html),
  [Die Middleware](https://terrylinooo.github.io/shieldon.js/de/guide/middleware.html),
  [Frameworks](https://terrylinooo.github.io/shieldon.js/de/guide/frameworks.html).
- **Schutz:** [Regelkomponenten](https://terrylinooo.github.io/shieldon.js/de/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/de/guide/honeypot.html),
  [Scanner-Probes](https://terrylinooo.github.io/shieldon.js/de/guide/scanner-probes.html),
  [Anfragen für andere Websites sperren](https://terrylinooo.github.io/shieldon.js/de/guide/cross-site-bans.html),
  [Das JavaScript-Cookie](https://terrylinooo.github.io/shieldon.js/de/guide/javascript-cookie.html),
  [CAPTCHA-Treiber](https://terrylinooo.github.io/shieldon.js/de/guide/captcha.html).
- **Betrieb:** [Speicher](https://terrylinooo.github.io/shieldon.js/de/guide/storage.html),
  [Benachrichtigungen](https://terrylinooo.github.io/shieldon.js/de/guide/alerts.html),
  [Edge-Firewalls](https://terrylinooo.github.io/shieldon.js/de/guide/edge-firewalls.html),
  [Auf dem Server mit fail2ban blockieren](https://terrylinooo.github.io/shieldon.js/de/guide/fail2ban.html),
  [Betrieb auf mehreren Servern](https://terrylinooo.github.io/shieldon.js/de/guide/several-servers.html),
  [Bekannte Einschränkungen](https://terrylinooo.github.io/shieldon.js/de/guide/known-limitations.html).
- **Über die eingebauten Stufen hinaus:** [Erweitern](https://terrylinooo.github.io/shieldon.js/de/guide/extending.html).

[PORTING.md](../PORTING.md) ordnet jede PHP-Datei ihrem TypeScript-Gegenstück
zu und führt jede beabsichtigte Abweichung von PHP auf.
[CHANGELOG.md](../CHANGELOG.md) führt die Änderungen pro Version auf.

## Auch verfügbar für

- [PHP](https://github.com/terrylinooo/shieldon), das Original, mit
  erstklassiger Laravel-Integration und einem Admin-Panel
  ([Dokumentation](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Entwicklung

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

Die Dokumentationswebsite liegt in `docs/`: `npm run docs:dev` startet sie
dort, und `npm run docs:check -- <code>` prüft eine Übersetzung.

## Autor

Erstellt von **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Deutsch)](https://terryl.in/de/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Lizenz

MIT, siehe [LICENSE](../LICENSE).
