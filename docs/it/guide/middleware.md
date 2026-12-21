# Il middleware

[Tutta la documentazione](README.md)

Shieldon non ha bisogno di nient'altro che Node.js. Costruisci tu stesso le
fasi, gli store e il `Firewall` ([Installazione](installation.md)) e li metti
davanti al tuo server con il middleware. Questa pagina tratta le tre forme
del middleware, ogni opzione, cosa fa con una richiesta bloccata e con il
modulo di sfida, cosa succede quando uno store fallisce e come rispondere da
te al verdetto. Per Express, Fastify, Koa e gli altri, consulta
[Framework](frameworks.md).

## Tre forme {#three-forms}

- `shieldonHandler(options, listener)` avvolge un request listener di
  `node:http`.
- `shieldonMiddleware(options)` è la stessa cosa sotto forma di middleware
  connect / Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` è ciò che entrambi richiamano, per
  qualsiasi framework che ti fornisca i `req` e `res` di Node. Si risolve in
  `true` quando ha risposto alla richiesta, e in `false` quando la richiesta
  prosegue verso la tua applicazione.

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

## Opzioni {#options}

| Opzione          | Predefinito                     | Cosa fa                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (obbligatoria)                  | Il `Firewall` che ispeziona ogni richiesta.                                                                                                                                                                                                         |
| `visitors`       | `new VisitorFactory()`          | Costruisce il `Visitor`: i proxy attendibili, oppure `VisitorFactory.forEdge()`.                                                                                                                                                                    |
| `captcha`        | nessuno                         | Il CAPTCHA che risolve un visitatore sottoposto a sfida. Forniscilo insieme a `resolve`, oppure nessuno dei due (uno solo lancia un errore): senza di essi, un visitatore sottoposto a sfida riceve la pagina di rifiuto finché il ban non termina. |
| `resolve`        | nessuno                         | Una `ResolveChallenge`: verifica la risposta, rimuove il ban temporaneo, azzera i conteggi.                                                                                                                                                         |
| `challengePath`  | `'/shieldon/challenge'`         | Dove invia il modulo di sfida. Il middleware risponde da sé a un POST su quel percorso.                                                                                                                                                             |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Quanti invii del modulo di sfida può fare un client (un indirizzo IPv4, o un /64 IPv6; `ipv6Prefix` imposta i bit) per finestra, come il `throttle:10,1` del pacchetto PHP; oltre il limite, 429 con Retry-After. `null` lo disattiva.              |
| `counters`       | uno store interno al processo   | Il `CounterStore` in cui viene contato il limite di sfida. Passa il tuo store condiviso (`SqlCounterStore`, ...) quando l'app gira su più processi.                                                                                                 |
| `clock`          | `new SystemClock()`             | L'orologio del limite di sfida.                                                                                                                                                                                                                     |
| `sessionId`      | nessuno                         | `(req) => string \| null`: la sessione del visitatore, per i filtri di sessione.                                                                                                                                                                    |
| `locale`         | `'en'`                          | La lingua delle pagine e del CAPTCHA (un valore oppure `(req, res) => value`), che imposta anche `dir="rtl"` per arabo, ebraico, persiano, ...                                                                                                      |
| `nonce`          | nessuno                         | Il nonce Content-Security-Policy della pagina (un valore o una funzione), applicato al `<style>` della pagina e agli script del CAPTCHA.                                                                                                            |
| `texts`          | inglese                         | Testi delle pagine tradotti, con le chiavi di `PAGE_TEXTS` (un valore o una funzione).                                                                                                                                                              |
| `captchaTexts`   | inglese                         | Testi del CAPTCHA tradotti (`image.label`, `pow.working`, ...; consulta `FormOptions`).                                                                                                                                                             |
| `contactUrl`     | nessuno                         | Un link per un visitatore che ritiene il blocco un errore: un URL http(s) o mailto, oppure un percorso; qualsiasi altra cosa lancia un errore.                                                                                                      |
| `showReason`     | `false`                         | Mostra il codice di motivazione (`minutely_limit`, ...) nelle pagine e nel JSON.                                                                                                                                                                    |
| `maxBodyBytes`   | `65536`                         | La dimensione massima del modulo di sfida letto; uno più grande riceve 413.                                                                                                                                                                         |
| `skip`           | nessuno                         | `(req) => boolean`: richieste che il firewall lascia stare, come un health check.                                                                                                                                                                   |
| `onError`        | un semplice 500                 | Solo per `shieldonHandler`: cosa fare quando il firewall o uno store fallisce. `shieldonMiddleware` richiama invece `next(error)`.                                                                                                                  |

## Cosa fa il middleware {#what-the-middleware-does}

- **In caso di guasto il firewall blocca (fail-closed).** Quando uno store fallisce, la
  richiesta non passa senza controllo: `shieldonHandler` risponde 500 (e
  scrive il nome e il messaggio dell'errore, mai un segreto, sullo standard
  error), il middleware connect passa l'errore a `next(error)` e
  la promise di `Shield.handle()` viene rifiutata prima che sia stato inviato qualcosa.
- **Il modulo di sfida** invia a `challengePath`, con un campo nascosto
  `return` che contiene la pagina richiesta. Tutto ciò che potrebbe portare
  fuori dal sito (`//host`, uno schema, una barra rovesciata) viene invece
  rimandato a `/`, così il modulo non è un open redirect. Un CAPTCHA risolto
  risponde 303 verso quella pagina (oppure `{"passed": true, "redirect": ...}`
  ai client JSON), uno errato mostra di nuovo la pagina con 422 e un nuovo
  CAPTCHA, e un visitatore bannato definitivamente riceve la pagina di
  rifiuto senza che il CAPTCHA venga verificato. Il modulo viene letto dalla
  richiesta (`application/x-www-form-urlencoded`), oppure da `req.body`
  quando un body parser è stato eseguito prima.
