# Honeypot

[Tutta la documentazione](README.md)

Gli scanner estraggono gli endpoint API dagli script di un sito e li
provano. L'honeypot ne offre loro alcuni da trovare: URL esca che sembrano
endpoint per pagamenti, ordini e account, nascosti nel JavaScript compilato,
che nessuna persona richiede mai. Questa pagina spiega cosa succede quando
ne viene richiesto uno, le richieste che vengono negate senza ban, come
configurare le trappole e come mantenerle funzionanti.

![L'honeypot: TrapGenerator scrive percorsi esca in shieldon-honeypot.json; la tua build inserisce nel JavaScript compilato codice esca che li nomina; uno scanner che richiede un'esca viene negato e bannato, mentre una richiesta browser cross-site viene negata ma, per impostazione predefinita, non bannata.](../../images/honeypot.svg)

## Cosa fa una trappola {#what-a-trap-does}

Una richiesta verso una trappola, con qualsiasi metodo, viene negata e
l'indirizzo viene bannato per `banSeconds` (86.400, un giorno; `null` per
sempre, il che lo invia anche ai [firewall edge](edge-firewalls.md); un ban
che scade resta nell'applicazione). La motivazione del verdetto è
`honeypot` e il ban viene segnalato tramite [avviso](alerts.md) come
`honeypot_ban`.

La fase si limita a richiedere il ban: fornisci al `Firewall` un
`RequestedBans` per salvarlo. Senza di esso, ogni richiesta verso una
trappola viene negata e nient'altro.

## Richieste che non comportano il ban {#hits-that-do-not-ban}

Alcune richieste vengono negate senza ban, in modo che nessuno possa
ritorcere l'honeypot contro i tuoi stessi visitatori:

- La richiesta di un browser che non proviene da uno script del sito
  stesso: vengono bannate solo le richieste con `Sec-Fetch-Site`
  `same-origin` (o `none`), `Sec-Fetch-Dest` `empty`, `Sec-Fetch-Mode`
  `cors` (o `same-origin`) e senza `Sec-Purpose`. Un `<img>` su un altro
  sito che punta a una trappola, un link verso di essa e un `<a ping>` o
  `<link rel=prefetch>` in codice HTML pubblicato dai tuoi utenti non
  bannano nessuno. Una richiesta priva di tutti questi header (scanner,
  script, client a riga di comando) viene bannata, a meno che non invii
  `Sec-Purpose` (un prefetch o prerender).

  Gli header sono ciò che dichiara il client: uno scanner che invia
  `Sec-Fetch-Site: cross-site` a ogni richiesta sfugge al ban. Ciascuna
  delle sue richieste verso una trappola viene comunque negata, ma il
  suo indirizzo non viene bannato per il resto del sito. Per bannarlo
  comunque, passa `banCrossSite: true`: una richiesta che dichiara
  `Sec-Fetch-Site: cross-site` o `same-site` banna allora qualsiasi cosa
  dicano gli altri suoi header. Il prezzo è l'attacco prevenuto dal
  comportamento predefinito: qualsiasi pagina aperta dai tuoi visitatori
  può allora inserire una trappola in un `<img>` e farli bannare. Una
  trappola è nascosta nei tuoi script, quindi una pagina deve leggere il
  tuo bundle per trovarne una; consulta
  [Bannare le richieste destinate ad altri siti](cross-site-bans.md).

- Un indirizzo interno (loopback, privato, CGNAT). Dietro un proxy che la
  `VisitorFactory` non considera attendibile, ogni client appare come il
  proxy; bannarlo bannerebbe tutti. Imposta prima come attendibili i tuoi
  proxy (vedi [Installazione](installation.md#behind-a-cdn-or-a-load-balancer)).

## Come configurarlo {#setting-it-up}

1. Crea il file delle trappole una sola volta e conservalo con
   l'applicazione (committalo, oppure scrivilo sul server e mantienilo tra
   un deploy e l'altro):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Questo scrive percorsi come `/api/v2/orders/8507519/refund` o
   `/api/internal/invoices/9447806/pdf`, nello stesso formato del
   `shieldon-honeypot.json` del pacchetto PHP. Passa
   `allowed: (path) => boolean` a `generate()` per escludere i percorsi a
   cui risponde una rotta della tua applicazione.

2. Inserisci `HoneypotRule` nella pipeline, sotto la regola IP e le regole
   salvate, e fornisci al `Firewall` un `RequestedBans`:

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

3. Inserisci le trappole negli script compilati, dove gli scanner cercano
   gli endpoint. `(await traps.load())?.traps` le elenca (`null` quando il
   file manca o non è utilizzabile); ogni `Trap` ha un `path` e un `name`
   che sembra quello di un endpoint (`ordersRefund`). Scrivile in un modulo
   che il tuo front-end importa per i suoi effetti collaterali, così il
   bundler lo mantiene:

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

   Il codice non viene mai chiamato: non esegue nulla e non effettua alcuna
   richiesta.

4. Esegui il deploy e fai passare ogni richiesta attraverso il firewall,
   con qualsiasi metodo: una trappola non corrisponde ad alcuna tua rotta,
   quindi il middleware deve essere eseguito prima del 404 del router.

## Gestione delle trappole {#managing-the-traps}

`await traps.problem()` indica perché un file delle trappole non può essere
usato, oppure `null`; `await traps.exists()` se è presente. Per ruotare le
trappole, scrivi un nuovo file, ricompila il front-end e distribuisci
entrambi insieme. La fase legge un file delle trappole nuovo o modificato
alla richiesta successiva (una `stat()` per richiesta, e un'analisi quando
il file è cambiato). Senza un file delle trappole la fase lascia passare
tutti.

Il file è semplice JSON, quindi puoi anche modificare i percorsi a mano; un
percorso deve essere composto da due a dodici segmenti di lettere, cifre,
`.`, `_`, `~` e `-`. Le richieste vengono confrontate in minuscolo, quindi
`/API/V2/...` è la trappola `/api/v2/...`.

## Posizione nell'ordine {#where-it-sits-in-the-order}

Mantieni `HoneypotRule` sotto la regola IP, le regole salvate e i crawler
attendibili (altrimenti il [controllo dell'ordine](rule-components.md#the-order-check)
emette un avviso): un indirizzo consentito e un crawler attendibile, che
esegue il rendering degli script e potrebbe seguire un URL che trova, la
saltano.

Un client che dichiara lo user agent di un crawler che la fase dei crawler
attendibili non è riuscita a verificare (budget di lookup esaurito, o DNS
non funzionante) viene bannato al massimo per 10 minuti quando passi
`crawlers`; senza di essi, o senza una fase dei crawler attendibili sopra
che nega gli impostori, nulla verifica la dichiarazione e viene bannato
come chiunque altro. Un visitatore già sotto un ban temporaneo riceve la
pagina di sfida su una trappola, come su qualsiasi pagina: il ban arriva
dopo il ban temporaneo. Consenti i tuoi sistemi di monitoraggio e i tuoi
scanner di sicurezza prima di puntarli verso il sito.

## Vedi anche {#see-also}

- [Sonde degli scanner](scanner-probes.md): l'altra fase che banna per un
  URL che nessun visitatore richiede.
- [Bannare le richieste destinate ad altri siti](cross-site-bans.md).
