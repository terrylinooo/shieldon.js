# Honeypot

[Gesamte Dokumentation](README.md)

Scanner extrahieren API-Endpunkte aus den Skripten einer Website und
probieren sie aus. Der Honeypot liefert ihnen gezielt Fundstellen:
Köder-URLs, die wie Zahlungs-, Bestell- und Konto-Endpunkte aussehen, in
Ihrem gebauten JavaScript versteckt sind und niemals von einem Menschen
aufgerufen werden. Diese Seite beschreibt, was beim Aufruf einer solchen URL
geschieht, welche Anfragen ohne Sperre abgelehnt werden, wie Sie die Fallen
einrichten und wie sie dauerhaft funktionsfähig bleiben.

![Der Honeypot: TrapGenerator schreibt Köderpfade nach shieldon-honeypot.json; Ihr Build fügt Ködercode, der sie nennt, in das gebaute JavaScript ein; ein Scanner, der einen Köder aufruft, wird abgelehnt und gesperrt, während eine Cross-Site-Browseranfrage standardmäßig abgelehnt, aber nicht gesperrt wird.](../../images/honeypot.svg)

## Was eine Falle tut {#what-a-trap-does}

Eine Anfrage an eine Falle – mit beliebiger Methode – wird abgelehnt und die
Adresse für `banSeconds` gesperrt (86.400, also einen Tag; `null` dauerhaft,
was die Sperre auch an die [Edge-Firewalls](edge-firewalls.md) weitergibt;
eine ablaufende Sperre bleibt in der Anwendung). Der Grund der Entscheidung
lautet `honeypot`, und die Sperre wird als `honeypot_ban`
[gemeldet](alerts.md).

Die Stufe fordert die Sperre nur an: Übergeben Sie der `Firewall` ein
`RequestedBans`, um sie zu speichern. Ohne dieses wird jede Anfrage an eine
Falle lediglich abgelehnt.

## Treffer, die nicht sperren {#hits-that-do-not-ban}

Einige Treffer werden abgelehnt, ohne eine Sperre auszulösen, damit niemand
den Honeypot gegen Ihre eigenen Besucher richten kann:

- Eine Browser-Anfrage, die nicht vom eigenen Skript der Website per Fetch
  ausgelöst wurde: Nur `Sec-Fetch-Site` `same-origin` (oder `none`),
  `Sec-Fetch-Dest` `empty`, `Sec-Fetch-Mode` `cors` (oder `same-origin`) und
  fehlendes `Sec-Purpose` führen zu einer Sperre. Ein `<img>` auf einer
  anderen Website, das auf eine Falle zeigt, ein Link dorthin sowie ein
  `<a ping>` oder `<link rel=prefetch>` in von Ihren Nutzern gepostetem HTML
  sperren niemanden. Eine Anfrage ohne diese Header (Scanner, Skripte,
  Kommandozeilen-Clients) wird gesperrt, sofern sie kein `Sec-Purpose` sendet
  (ein Prefetch oder Prerender).

  Die Header stammen vom Client selbst: Ein Scanner, der bei jeder Anfrage
  `Sec-Fetch-Site: cross-site` mitschickt, entgeht der Sperre. Jede seiner
  Anfragen an eine Falle wird zwar weiterhin abgelehnt, seine Adresse aber
  nicht für den Rest der Website gesperrt. Um ihn dennoch zu sperren,
  übergeben Sie `banCrossSite: true`: Eine Anfrage mit
  `Sec-Fetch-Site: cross-site` oder `same-site` sperrt dann unabhängig von
  ihren übrigen Headern. Der Preis ist genau der Angriff, den die
  Standardeinstellung verhindert: Jede Seite, die Ihre Besucher öffnen, kann
  dann eine Falle in ein `<img>` einbauen und sie sperren lassen. Eine Falle
  ist in Ihren Skripten versteckt, daher muss eine Seite erst Ihr Bundle
  lesen, um eine zu finden; siehe
  [Anfragen für andere Websites sperren](cross-site-bans.md).

