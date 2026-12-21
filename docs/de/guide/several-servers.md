# Betrieb auf mehreren Servern

[Gesamte Dokumentation](README.md)

Shieldon läuft in einem Prozess genauso wie in mehreren – in einem
Cluster, unter PM2, in mehreren Containern oder auf mehreren Servern
hinter einem Load Balancer –, vorausgesetzt, sie teilen sich den unten
aufgeführten Zustand. Diese Seite listet auf, welcher Zustand wo liegt,
was gemeinsam genutzt werden muss, was ohne gemeinsame Nutzung nicht funktioniert und
wie Sie die geplanten Aufgaben ausführen und den Proxys über mehrere
Server hinweg vertrauen.

Ein einzelner Prozess benötigt nichts davon: Dort funktionieren die
In-Memory- und SQLite-Stores.

## Kurzfassung {#in-short}

Jeder Prozess, der Anfragen bedient, muss sich einen Regel-Store und einen
Zähler-Store teilen, und die selbstgehosteten CAPTCHA-Treiber benötigen in
jedem Prozess dasselbe Secret. Andernfalls zählt jeder Prozess für sich
allein, und ein Client, der seine Anfragen auf mehrere Prozesse verteilt,
rutscht unter den Limits durch. Führen Sie die Bereinigung, die
Benachrichtigungs-Zusammenfassungen und die Edge-Synchronisation aus einer
geplanten Aufgabe aus, nicht im Anfragepfad.

## Welcher Zustand wo liegt {#what-state-lives-where}

| Zustand                                                                                                                                                                                                                                                                    | Ort                                                                               | Geteilt durch                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Regeln (Sperren, Freigaben, temporäre Sperren und deren Eskalationsversuche)                                                                                                                                                                                               | das `RuleRepository`: `SqlRuleRepository`, Tabelle `shieldon_rules`               | die Datenbank                                                                         |
| Protokolle                                                                                                                                                                                                                                                                 | das `LogRepository`: `SqlLogRepository`, Tabelle `shieldon_logs`                  | die Datenbank                                                                         |
| Laufzeiteinstellungen, Pipeline-Reihenfolge und Schalter                                                                                                                                                                                                                   | das `SettingsRepository`: `SqlSettingsRepository`, Tabelle `shieldon_settings`    | die Datenbank; Ihr eigener Cache davon muss bei `SettingsUpdated` aktualisiert werden |
| Status der Edge-Synchronisation (letzter Lauf, gehaltene Einträge)                                                                                                                                                                                                         | das `EdgeStateRepository`: `SqlEdgeStateRepository`                               | die Datenbank                                                                         |
| Filterzähler (Frequenz, Cookie, Referer, Multi-Session), vor einer Sperre gezählte Probes, Session-Limit-Pools, verbrauchte CAPTCHA-Token, Fehlerlimit des Sliders, Limit des Challenge-Formulars, Lookup-Budgets vertrauenswürdiger Crawler, Benachrichtigungs-Drosselung | der `CounterStore`: `SqlCounterStore` oder `CacheCounterStore` über einem `Cache` | die Datenbank oder ein Cache, den jeder Prozess erreicht                              |
| DNS-Antworten für die Regeln zu vertrauenswürdigen Crawlern und rDNS                                                                                                                                                                                                       | der `Cache` von `CachedResolver`                                                  | nichts nötig: ein Cache pro Prozess schlägt lediglich erneut nach                     |
| CAPTCHA-Token                                                                                                                                                                                                                                                              | das Formular des Besuchers, signiert mit dem Secret des Treibers                  | dasselbe Secret in jedem Prozess                                                      |
| Skalierte Kopien von Slider-Hintergründen                                                                                                                                                                                                                                  | der Prozess sowie `cacheDirectory` auf der eigenen Platte jedes Servers           | nichts nötig: jeder Prozess dekodiert ein Bild einmalig                               |
| Honeypot-Fallen-Datei                                                                                                                                                                                                                                                      | der Pfad der `TrapFile`                                                           | das Deployment: Jeder Server erhält dieselbe Datei                                    |

Die Bild-, Proof-of-Work- und Slider-CAPTCHAs speichern nichts in einer
Session: Ihre Token sind für die IP des Besuchers signiert und werden im
Zähler-Store als verwendet markiert, sodass ein von einem Prozess
ausgestelltes Token von einem anderen nur akzeptiert wird, wenn beide
dasselbe Secret und denselben Zähler-Store haben. Auch das Fehlerlimit des
Sliders liegt im Zähler-Store. reCAPTCHA und Turnstile werden beim
jeweiligen Anbieter verifiziert.

## Was gemeinsam genutzt werden muss {#what-must-be-shared}

