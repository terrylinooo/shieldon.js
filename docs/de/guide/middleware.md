# Die Middleware

[Gesamte Dokumentation](README.md)

Shieldon braucht nichts außer Node.js. Sie erstellen die Stufen, die
Stores und die `Firewall` selbst ([Installation](installation.md)) und
setzen sie mit der Middleware vor Ihren Server. Diese Seite behandelt die
drei Formen der Middleware, jede Option, was sie mit einer blockierten
Anfrage und mit dem Challenge-Formular macht, was passiert, wenn ein
Store ausfällt, und wie Sie die Entscheidung selbst beantworten. Für
Express, Fastify, Koa und die übrigen siehe [Frameworks](frameworks.md).

## Drei Formen {#three-forms}

- `shieldonHandler(options, listener)` umhüllt einen
  `node:http`-Request-Listener.
- `shieldonMiddleware(options)` ist dasselbe als connect-/Express-Middleware
  (`(req, res, next)`).
- `new Shield(options).handle(req, res)` ist das, was beide aufrufen, für
  jedes Framework, das Ihnen Nodes `req` und `res` bereitstellt. Es löst zu
  `true` auf, wenn es die Anfrage beantwortet hat, und zu `false`, wenn die
  Anfrage weiter an Ihre Anwendung geht.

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

## Optionen {#options}

| Option           | Standardwert                    | Was sie bewirkt                                                                                                                                                                                                                                      |
| ---------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (erforderlich)                  | Die `Firewall`, die jede Anfrage prüft.                                                                                                                                                                                                              |
| `visitors`       | `new VisitorFactory()`          | Erstellt den `Visitor`: die vertrauenswürdigen Proxys oder `VisitorFactory.forEdge()`.                                                                                                                                                               |
| `captcha`        | keiner                          | Das CAPTCHA, das ein herausgeforderter Besucher löst. Geben Sie es zusammen mit `resolve` an oder keines von beiden (nur eines allein wirft einen Fehler): Ohne sie erhält ein herausgeforderter Besucher die Ablehnungsseite, bis die Sperre endet. |
| `resolve`        | keiner                          | Ein `ResolveChallenge`: prüft die Antwort, hebt die temporäre Sperre auf, setzt die Zähler zurück.                                                                                                                                                   |
| `challengePath`  | `'/shieldon/challenge'`         | Wohin das Challenge-Formular sendet. Die Middleware beantwortet dort einen POST selbst.                                                                                                                                                              |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Wie viele Challenge-POSTs ein Client (eine IPv4-Adresse oder ein IPv6-/64; `ipv6Prefix` legt die Bits fest) pro Zeitfenster senden darf, wie `throttle:10,1` des PHP-Pakets; darüber hinaus 429 mit Retry-After. `null` deaktiviert es.              |
| `counters`       | ein prozessinterner Store       | Der `CounterStore`, in dem das Challenge-Limit gezählt wird. Übergeben Sie Ihren gemeinsamen Store (`SqlCounterStore`, ...), wenn die Anwendung in mehreren Prozessen läuft.                                                                         |
| `clock`          | `new SystemClock()`             | Die Uhr des Challenge-Limits.                                                                                                                                                                                                                        |
| `sessionId`      | keiner                          | `(req) => string \| null`: die Session des Besuchers, für die Session-Filter.                                                                                                                                                                        |
| `locale`         | `'en'`                          | Die Sprache der Seiten und des CAPTCHAs (ein Wert oder `(req, res) => value`), die für Arabisch, Hebräisch, Persisch, ... auch `dir="rtl"` setzt.                                                                                                    |
| `nonce`          | keiner                          | Die Content-Security-Policy-Nonce der Seite (ein Wert oder eine Funktion), gesetzt auf das `<style>` der Seite und die Skripte des CAPTCHAs.                                                                                                         |
| `texts`          | Englisch                        | Übersetzte Seitentexte, mit Schlüsseln wie in `PAGE_TEXTS` (ein Wert oder eine Funktion).                                                                                                                                                            |
| `captchaTexts`   | Englisch                        | Übersetzte CAPTCHA-Texte (`image.label`, `pow.working`, ...; siehe `FormOptions`).                                                                                                                                                                   |
| `contactUrl`     | keiner                          | Ein Link für einen Besucher, der die Blockierung für einen Irrtum hält: eine http(s)- oder mailto-URL oder ein Pfad; alles andere wirft einen Fehler.                                                                                                |
| `showReason`     | `false`                         | Zeigt den Begründungscode (`minutely_limit`, ...) auf den Seiten und im JSON an.                                                                                                                                                                     |
| `maxBodyBytes`   | `65536`                         | Das größte Challenge-Formular, das gelesen wird; ein größeres erhält 413.                                                                                                                                                                            |
| `skip`           | keiner                          | `(req) => boolean`: Anfragen, die die Firewall in Ruhe lässt, etwa ein Health-Check.                                                                                                                                                                 |
| `onError`        | ein schlichtes 500              | Nur `shieldonHandler`: was zu tun ist, wenn die Firewall oder ein Store ausfällt. `shieldonMiddleware` ruft stattdessen `next(error)` auf.                                                                                                           |