- **Il modulo di sfida ha un rate limit.** Ogni POST su `challengePath`
  conta per il `challengeLimit` del client (10 al minuto per impostazione
  predefinita, come il `throttle:10,1` del pacchetto PHP), qualunque sia il
  driver CAPTCHA. Senza di esso, un risolutore automatico potrebbe risolvere,
  essere riammesso con i conteggi azzerati e ricominciare, e i driver
  reCAPTCHA e Turnstile chiamerebbero Google o Cloudflare a ogni invio. Oltre
  il limite il client riceve 429 con Retry-After e il suo invio non viene
  verificato. Mantieni attivo il limite; con più processi, passa i
  `counters` condivisi in modo che contino insieme.
- **Le pagine non vengono mai messe in cache**
  (`Cache-Control: no-store, private`) e mostrano solo
  `Verdict.visibleContext()`: quanto dura il ban e una posizione in coda.
- **Una volta per richiesta.** Una richiesta attraversa il firewall una sola
  volta, anche quando due livelli usano il middleware.
- **Stili del CAPTCHA.** Un driver con stili (il puzzle a scorrimento) li vede
  inseriti automaticamente nel `<style>` della pagina.
- **Eseguilo per primo**, prima delle tue rotte e dei file statici, e su
  ogni richiesta: le sonde degli scanner e l'honeypot vedono soltanto ciò
  che li raggiunge.

## Leggere il verdetto {#reading-the-verdict}

`verdictOf(req)` restituisce il verdetto di una richiesta che il firewall ha
lasciato passare, per esempio per registrarlo nei log o per evitare lavoro
per i crawler attendibili; è `undefined` per una richiesta che il firewall
non ha ispezionato:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Rispondere tu stesso al verdetto {#answering-the-verdict-yourself}

Per pagine tue, salta il middleware: costruisci il `Visitor` con una
`VisitorFactory`, interroga il `Firewall` e rispondi al verdetto:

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

Un visitatore sottoposto a sfida ha bisogno di un modulo:
`captcha.form(visitor, options)` ne fornisce i campi, e
`resolve.run(visitor, captcha, input)` verifica la risposta inviata, rimuove
il ban temporaneo e azzera i conteggi. Applica tu stesso un rate limit a quel
percorso; il middleware fa tutto questo al posto tuo.

## Vedi anche {#see-also}

- [Framework](frameworks.md).
- [Come funziona](how-it-works.md): le fasi e i verdetti.
- [Configurazione](configuration.md#pages-and-translations): le traduzioni
  delle pagine.