- Eine interne Adresse (Loopback, privat, CGNAT). Hinter einem Proxy, dem die
  `VisitorFactory` nicht vertraut, sieht jeder Client wie der Proxy aus;
  diesen zu sperren, würde alle sperren. Richten Sie zuerst Ihre
  vertrauenswürdigen Proxys ein (siehe
  [Installation](installation.md#behind-a-cdn-or-a-load-balancer)).

## Einrichtung {#setting-it-up}

1. Erstellen Sie die Fallendatei einmalig und bewahren Sie sie bei der
   Anwendung auf (committen Sie sie oder schreiben Sie sie auf dem Server und
   erhalten Sie sie über Deployments hinweg):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Dies schreibt Pfade wie `/api/v2/orders/8507519/refund` oder
   `/api/internal/invoices/9447806/pdf`, im selben Format wie die
   `shieldon-honeypot.json` des PHP-Pakets. Übergeben Sie
   `allowed: (path) => boolean` an `generate()`, um Pfade abzuweisen, die von
   einer Route Ihrer Anwendung beantwortet werden.

2. Fügen Sie `HoneypotRule` unterhalb der IP-Regel und der gespeicherten
   Regeln in die Pipeline ein und übergeben Sie der `Firewall` ein
   `RequestedBans`:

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

3. Bringen Sie die Fallen in Ihre gebauten Skripte, dort, wo Scanner nach
   Endpunkten suchen. `(await traps.load())?.traps` listet sie auf (`null`,
   wenn die Datei fehlt oder unbrauchbar ist); jede `Trap` hat einen `path`
   und einen `name`, der wie der eines Endpunkts klingt (`ordersRefund`).
   Schreiben Sie sie in ein Modul, das Ihr Frontend wegen seiner
   Seiteneffekte importiert, damit der Bundler es behält:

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

   Der Code wird nie aufgerufen: Er führt nichts aus und fordert nichts an.

4. Deployen Sie und leiten Sie jede Anfrage, mit jeder Methode, durch die
   Firewall: Eine Falle passt auf keine Ihrer Routen, daher muss die
   Middleware vor dem 404 Ihres Routers laufen.

## Die Fallen verwalten {#managing-the-traps}

`await traps.problem()` nennt den Grund, warum eine Fallendatei nicht
verwendbar ist, oder liefert `null`; `await traps.exists()` gibt an, ob sie
vorhanden ist. Um die Fallen zu rotieren, schreiben Sie eine neue Datei,
bauen das Frontend neu und deployen beides gemeinsam. Die Stufe liest eine
neue oder bearbeitete Fallendatei bei der nächsten Anfrage ein (ein `stat()`
pro Anfrage und ein Parse-Vorgang, wenn sich die Datei geändert hat). Ohne
Fallendatei lässt die Stufe alle durch.

Die Datei ist einfaches JSON, daher können Sie die Pfade auch von Hand
bearbeiten; ein Pfad muss aus zwei bis zwölf Segmenten aus Buchstaben,
Ziffern, `.`, `_`, `~` und `-` bestehen. Anfragen werden in Kleinschreibung
abgeglichen, sodass `/API/V2/...` der Falle `/api/v2/...` entspricht.

## Position in der Reihenfolge {#where-it-sits-in-the-order}

Belassen Sie `HoneypotRule` unterhalb der IP-Regel, der gespeicherten Regeln
und der vertrauenswürdigen Crawler (die
[Reihenfolgeprüfung](rule-components.md#the-order-check) warnt sonst): Eine
zugelassene Adresse und ein vertrauenswürdiger Crawler, der Skripte rendert
und gefundenen URLs folgen kann, umgehen ihn dann.

Ein Client, der sich mit dem User-Agent eines Crawlers ausgibt, den die Stufe
der vertrauenswürdigen Crawler nicht verifizieren konnte (Lookup-Budget
aufgebraucht oder DNS fehlerhaft), wird höchstens 10 Minuten gesperrt, wenn
Sie `crawlers` übergeben; ohne diese Option oder ohne eine darüberliegende
Stufe der vertrauenswürdigen Crawler, die Hochstapler ablehnt, prüft niemand
die Angabe, und er wird wie jeder andere gesperrt. Ein Besucher, der bereits
temporär gesperrt ist, erhält bei einer Falle wie auf jeder Seite die
Challenge-Seite: Die Honeypot-Sperre greift erst nach Ablauf der temporären Sperre. Lassen
Sie Ihre eigenen Monitoring-Dienste und Sicherheitsscanner zu, bevor Sie sie
auf die Website ansetzen.

## Siehe auch {#see-also}

- [Scanner-Probes](scanner-probes.md): die andere Stufe, die für eine URL
  sperrt, die kein Besucher aufruft.
- [Anfragen für andere Websites sperren](cross-site-bans.md).