## Was die Middleware tut {#what-the-middleware-does}

- **Die Firewall arbeitet nach dem Fail-Closed-Prinzip.** Fällt ein
  Store aus, wird die Anfrage nicht ungeprüft durchgelassen:
  `shieldonHandler` antwortet mit 500 (und schreibt Name und Meldung des
  Fehlers, niemals ein Secret, auf die Standardfehlerausgabe), die
  connect-Middleware reicht den Fehler an `next(error)` weiter, und
  `Shield.handle()` lehnt ab, bevor irgendetwas gesendet wurde.
- **Das Challenge-Formular** sendet an `challengePath`, mit einem
  versteckten Feld `return`, das die angeforderte Seite enthält. Alles,
  was die Website verlassen könnte (`//host`, ein Schema, ein Backslash),
  wird stattdessen auf `/` zurückgeleitet, sodass das Formular keine
  offene Weiterleitung ist. Ein gelöstes CAPTCHA antwortet mit 303 auf
  diese Seite (oder mit `{"passed": true, "redirect": ...}` an
  JSON-Clients), ein falsch gelöstes zeigt die Seite erneut mit 422 und
  einem neuen CAPTCHA, und ein dauerhaft gesperrter Besucher erhält die
  Ablehnungsseite, ohne dass das CAPTCHA geprüft wird. Das Formular wird
  aus der Anfrage gelesen (`application/x-www-form-urlencoded`) oder aus
  `req.body`, wenn vorher ein Body-Parser gelaufen ist.
- **Das Challenge-Formular ist durch ein Rate Limit begrenzt.** Jeder POST
  an `challengePath` zählt gegen das `challengeLimit` des Clients
  (standardmäßig 10 pro Minute, wie `throttle:10,1` des PHP-Pakets),
  unabhängig vom CAPTCHA-Treiber. Ohne dieses Limit könnte ein
  automatisierter Löser lösen, mit zurückgesetzten Zählern wieder
  eingelassen werden und von vorn beginnen, und die Treiber für reCAPTCHA
  und Turnstile würden Google bzw. Cloudflare bei jedem POST aufrufen.
  Über dem Limit erhält der Client 429 mit Retry-After, und sein POST wird
  nicht geprüft. Lassen Sie das Limit aktiv; übergeben Sie bei mehreren
  Prozessen die gemeinsamen `counters`, damit sie gemeinsam zählen.
- **Die Seiten werden nie zwischengespeichert**
  (`Cache-Control: no-store, private`) und zeigen nur
  `Verdict.visibleContext()`: wie lange die Sperre dauert und eine
  Position in der Warteschlange.
- **Einmal pro Anfrage.** Eine Anfrage durchläuft die Firewall nur einmal,
  auch wenn zwei Ebenen die Middleware verwenden.
- **CAPTCHA-Styles.** Bei einem Treiber mit Styles (dem Slider-Puzzle)
  werden diese automatisch in das `<style>` der Seite eingefügt.
- **Lassen Sie sie zuerst laufen**, vor Ihren Routen und statischen
  Dateien, und bei jeder Anfrage: Die Scanner-Probes und der Honeypot
  sehen nur, was bei ihnen ankommt.

## Die Entscheidung auslesen {#reading-the-verdict}

`verdictOf(req)` liefert die Entscheidung zu einer Anfrage, die die
Firewall durchgelassen hat, etwa um sie zu protokollieren oder um Arbeit
für vertrauenswürdige Crawler zu überspringen; für eine Anfrage, die die
Firewall nicht geprüft hat, ist das Ergebnis `undefined`:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Die Entscheidung selbst beantworten {#answering-the-verdict-yourself}

Für eigene Seiten lassen Sie die Middleware weg: Erstellen Sie den
`Visitor` mit einer `VisitorFactory`, fragen Sie die `Firewall` und
beantworten Sie die Entscheidung:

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

Ein herausgeforderter Besucher braucht ein Formular:
`captcha.form(visitor, options)` liefert dessen Felder, und
`resolve.run(visitor, captcha, input)` prüft die gesendete Antwort, hebt
die temporäre Sperre auf und setzt die Zähler zurück. Begrenzen Sie die
Rate dieses Pfads selbst; die Middleware erledigt all das für Sie.

## Siehe auch {#see-also}

- [Frameworks](frameworks.md).
- [Funktionsweise](how-it-works.md): die Stufen und Entscheidungen.
- [Konfiguration](configuration.md#pages-and-translations): die
  Übersetzungen der Seiten.
