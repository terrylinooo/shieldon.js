<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), da sonst jeder Besucher
wie die Adresse des Proxys aussieht und der Proxy selbst gesperrt wird;
siehe
[Installation](https://terrylinooo.github.io/shieldon.js/de/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Planen Sie die Bereinigung (`PruneExpired`, `counters.prune()`) auf einem
einzigen Server ein.

[Installation](https://terrylinooo.github.io/shieldon.js/de/guide/installation.html)
beschreibt jeden Schritt ausführlich, und
[Frameworks](https://terrylinooo.github.io/shieldon.js/de/guide/frameworks.html)
zeigt Express, Fastify, Koa, Hono, NestJS und Next.js.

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
```

Die Dokumentationswebsite liegt in `docs/`: `npm run docs:dev` startet sie
dort, und `npm run docs:check -- <code>` prüft eine Übersetzung.

## Autor

Erstellt von **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Deutsch)](https://terryl.in/de/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Lizenz

MIT, siehe [LICENSE](../LICENSE).
