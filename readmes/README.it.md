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
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <strong>Italiano</strong> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

Un firewall per applicazioni web in JavaScript / TypeScript (Node.js): il
porting del Core di [Shieldon](https://github.com/terrylinooo/shieldon) 3.x.

Shieldon esamina ogni richiesta prima che raggiunga la tua applicazione. Nega
gli indirizzi e i crawler indesiderati, verifica i motori di ricerca tramite
DNS, conta la velocità e le anomalie di navigazione di ciascun client e mostra
un CAPTCHA a quelli che sembrano script automatizzati. Un visitatore che lo
risolve continua a navigare; uno script che insiste può essere bannato in modo
permanente, e i ban permanenti possono essere inviati al tuo firewall edge.

Funziona in Node.js puro: un request listener per `node:http` e un middleware
connect / Express, con ricette per Fastify, Koa, Hono, NestJS e Next.js. Non ha
dipendenze a runtime (solo i moduli integrati `node:`), è scritto in TypeScript
strict con le dichiarazioni incluse e mantiene il rilevamento, i valori
predefiniti, i formati dei dati e lo schema del database del pacchetto PHP,
così un'applicazione PHP e una Node.js possono condividere lo stesso database.

## Come difende

![I livelli di Shieldon: le richieste attraversano la blocklist edge (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) che scarta i client bannati, poi un livello server opzionale con fail2ban, quindi il middleware firewall della tua app JavaScript / TypeScript (Node.js) e la pipeline di ispezione che restituisce consenti, nega 403, sfida CAPTCHA o coda 503; i ban che scadono restano nell'app mentre i ban permanenti (per escalation, disattivata per impostazione predefinita) e i ban manuali vengono inviati all'edge e scritti in un log per fail2ban.](../docs/images/layers.svg)

Ogni richiesta attraversa una pipeline di fasi nella tua applicazione. Le
regole decidono in base all'aspetto della richiesta, i filtri in base al
comportamento del client. Un client sospetto riceve un CAPTCHA e un ban
temporaneo; uno che continua può essere bannato definitivamente, e i ban
permanenti possono essere inviati al tuo firewall edge, in modo che il client
venga scartato prima ancora di raggiungere il server. Su un singolo server
senza un edge davanti,
[fail2ban](https://terrylinooo.github.io/shieldon.js/it/guide/fail2ban.html)
può invece bloccarli direttamente sul firewall del server stesso. Consulta
[Come funziona](https://terrylinooo.github.io/shieldon.js/it/guide/how-it-works.html).

## Funzionalità

- **[Regole](https://terrylinooo.github.io/shieldon.js/it/guide/how-it-works.html#rules)**:
  liste di indirizzi IP consentiti e negati, ban salvati, user agent, header e
  DNS inverso.
- **[Crawler attendibili](https://terrylinooo.github.io/shieldon.js/it/guide/how-it-works.html#rules)**:
  Google, Bing e altri verificati tramite DNS; gli impostori vengono negati.
- **[Filtri comportamentali](https://terrylinooo.github.io/shieldon.js/it/guide/how-it-works.html#filters)**:
  frequenza delle richieste, un cookie JavaScript, il referer, le sessioni per
  client e i visitatori online.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/it/guide/captcha.html)**:
  immagine, proof of work o puzzle a scorrimento senza terze parti, oppure
  reCAPTCHA e Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/it/guide/honeypot.html)**:
  URL esca nascosti nel tuo JavaScript bannano gli scanner che li richiedono.
- **[Sonde degli scanner](https://terrylinooo.github.io/shieldon.js/it/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` e gli altri percorsi cercati dagli scanner vengono
  negati, e uno scanner che insiste viene bannato.
- **[Componenti delle regole](https://terrylinooo.github.io/shieldon.js/it/guide/rule-components.html)**:
  un controllo dell'ordine della tua pipeline e fasi costruite a partire dai
  dati, senza codice.
- **[Firewall edge](https://terrylinooo.github.io/shieldon.js/it/guide/edge-firewalls.html)**:
  ban permanenti inviati a Cloudflare, AWS WAF, Google Cloud Armor o Azure WAF.
- **[Avvisi](https://terrylinooo.github.io/shieldon.js/it/guide/alerts.html)**:
  Slack, Discord e Telegram, con protezione dai flood.
- **[Impostazioni a runtime e azioni](https://terrylinooo.github.io/shieldon.js/it/guide/configuration.html#run-time-settings)**:
  banna, consenti e sblocca indirizzi e modifica i limiti senza un deploy.
- **[Archiviazione](https://terrylinooo.github.io/shieldon.js/it/guide/storage.html)**:
  SQLite integrato, MySQL e PostgreSQL con poche righe sopra il tuo driver,
  oppure qualsiasi cache per i contatori.
- **[Più server](https://terrylinooo.github.io/shieldon.js/it/guide/several-servers.html)**:
  store condivisi, una sola sincronizzazione pianificata, nessuno stato per
  singolo processo.

## Requisiti

- Node.js 22.13 o successivo (solo ESM).
- Nessuna dipendenza a runtime.
- Uno store per le regole: SQLite tramite `node:sqlite`, oppure MySQL,
  MariaDB o PostgreSQL tramite il tuo driver; uno store dei contatori
  condiviso da tutti i processi.

[Installazione](https://terrylinooo.github.io/shieldon.js/it/guide/installation.html#requirements)
contiene tutti i dettagli.

## Avvio rapido

Installa il pacchetto:

```sh
npm install shieldon
```

Metti il firewall davanti a un server `node:http`. Gli store qui usano
SQLite tramite `node:sqlite`; consulta
[Archiviazione](https://terrylinooo.github.io/shieldon.js/it/guide/storage.html)
per MySQL, PostgreSQL e le cache.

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

Una richiesta che il firewall lascia passare raggiunge il tuo listener. Una
richiesta bloccata riceve una pagina 403 (con il CAPTCHA quando è sottoposta a
sfida) o una pagina di coda 503, oppure JSON quando il client chiede JSON. Un
visitatore che risolve il CAPTCHA torna alla pagina che aveva richiesto.

Con Express o connect, usa invece il middleware, prima delle tue rotte:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Dietro una CDN o un load balancer, informa prima il firewall
(`visitors: new VisitorFactory({ trustedProxies: [...] })`, oppure
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; con `Shieldon.create()`,
la chiave `trustedProxies` di «Scegliere l'archiviazione»), altrimenti ogni visitatore
apparirà con l'indirizzo del proxy e il proxy stesso verrà bannato; consulta
[Installazione](https://terrylinooo.github.io/shieldon.js/it/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Pianifica la pulizia (`PruneExpired`, `counters.prune()`) su un solo server.

[Installazione](https://terrylinooo.github.io/shieldon.js/it/guide/installation.html)
illustra ogni passaggio nel dettaglio, e
[Framework](https://terrylinooo.github.io/shieldon.js/it/guide/frameworks.html)
mostra Express, Fastify, Koa, Hono, NestJS e Next.js.

## Scegliere l'archiviazione

Dove viene conservato tutto è una scelta della configurazione, come nel
`config/shieldon.php` del pacchetto PHP: un unico `database` per tutte le
tabelle (le regole, i log, le impostazioni, lo stato dell'edge e gli
account, la policy di autenticazione a due fattori e le sessioni del
pannello), `counters` per i conteggi dei filtri e i limiti di frequenza, e
`panel.sessions` per gli accessi al pannello. `Shieldon.create()` costruisce
ogni store a partire da essa e te li restituisce insieme ai pezzi del
Firewall e del middleware che ne hanno bisogno; nulla è globale, l'app monta
ciò che riceve. Costruire ogni store con il suo costruttore, come fanno gli
esempi precedenti, resta la strada per tutto ciò che la configurazione non
copre.

Un file SQLite, aperto dal pacchetto con `node:sqlite`:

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

Il firewall esegue `shieldon.pipeline`, un `ArrangedPipeline`: le `stages`
configurate, le fasi proprie di Shieldon che queste tralasciano
(disattivate) e i componenti creati nel pannello, nell'ordine e con gli
interruttori che la pagina Componenti delle regole del pannello memorizza.
Ogni richiesta legge le impostazioni memorizzate (e, finché un componente è
attivo, la tabella dei componenti), e le fasi vengono ricostruite solo
quando esse o i componenti attivi sono cambiati, così una modifica fatta nel
pannello, da questo processo o da qualunque altro sullo stesso database, è
in vigore dalla richiesta successiva, senza riavvio. Anche i componenti
sono conservati nel database (la tabella `components` che `migrate()` crea,
`SqlComponentRepository`); con `driver: 'memory'` tutto, componenti
compresi, appartiene solo a questo processo. Una fase disattivata non viene
mai costruita. Anche la durata di un ban temporaneo è l'impostazione
memorizzata `bans.temporary_seconds` (la pagina Impostazioni;
`firewall({ banSeconds })` la sostituisce).
Senza `stages`, la configurazione esegue l'elenco predefinito del pacchetto
PHP (`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`,
`honeypot`, `probes`, `user_agent`, `header`, `frequency`).

Una fase propria dell'app va in `stages` sotto il suo id: un'istanza, oppure
una factory chiamata solo finché la fase è attiva. Una classe di fase con un
metodo statico `describe()` comunica al pannello il suo nome, i suoi
verdetti e il suo costo senza dover essere costruita:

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

Gli stessi oggetti si possono ancora costruire a mano: un
`InspectionPipeline` di fasi che istanzi tu, dentro un `Firewall` tuo. In
quel caso il pannello si limita a descrivere quella pipeline
(`panelOptions({ pipeline })`): l'ordine e gli interruttori della pagina
Componenti delle regole non la raggiungono, e la pagina Sistema lo segnala.
`panelOptions({ pipeline })` passa al pannello i `components`, `traps` e
`routes` configurati, perché li elenchi e li esegua in prova.

La factory di un'app riceve le impostazioni e la disposizione per cui viene
costruita; l'esecuzione di prova del pannello riusa le fasi che il firewall
ha costruito invece di chiamarla di nuovo. Una factory o un'istanza sotto
l'id di una delle fasi proprie di Shieldon (`ip`, `header`...) sostituisce
il modo in cui quella fase viene costruita, e il pannello continua a
elencarla come la fase di Shieldon con quell'id.

MySQL, MariaDB e PostgreSQL funzionano sulla connessione dell'app stessa:
l'adattatore `SqlConnection` di
[Archiviazione](https://terrylinooo.github.io/shieldon.js/it/guide/storage.html#sql-stores)
sopra `mysql2` o `pg` (`driver: 'pgsql'` per PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

I contatori e le sessioni del pannello possono andare in una cache
condivisa da tutti i processi, come Redis, mentre le regole restano nel
database (una cache potrebbe espellerle). Va bene qualsiasi `Cache`: poche
righe sopra il client che l'app usa.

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

Dietro una rete edge o un load balancer, `trustedProxies` lo dice una volta
sola per il firewall e il pannello (lo `shieldon.trusted_proxies` del
pacchetto PHP): `shieldon.visitors`, la `VisitorFactory` che forniscono sia
`middleware()` sia `panelOptions()`, si fida degli intervalli pubblicati
del preset (`VisitorFactory.forEdge()`, o quelli aggiornati di
`rangesDirectory` quando li contiene) e dei `proxies`, e legge l'indirizzo
del client dall'header dell'edge. Le pagine Edge e la pagina Sistema del
pannello mostrano quel preset, quindi non contraddicono mai il firewall:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

I firewall edge che la pagina Firewall edge del pannello configura
(`edge.*` nelle impostazioni statiche o memorizzate dal pannello) vengono
aggiornati da `shieldon.runEdgeSync()`: eseguilo da un job pianificato.
Costruisce un `SyncEdge` (`shieldon.syncEdge()`) sui driver elencati da
`edge.drivers`, conserva ciò che ha fatto ogni esecuzione per le pagine
Edge, rispetta l'interruttore «Esecuzione di prova» (`edge.dry_run`) e
tiene fuori dall'edge i crawler verificati dalla fase dei crawler
attendibili finché `edge.skip_trusted_bots` è attivo, come mostra la pagina
Blocklist edge. Per «Sincronizza poco dopo ogni ban o rimozione del ban»
(`edge.sync_on_change`), passa i listener di `shieldon.edgeSyncOnChange()`
all'`EventDispatcher` a cui il firewall e le azioni (`BanIp`, `UnbanIp`,
...) inviano gli eventi: esegue una sincronizzazione qualche secondo dopo
una raffica di modifiche, in questo processo, finché l'interruttore è
attivo.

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

`database.driver: 'memory'` tiene tutto in questo processo, perso al
riavvio e non condiviso tra processi: solo per test e demo.

Uno o più server:

- `sqlite` è un solo host: un file sul suo disco locale, solo per i
  processi di quell'host (non su una condivisione di rete).
- `mysql` e `pgsql` sono condivisi da tutti i server che si connettono: le
  regole, i ban, i log, gli account e, per impostazione predefinita, i
  contatori e le sessioni. I loro contatori (`SqlCounterStore`) contano in
  modo atomico, quindi richieste concorrenti su più server non perdono mai
  un conteggio.
- I contatori e le sessioni `cache` sono condivisi da tutti i processi su
  quella cache, ma `CacheCounterStore` non è atomico: due richieste nello
  stesso istante possono essere contate una volta sola. Su un database
  MySQL o PostgreSQL condiviso i contatori `database` sono già condivisi ed
  esatti; una cache serve a togliere carico al database.
- I contatori o le sessioni `memory` sono per processo anche quando il
  database è condiviso: ogni processo conta per conto suo, e un accesso
  vale solo sul processo che lo ha effettuato.

Le chiavi della cache iniziano con `shieldon.`: due app sullo stesso Redis
hanno bisogno di un database ciascuna (`SELECT`) o dei propri
`CacheCounterStore` e `CacheSessionStore` con un `prefix`, costruiti a
mano. `migrate()` crea tutte le tabelle, comprese le tabelle `counters` e
`panel_sessions` quando quegli store sono su una cache (restano vuote). Il
`requestedBans` dell'honeypot non viene costruito da `firewall()`: passalo
nelle sue opzioni sopra `shieldon.stores.rules`.

| Chiave                                                                                         | Valori                                                       | Predefinito                                                                         |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                         | il driver della connessione, oppure `sqlite` con un `path`; altrimenti obbligatorio |
| `database.path`                                                                                | il file SQLite                                               | obbligatorio per `sqlite` (o una `connection`)                                      |
| `database.connection`                                                                          | la `SqlConnection` dell'app                                  | obbligatorio per `mysql` e `pgsql`                                                  |
| `database.prefix`                                                                              | il prefisso delle tabelle                                    | `shieldon_`                                                                         |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                                | `database` (`memory` con un database in memoria)                                    |
| `counters.cache`                                                                               | la `Cache` dell'app                                          | obbligatorio per `cache`                                                            |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | le opzioni del pannello                                      | come `PanelOptions`; senza `secretKey` niente pannello                              |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                                | come `counters.driver`                                                              |
| `panel.sessions.cache`                                                                         | la `Cache` dell'app                                          | obbligatorio per `cache`                                                            |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (o `gcp`), `azure`             | nessuno: l'indirizzo della connessione è quello del client                          |
| `trustedProxies.proxies`                                                                       | indirizzi e intervalli CIDR                                  | nessuno                                                                             |
| `trustedProxies.rangesDirectory`                                                               | dove `EdgeRanges.write()` conserva gli intervalli aggiornati | gli intervalli forniti con Shieldon                                                 |

I driver che non richiedono alcun oggetto dell'app possono anche arrivare
dall'ambiente: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`,
`SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`,
`SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`,
`SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES` e
`SHIELDON_TRUSTED_PROXY_PRESET`. Una chiave impostata dalla configurazione
prevale sulla sua variabile, e la variabile sul valore predefinito: il
codice dice ciò che deve, il deploy completa il resto. La posizione del
database conta come un'unica chiave: quando la configurazione indica un
driver, un percorso o una connessione, `SHIELDON_DB_DRIVER` non viene
letta, e `SHIELDON_DB_PATH` fornisce solo il file di un driver `sqlite` che
la configurazione indica senza percorso. Una variabile vuota, o un
`panel.secretKey` vuoto, conta come non impostata. Una configurazione
rifiutata nomina la sua chiave, e la variabile quando la colpa è sua
(`database.connection is required for driver mysql: ...`); non mostra mai
un valore che possa contenere un segreto. `console.log(shieldon)` non
mostra alcuna chiave segreta: la configurazione verificata è privata, e
`shieldon.drivers` indica quali driver sono stati scelti.

La riga di comando legge la stessa configurazione: un file JSON con le
stesse chiavi (`--config shieldon.json`), oppure le sole variabili. Legge
soltanto il database e `panel.sessions` (con le variabili `SHIELDON_DB_*` e
`SHIELDON_PANEL_SESSIONS_DRIVER`): la chiave segreta del pannello e i
contatori sono del server, quindi uno `shieldon.json` condiviso funziona in
una shell che non li ha. Le sessioni su una cache che non viene passata al
comando restano escluse; una nuova password le termina comunque, perché
ogni sessione conserva un'impronta della password con cui ha effettuato
l'accesso.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Un file JSON non può contenere una connessione, quindi per MySQL e
PostgreSQL l'app esegue il comando da un suo script, che gli fornisce la
connessione:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Pannello di amministrazione (anteprima)

Il pacchetto include il pannello di amministrazione di Shieldon 3.x: lo
stesso frontend React del pacchetto PHP, compilato e distribuito nel
pacchetto (nessuno strumento Node da eseguire per esso), servito da questo
pacchetto sotto un percorso del tuo sito, `/shieldon` per impostazione
predefinita. Questa anteprima serve la pagina di accesso, le pagine del
pannello e i suoi file compilati, l'accesso (una password, poi un codice da
un'app di autenticazione o un codice di recupero), la pagina Account
(password, autenticazione a due fattori, codici di recupero) e le pagine in
sola lettura: le pagine Dashboard, Regole, Log, Log di audit, Utenti,
Impostazioni e Sistema, le pagine Firewall edge (la configurazione di ogni
provider, un test di connessione, gli indirizzi che contiene o che sono in
attesa, e gli intervalli delle reti edge) e la pagina Componenti delle
regole (la pipeline con ciò che non va nel suo ordine, un'esecuzione di
prova di una richiesta e le sonde degli scanner con un tester dei
percorsi). I controlli di salute della pagina Sistema sono quelli dello
`shieldon:doctor` del pacchetto PHP che si applicano qui: ogni store
risponde a una lettura (gli account, le sessioni, la policy a due fattori,
le regole, i log, il log di audit e lo stato di sincronizzazione
dell'edge), lo store dei contatori conta, le credenziali memorizzate si
aprono con la chiave segreta, la pipeline del firewall si costruisce e il
suo ordine supera il controllo dell'ordine, più gli avvisi quando non c'è
ancora alcun Owner (esegui `npx shieldon admin create`), quando i contatori
sono la memoria di un solo processo o un solo file SQLite, quando
`edge.dry_run` è attivo e quando un firewall edge elencato non si è ancora
sincronizzato. La modifica di regole, impostazioni, account, componenti ed
edge dal pannello arriverà nelle prossime versioni.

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

Con Express o connect: `app.use(shieldonPanelMiddleware(panel))`, che lascia
passare ogni richiesta al di fuori del percorso del pannello. Passa al
pannello i `visitors` del firewall (una `VisitorFactory` con i tuoi proxy
attendibili) così che entrambi vedano lo stesso indirizzo del client; la
pagina Edge mostra il preset di una factory costruita da
`VisitorFactory.forEdge()` (`Shieldon.panelOptions()` fornisce quella
configurata).

La pagina Componenti delle regole mostra e organizza la pipeline del
firewall stesso: passa al pannello come `pipeline` l'`ArrangedPipeline` che
il firewall esegue (è ciò che fa `Shieldon.panelOptions()`), e l'ordine e
gli interruttori che memorizza sono in vigore dalla richiesta successiva. Le
sue fasi, i componenti (`ComponentRepository`: `SqlComponentRepository` su
un database, `InMemoryComponentRepository` in memoria), le `traps`
dell'honeypot e le `routes` sono quelli della pipeline, che usano anche la
sua esecuzione di prova e il tester delle sonde; il pannello legge allora
le impostazioni della pipeline, quindi tralascia i suoi `settings` e
`staticSettings`. Un `InspectionPipeline` costruito a mano lì viene solo
descritto: il suo ordine e i suoi interruttori non lo raggiungono, e la
pagina Sistema lo segnala; passa al pannello i `components`, `traps` e
`routes` di quella pipeline perché li elenchi e la sua esecuzione di prova
li esegua.

Il pannello ha i propri account. Il primo Owner si crea solo dalla riga di
comando, mai dal web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

La password viene chiesta due volte senza eco (`--password-stdin` la legge
invece dallo standard input, per gli script). Il comando legge anche la
configurazione di «Scegliere l'archiviazione» (`--config shieldon.json`, le
variabili `SHIELDON_DB_*`, oppure lo script dell'app con `shieldonCli()`
per MySQL e PostgreSQL), oppure un modulo il cui export predefinito sono le
opzioni del pannello, o una funzione che le restituisce: il comando usa
allora i suoi `accounts` (e `sessions`, `hasher`).
`npx shieldon admin --help` elenca tutte le operazioni e le opzioni. Le
password usano PBKDF2-HMAC-SHA256 con 600 000 iterazioni. Una nuova
password termina ogni sessione aperta con la vecchia, in qualunque store il
server tenga le sue sessioni (compresa la sua memoria): ogni sessione
conserva un'impronta dell'hash della password con cui ha effettuato
l'accesso, e il pannello la verifica a ogni richiesta.

L'accesso segue il contratto del pannello: le password errate sono limitate
per nome utente e indirizzo (5 al minuto) e per indirizzo (20), i codici
errati per account (5 al minuto da un indirizzo, 15 in 15 minuti da tutti);
una nuova password richiede quella attuale nella stessa richiesta; attivare
o disattivare l'autenticazione a due fattori e generare nuovi codici di
recupero richiedono la password (o un codice) inserita negli ultimi 15
minuti. Ogni accesso e ogni evento dell'account finisce nel log di audit,
che la pagina Log di audit elenca, così come ogni modifica fatta da
`shieldon admin` (create, password, reset-2fa), attribuita alla riga di
comando: `SqlAuditStore` lo conserva nella tabella `panel_audit` (che
`PanelSqlSchema` crea), `InMemoryAuditStore` nella memoria di questo
processo, con le 10 000 voci più recenti. L'opzione `audit` e i suoi tipi
sono sperimentali finché il log di audit del pannello non è completo:
possono cambiare in una release minor. Con `Shieldon.create()`,
`panelOptions()` fornisce ciascuno di questi store a partire dalla
configurazione, insieme all'`ArrangedPipeline` del firewall e ai suoi
`visitors`, così la pagina Edge mostra il preset di `trustedProxies`.
Le pagine parlano di questo pacchetto in tutte le 15 lingue (le
impostazioni statiche e la pipeline dell'app, i comandi `npx shieldon`,
Node.js), non del `config/shieldon.php`, del `.env` o del `php artisan` del
pacchetto PHP, con tre eccezioni che il frontend scrive nei suoi componenti
anziché nei suoi messaggi e che il contratto risolverà in una fase
successiva: finché il primo Owner non esiste, il suggerimento di
configurazione della pagina di accesso riporta
`php artisan shieldon:admin create` (esegui invece
`npx shieldon admin create`, vedi sopra); e il percorso di configurazione di
ripiego della pagina Sistema e il comando di installazione MCP della pagina
delle chiavi API (pagine o stati che questo porting non serve ancora)
citano `config/shieldon.php` e `composer require laravel/mcp`.
[PANEL.md](../PANEL.md) le elenca.
[PANEL.md](../PANEL.md) spiega come il frontend viene copiato dal
repository PHP e compilato, e in cosa questo server differisce da quello
PHP.

## Documentazione

L'[indice della documentazione](https://terrylinooo.github.io/shieldon.js/it/guide/)
descrive ogni documento.

- **Per iniziare:** [Installazione](https://terrylinooo.github.io/shieldon.js/it/guide/installation.html),
  [Come funziona](https://terrylinooo.github.io/shieldon.js/it/guide/how-it-works.html),
  [Configurazione](https://terrylinooo.github.io/shieldon.js/it/guide/configuration.html),
  [Il middleware](https://terrylinooo.github.io/shieldon.js/it/guide/middleware.html),
  [Framework](https://terrylinooo.github.io/shieldon.js/it/guide/frameworks.html).
- **Protezione:** [Componenti delle regole](https://terrylinooo.github.io/shieldon.js/it/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/it/guide/honeypot.html),
  [Sonde degli scanner](https://terrylinooo.github.io/shieldon.js/it/guide/scanner-probes.html),
  [Bannare le richieste destinate ad altri siti](https://terrylinooo.github.io/shieldon.js/it/guide/cross-site-bans.html),
  [Il cookie JavaScript](https://terrylinooo.github.io/shieldon.js/it/guide/javascript-cookie.html),
  [Driver CAPTCHA](https://terrylinooo.github.io/shieldon.js/it/guide/captcha.html).
- **Operazioni:** [Archiviazione](https://terrylinooo.github.io/shieldon.js/it/guide/storage.html),
  [Avvisi](https://terrylinooo.github.io/shieldon.js/it/guide/alerts.html),
  [Firewall edge](https://terrylinooo.github.io/shieldon.js/it/guide/edge-firewalls.html),
  [Blocco sul server con fail2ban](https://terrylinooo.github.io/shieldon.js/it/guide/fail2ban.html),
  [Esecuzione su più server](https://terrylinooo.github.io/shieldon.js/it/guide/several-servers.html),
  [Limitazioni note](https://terrylinooo.github.io/shieldon.js/it/guide/known-limitations.html).
- **Oltre le fasi integrate:** [Estensione](https://terrylinooo.github.io/shieldon.js/it/guide/extending.html).

[PORTING.md](../PORTING.md) associa ogni file PHP alla sua controparte
TypeScript ed elenca ogni differenza intenzionale rispetto a PHP.
[CHANGELOG.md](../CHANGELOG.md) elenca le modifiche per ciascuna release.

## Disponibile anche per

- [PHP](https://github.com/terrylinooo/shieldon), l'originale, con
  integrazione di prima classe per Laravel e un pannello di amministrazione
  ([documentazione](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Sviluppo

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

Il sito della documentazione si trova in `docs/`: lì `npm run docs:dev` lo
serve in locale, e `npm run docs:check -- <code>` controlla una traduzione.

## Autore

Creato da **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Italiano)](https://terryl.in/it/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licenza

MIT, vedi [LICENSE](../LICENSE).
