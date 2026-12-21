# Installazione

[Tutta la documentazione](README.md)

Questa guida installa Shieldon in un'applicazione Node.js: il pacchetto, le
sue tabelle, il firewall e il middleware, l'indirizzo del client dietro un
proxy e la pulizia pianificata. Si conclude con una verifica da eseguire e
con cosa fare dopo aver aggiornato Shieldon. Per Express, Fastify, Koa e gli
altri framework, consulta [Framework](frameworks.md).

## Requisiti {#requirements}

- Node.js 22.13 o successivo. Il pacchetto è solo ESM, scritto in
  TypeScript strict, e include le proprie dichiarazioni di tipo.
- Nessuna dipendenza a runtime: Shieldon usa soltanto i moduli integrati
  `node:` e la `fetch` globale.
- Uno store per le regole salvate, i log e le impostazioni: SQLite tramite
  `node:sqlite` (integrato), oppure MySQL, MariaDB o PostgreSQL con poche
  righe sopra il driver che già usi. Consulta [Archiviazione](storage.md).
- Uno store dei contatori condiviso da ogni processo, per i conteggi dei
  filtri: lo store SQL, oppure una cache raggiungibile da ogni processo
  (`FileCache` su un singolo host, un adattatore su Redis o Memcached tra
  più host). Uno store interno al processo conta ogni processo separatamente,
  quindi un client che distribuisce le proprie richieste tra di essi resta
  sotto i limiti.
- Niente per i CAPTCHA a immagine, proof of work e a scorrimento (si disegnano
  senza alcuna libreria grafica); Google reCAPTCHA e Cloudflare Turnstile
  richiedono le relative chiavi. Consulta [Driver CAPTCHA](captcha.md).

## Installare il pacchetto {#install-the-package}

```sh
npm install shieldon
```

## Creare le tabelle {#create-the-tables}

Gli store SQL usano le tabelle degli store PDO del pacchetto PHP, quindi
un'applicazione PHP e una Node possono condividere un unico database.
`SqlSchema` crea ciò che manca e lascia intatto il resto, quindi eseguilo a
ogni deploy:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

Il prefisso delle tabelle è il secondo argomento di `Database` (`shieldon_`
per impostazione predefinita).

> **Crea le tabelle prima che il firewall riceva richieste.** Le regole
> salvate vengono lette a ogni richiesta. Finché le tabelle non esistono, e
> ogni volta che il database non è disponibile, le richieste che passano dal
> middleware falliscono con un errore invece di passare senza controllo: in
> caso di guasto il firewall blocca (fail-closed).

## Proteggere il server {#protect-your-server}

Costruisci le fasi, gli store e il `Firewall` una sola volta all'avvio e
metti il middleware davanti alla tua applicazione. Un server `node:http` con
gli store in SQLite:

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

Una richiesta che il firewall lascia passare raggiunge il tuo listener. Una
richiesta bloccata riceve una pagina 403 (con il CAPTCHA quando è sottoposta
a sfida) o una pagina di coda 503, oppure JSON quando il client chiede JSON.
Il modulo del CAPTCHA invia a `/shieldon/challenge`, e un visitatore che lo
risolve torna alla pagina che aveva richiesto.

- Con Express o connect, usa invece `shieldonMiddleware()` con le stesse
  opzioni, prima delle tue rotte; consulta [Framework](frameworks.md).
- [Il middleware](middleware.md) elenca ogni opzione, come l'id di sessione
  per i filtri di sessione, la lingua delle pagine e un nonce per la
  Content-Security-Policy.
- Aggiungi le fasi di cui hai bisogno: l'[honeypot](honeypot.md), le
  [sonde degli scanner](scanner-probes.md), i crawler attendibili e le altre
  regole e filtri descritti in [Come funziona](how-it-works.md). Passali a
  `InspectionPipeline` nell'ordine in cui devono essere eseguiti.
- Esegui il firewall per primo, prima delle tue rotte e dei file statici, e
  su ogni richiesta: le sonde degli scanner e l'honeypot vedono soltanto ciò
  che li raggiunge.

## Dietro una CDN o un load balancer {#behind-a-cdn-or-a-load-balancer}

Dietro una CDN o un load balancer, la connessione proviene dal proxy, non dal
visitatore. Finché Shieldon non ne viene informato, ogni visitatore ha
l'indirizzo del proxy: condividono tutti un unico insieme di contatori, pochi
minuti di traffico intenso sottopongono tutti a sfida, e un ban colpisce il
proxy e, con esso, ogni visitatore. Configura questo aspetto prima di mettere
il middleware davanti al traffico reale:

- **Dietro un edge** (Cloudflare, Amazon CloudFront, il load balancer di
  Google, Azure Front Door), costruisci i visitatori per quell'edge:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Shieldon legge quindi l'indirizzo del client dall'header dell'edge, e solo
  quando la connessione proviene dagli intervalli pubblicati dall'edge.
  Consulta [L'IP reale del client dietro un edge](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Dietro un load balancer o un reverse proxy tuo**, elencane gli
  indirizzi: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  Shieldon percorre `X-Forwarded-For` da destra oltrepassandoli. Se davanti
  c'è anche un edge, consulta
  [Esecuzione su più server](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Passa la factory al middleware come `visitors`. Shieldon legge da sé l'IP
del client: l'impostazione `trust proxy` di Express e quelle simili dei
framework non vengono lette.

## Pianificare la pulizia {#schedule-the-clean-up}

Esegui queste operazioni da cron o da uno scheduler, su un solo server, mai
durante le richieste:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Verificare la configurazione {#check-the-setup}

Invia una richiesta fittizia attraverso il firewall da uno script, con la
stessa configurazione del server, per verificare che gli store rispondano e
vedere cosa decide la pipeline:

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

Eseguirlo conta una richiesta per quell'indirizzo, come farebbe una richiesta
reale.

## Dopo l'aggiornamento di Shieldon {#after-updating-shieldon}

Dopo `npm update shieldon`:

1. Esegui `new SqlSchema(db).create()` (a ogni deploy, come sopra) per le
   nuove tabelle e colonne.
2. Leggi [CHANGELOG.md](../../../CHANGELOG.md) per sapere cosa è cambiato.

## Vedi anche {#see-also}

- [Come funziona](how-it-works.md): cosa fa il firewall con ogni
  richiesta.
- [Il middleware](middleware.md): ogni opzione del middleware.
- [Configurazione](configuration.md): le opzioni di ciascuna fase.
