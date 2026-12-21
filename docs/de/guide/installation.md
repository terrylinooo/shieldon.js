# Installation

[Gesamte Dokumentation](README.md)

Diese Anleitung installiert Shieldon in einer Node.js-Anwendung: das Paket,
seine Tabellen, die Firewall und die Middleware, die Adresse des Clients
hinter einem Proxy sowie die geplante Bereinigung. Am Ende stehen eine
Prüfung, die Sie ausführen können, und die Schritte nach einem Update von
Shieldon. Für Express, Fastify, Koa und die übrigen Frameworks siehe
[Frameworks](frameworks.md).

## Anforderungen {#requirements}

- Node.js 22.13 oder neuer. Das Paket ist reines ESM, in striktem
  TypeScript geschrieben und liefert seine Typdeklarationen mit.
- Keine Laufzeitabhängigkeiten: Shieldon verwendet nur die `node:`-Builtins
  und das globale `fetch`.
- Ein Store für die gespeicherten Regeln, Protokolle und Einstellungen:
  SQLite über `node:sqlite` (eingebaut) oder MySQL, MariaDB bzw. PostgreSQL
  über ein paar Zeilen auf dem Treiber, den Sie ohnehin verwenden. Siehe
  [Speicher](storage.md).
- Ein Zähler-Store, den alle Prozesse teilen, für die Zählungen der
  Filter: der SQL-Store oder ein Cache, den jeder Prozess erreicht
  (`FileCache` auf einem Host, ein Adapter für Redis oder Memcached über
  mehrere Hosts hinweg). Ein prozessinterner Store zählt jeden Prozess
  getrennt, sodass ein Client, der seine Anfragen auf sie verteilt, unter
  den Limits bleibt.
- Nichts für die Bild-, Proof-of-Work- und Slider-CAPTCHAs (sie zeichnen
  ohne jede Bildbibliothek); Google reCAPTCHA und Cloudflare Turnstile
  benötigen ihre Schlüssel. Siehe [CAPTCHA-Treiber](captcha.md).

## Paket installieren {#install-the-package}

```sh
npm install shieldon
```

## Tabellen anlegen {#create-the-tables}

Die SQL-Stores verwenden die Tabellen der PDO-Stores des PHP-Pakets,
sodass sich eine PHP- und eine Node-Anwendung eine Datenbank teilen
können. `SqlSchema` legt an, was fehlt, und lässt den Rest unverändert;
führen Sie es also bei jedem Deployment aus:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

Das Tabellenpräfix ist das zweite Argument von `Database` (standardmäßig
`shieldon_`).

> **Legen Sie die Tabellen an, bevor die Firewall Anfragen annimmt.** Die
> gespeicherten Regeln werden bei jeder Anfrage gelesen. Solange die
> Tabellen fehlen und immer dann, wenn die Datenbank nicht erreichbar ist,
> schlagen Anfragen durch die Middleware mit einem Fehler fehl, statt
> ungeprüft durchzugehen: Die Firewall arbeitet nach dem Fail-Closed-Prinzip.

## Den Server schützen {#protect-your-server}

Erstellen Sie die Stufen, die Stores und die `Firewall` einmal beim
Start und setzen Sie die Middleware vor Ihre Anwendung. Ein
`node:http`-Server mit den Stores in SQLite:

<!-- test/plain-node-setup.test.ts runs this wiring. -->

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
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Eine Anfrage, die die Firewall durchlässt, erreicht Ihren Listener. Eine
blockierte Anfrage erhält eine 403-Seite (mit dem CAPTCHA, wenn sie
herausgefordert wird) oder eine 503-Warteseite bzw. JSON, wenn der Client
JSON anfordert. Das CAPTCHA-Formular sendet an `/shieldon/challenge`, und
ein Besucher, der es löst, kehrt zu der ursprünglich angeforderten Seite
zurück.

- Verwenden Sie mit Express oder connect stattdessen `shieldonMiddleware()`
  mit denselben Optionen, vor Ihren Routen; siehe
  [Frameworks](frameworks.md).
- [Die Middleware](middleware.md) führt jede Option auf, etwa die
  Session-ID für die Session-Filter, die Sprache der Seiten und eine
  Content-Security-Policy-Nonce.
- Fügen Sie die Stufen hinzu, die Sie brauchen: den [Honeypot](honeypot.md),
  die [Scanner-Probes](scanner-probes.md), die vertrauenswürdigen Crawler
  sowie die übrigen Regeln und Filter aus [Funktionsweise](how-it-works.md).
  Übergeben Sie sie `InspectionPipeline` in der Reihenfolge, in der sie
  laufen sollen.
- Lassen Sie die Firewall zuerst laufen, vor Ihren Routen und statischen
  Dateien, und bei jeder Anfrage: Die Scanner-Probes und der Honeypot
  sehen nur, was bei ihnen ankommt.

## Hinter einem CDN oder Load Balancer {#behind-a-cdn-or-a-load-balancer}

Hinter einem CDN oder Load Balancer kommt die Verbindung vom Proxy, nicht
vom Besucher. Solange Shieldon das nicht weiß, hat jeder Besucher die
Adresse des Proxys: Alle teilen sich einen Satz Zähler, ein paar
geschäftige Minuten fordern jeden heraus, und eine Sperre trifft den Proxy
und damit jeden Besucher. Richten Sie dies ein, bevor Sie die Middleware
vor echten Datenverkehr setzen:

- **Hinter einem Edge** (Cloudflare, Amazon CloudFront, der Load Balancer
  von Google, Azure Front Door) erstellen Sie die Besucher passend dazu:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Shieldon liest die Adresse des Clients dann aus dem Header des Edge, und
  zwar nur, wenn die Verbindung aus den veröffentlichten Adressbereichen
  des Edge kommt. Siehe
  [Die echte Client-IP hinter einem Edge](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Hinter einem eigenen Load Balancer oder Reverse Proxy** führen Sie
  dessen Adressen auf: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  Shieldon geht `X-Forwarded-For` von rechts an ihnen vorbei durch. Steht
  zusätzlich ein Edge davor, siehe
  [Betrieb auf mehreren Servern](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Übergeben Sie die Factory der Middleware als `visitors`. Shieldon liest
die Client-IP selbst aus: `trust proxy` von Express und ähnliche
Framework-Einstellungen werden nicht ausgewertet.

## Bereinigung planen {#schedule-the-clean-up}

Führen Sie dies per Cron oder über einen Scheduler aus, auf einem Server,
niemals bei Anfragen:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Einrichtung prüfen {#check-the-setup}

Schicken Sie aus einem Skript eine erfundene Anfrage durch die Firewall,
mit derselben Konfiguration wie der Server, um zu sehen, dass die Stores
antworten und was die Pipeline entscheidet:

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

Die Ausführung zählt eine Anfrage für diese Adresse, genau wie eine echte.

## Nach einem Update von Shieldon {#after-updating-shieldon}

Nach `npm update shieldon`:

1. Führen Sie `new SqlSchema(db).create()` aus (bei jedem Deployment, wie
   oben) für neue Tabellen und Spalten.
2. Lesen Sie in [CHANGELOG.md](../../../CHANGELOG.md) nach, was sich
   geändert hat.

## Siehe auch {#see-also}

- [Funktionsweise](how-it-works.md): was die Firewall mit jeder Anfrage
  macht.
- [Die Middleware](middleware.md): jede Option der Middleware.
- [Konfiguration](configuration.md): die Optionen jeder Stufe.
