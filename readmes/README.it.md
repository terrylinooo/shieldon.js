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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), altrimenti ogni visitatore
apparirà con l'indirizzo del proxy e il proxy stesso verrà bannato; consulta
[Installazione](https://terrylinooo.github.io/shieldon.js/it/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Pianifica la pulizia (`PruneExpired`, `counters.prune()`) su un solo server.

[Installazione](https://terrylinooo.github.io/shieldon.js/it/guide/installation.html)
illustra ogni passaggio nel dettaglio, e
[Framework](https://terrylinooo.github.io/shieldon.js/it/guide/frameworks.html)
mostra Express, Fastify, Koa, Hono, NestJS e Next.js.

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
```

Il sito della documentazione si trova in `docs/`: lì `npm run docs:dev` lo
serve in locale, e `npm run docs:check -- <code>` controlla una traduzione.

## Autore

Creato da **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Italiano)](https://terryl.in/it/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licenza

MIT, vedi [LICENSE](../LICENSE).