- **Ein Regel-Store** für jeden Prozess: die SQL-Stores auf einer
  Datenbank. Legen Sie die Tabellen einmal pro Deployment an
  (`SqlSchema.create()` ist idempotent).
- **Ein Zähler-Store** für jeden Prozess: `SqlCounterStore` auf derselben
  Datenbank (atomar) oder `CacheCounterStore` über einem Cache, den jeder
  Prozess erreicht: `FileCache` in einem Verzeichnis, das sich die
  Prozesse eines Hosts teilen, oder ein eigener Adapter über Redis oder
  Memcached über Hosts hinweg.
- **Die `counters` der Middleware.** Das Rate Limit des
  Challenge-Formulars wird im eigenen Store der Middleware gezählt – einem
  prozessinternen, sofern Sie nicht den gemeinsamen Store als `counters`
  übergeben.
- **Dasselbe CAPTCHA-Secret** in jedem Prozess (und derselbe Zähler-Store,
  siehe oben).
- **Die Session-ID.** Die Session-Filter (`MultiSessionFilter`,
  `SessionLimitFilter`) zählen anhand der Session-ID, die `sessionId` der
  Middleware liefert, niemals anhand des Session-Inhalts. Jeder Prozess
  muss dieselbe ID aus dem Cookie des Besuchers lesen; benötigt wird der
  gemeinsame Zähler-Store, kein gemeinsamer Session-Store und keine
  Sticky Sessions.

## Was ohne gemeinsame Nutzung nicht funktioniert {#what-breaks-when-it-is-not}

- **Zähler im Speicher jedes Prozesses** (`InMemoryCounterStore`,
  `MapCache`). Jeder Prozess zählt für sich allein. Ein Angreifer, der
  Anfragen auf N Prozesse verteilt, sendet das N-Fache des Limits, bevor
  ein Filter anschlägt; ein bereits in einem Prozess verbrauchtes
  CAPTCHA-Token wird in einem anderen erneut akzeptiert, und jeder Prozess
  verbraucht sein eigenes Lookup-Budget für vertrauenswürdige Crawler.
- **Regeln im Speicher jedes Prozesses** (`InMemoryRuleRepository`). Eine
  in einem Prozess verhängte Sperre ist den anderen unbekannt.
- **`node:sqlite`, geteilt von mehreren Prozessen.** Seine Aufrufe sind
  synchron, sodass die gesamte Event-Loop mitwartet, während eine
  Anweisung auf die Sperre eines anderen Prozesses wartet; siehe
  [Speicher](storage.md). Verwenden Sie ein kurzes `timeout` und WAL oder
  MySQL bzw. PostgreSQL.
- **Ein anderes CAPTCHA-Secret in jedem Prozess.** Ein in einem Prozess
  signiertes Token wird in einem anderen abgelehnt.

## Zeitplanung (Scheduling) {#scheduling}

Führen Sie die Aufgaben, die auf die gemeinsamen Stores oder einen
Anbieter zugreifen, einmal pro Cluster aus: per Cron auf einem Server oder
unter einem eigenen Lock.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- Die Edge-Synchronisation (`EdgeSync.run()`,
  [Edge-Firewalls](edge-firewalls.md)) alle fünf Minuten, jeweils nur ein
  Lauf pro Liste gleichzeitig.
- Aktualisierte Edge-Bereiche (`EdgeRanges.write()`) sind Dateien auf der
  lokalen Platte: Aktualisieren Sie sie auf jedem Server oder legen Sie
  das Verzeichnis auf gemeinsamen Speicher.

## Vertrauenswürdige Proxys hinter einem Load Balancer und einem Edge {#trusted-proxies-behind-a-load-balancer-and-an-edge}

Die Adresse des Clients muss jeden Hop überstehen:

- **Nur ein Load Balancer.** Tragen Sie seine Adressen oder sein Subnetz
  ein: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Ein Edge (Cloudflare, CloudFront, Google, Azure Front Door) vor einem
  Load Balancer.** Erstellen Sie die Besucher für den Edge und tragen Sie
  das Subnetz des Load Balancers als `proxies` ein:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Shieldon vertraut dann den Bereichen des Edge und Ihrem Load Balancer
  und durchläuft `X-Forwarded-For` von rechts an beiden vorbei. Siehe
  [Edge-Firewalls](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Machen Sie die Server ausschließlich über den Load Balancer erreichbar,
  sonst kann sich ein Client direkt verbinden und in den Headern eine
  beliebige Adresse angeben.
- Tragen Sie die Adressen der Server, des Load Balancers und des
  NAT-Gateways in `neverBlock` der Edge-Synchronisation sowie in die
  IP-Zulassungsliste ein, damit sie niemals an den Edge übertragen oder
  gesperrt werden.

## Siehe auch {#see-also}

- [Speicher](storage.md).
- [Installation](installation.md).
