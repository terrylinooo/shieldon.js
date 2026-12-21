# Configurazione

[Tutta la documentazione](README.md)

Shieldon non ha un file di configurazione: costruisci ogni fase, store e
azione con le sue opzioni, nel codice, una sola volta all'avvio. Questa
pagina elenca le opzioni di ciascuna fase, indica quali impostazioni possono
cambiare a runtime e come sovrapporle alla tua configurazione
statica, descrive le azioni che bannano, consentono e azzerano, e tratta le
pagine mostrate ai visitatori e le loro traduzioni. Le opzioni del middleware
si trovano in [Il middleware](middleware.md#options).

## Le fasi {#the-stages}

Ogni fase riceve le proprie opzioni come oggetto. Ogni opzione ha un valore
predefinito, quindi `{}` (o niente) funziona, a parte gli store e i resolver
di cui una fase ha bisogno.

| Fase                 | Costruita con                                            | Opzioni (valori predefiniti)                                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: indirizzi e intervalli CIDR (nessuno); `denyAll`: nega chiunque non sia consentito (`false`).                                                                                                 |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Una `Escalation` per attivare l'escalation (nessuna): `attempts` (10), `within` (5), `resetAfter` (1.800).                                                                                                     |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` per nessun limite), `rememberVerified` (3.600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86.400; `null` per un ban definitivo), `crawlers` (nessuno), `banCrossSite` (`false`). Consulta [Honeypot](honeypot.md).                                                                         |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86.400; `null` per un ban definitivo), `banAfter` (3), `banWindow` (600), `crawlers` (nessuno), `banCrossSite` (`false`), `routes` (nessuna). Consulta [Sonde degli scanner](scanner-probes.md). |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: frammenti di user agent (nessuno); `denyEmpty` (`false`).                                                                                                                                              |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: un nome di header associato a uno o più frammenti (nessuno); `require`: header che ogni richiesta deve inviare (nessuno).                                                                              |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: domini (nessuno); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                        |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (ciascuno disattivato se omesso o `null`); `ipv6Prefix` (64).                                                                                                    |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3.600), `ipv6Prefix` (64). Consulta [Il cookie JavaScript](javascript-cookie.md).                                                                       |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                             |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                              |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1.000), `period` (300 secondi online dopo l'ultima richiesta), `ipv6Prefix` (64).                                                                                                                     |

Il resolver di `TrustedBotRule` e `RdnsRule` è un `HostnameResolver`:
`new CachedResolver(new SystemResolver(), cache)` esegue le ricerche DNS
tramite `node:dns` con un timeout e mette in cache le risposte in qualsiasi
`Cache`. Il `Firewall` accetta `temporaryBans`
(`new TemporaryBans(rules, clock, 3600)`), `requestedBans`
(`new RequestedBans(rules, clock, { counters })`), `events` e `clock`.
Un'opzione fuori intervallo lancia `InvalidArgumentError` quando la fase
viene costruita, così un errore di battitura fallisce all'avvio anziché
durante una richiesta.

## Impostazioni a runtime {#run-time-settings}

Il pannello di amministrazione del pacchetto PHP modifica alcune opzioni
senza un deploy. Il pannello fa parte dell'integrazione con Laravel e non è
stato portato, ma ciò che richiama sì: le impostazioni, il loro schema e le
azioni. Costruisci su di essi la tua schermata di amministrazione, la tua CLI
o la tua API.

`Settings.resolve(staticConfig, stored, schema)` sovrappone le impostazioni
salvate (un `SettingsRepository`) alla tua configurazione statica, annidate
per segmento della chiave, e tipizza ogni chiave nota allo schema: una
stringa d'ambiente come `"60"` diventa `60`, `"false"` diventa `false`. Un
valore non adatto alla sua impostazione viene rifiutato con un
`InvalidSettingError` che nomina l'impostazione (`error.key`), anziché essere
ignorato, così uno store modificato a mano non indebolisce mai il firewall in
silenzio.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` elenca le chiavi che un amministratore può
  modificare (le liste IP, i limiti dei filtri, i ban, i ban dell'honeypot e
  delle sonde, il nome del driver CAPTCHA, le pagine, la conservazione dei
  log, i tipi di avviso, la configurazione edge e l'ordine della pipeline).
  Tutto ciò che nomina una classe, una connessione o un file resta statico
  di proposito. Aggiungi le tue; consulta
  [Estensione](extending.md#your-own-settings).
- `UpdateSettings` controlla l'intero risultato prima di scrivere qualsiasi
  cosa (un intervallo con un tipo errato, finestre di escalation invertite)
  e lo passa alla tua callback `check` per ciò che solo la tua app può
  stabilire. Quando un valore viene rifiutato, nulla viene scritto né
  annunciato.
- Le impostazioni alimentano le tue fasi: leggile quando costruisci le fasi
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`)
  e ricostruisci la pipeline quando `SettingsUpdated` segnala che sono
  cambiate.
- **Credenziali.** I segreti dei provider edge
  (`edge.providers.cloudflare.api_token`, ...) possono essere salvati,
  sigillati da un `SecretBox` che passi a `UpdateSettings` come `secrets`;
  senza di esso vengono rifiutati. `await settings.secret(key, box)` ne apre
  uno in un `Secret`. Un `SecretBox` è composto da due metodi, `seal()` e
  `open()`, per esempio AES-256-GCM con `node:crypto` e una chiave presa dal
  tuo gestore di segreti; un `open()` che non riesce ad autenticare un valore
  lancia `UnreadableSecretError.sealedElsewhere()`, il cui messaggio nomina
  l'impostazione, mai il valore.

## Azioni {#actions}

Ogni azione è una classe con un unico metodo `run()`, che riceve gli store
e, facoltativamente, un `EventDispatcher` che viene informato di ciò che ha
fatto:

| Azione             | Cosa fa                                                                                                            | Evento            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ | ----------------- |
| `BanIp`            | Banna un indirizzo, per `seconds` o definitivamente. Un CAPTCHA non può rimuoverlo. Sostituisce un'autorizzazione. | `IpBanned`        |
| `UnbanIp`          | Rimuove il ban di un indirizzo, temporaneo o permanente; lascia intatta un'autorizzazione.                         | `IpUnbanned`      |
| `AllowIp`          | Consente un indirizzo, per `seconds` o definitivamente: salta ogni fase successiva a `RuleListRule`.               | `IpAllowed`       |
| `RevokeAllow`      | Revoca l'autorizzazione di un indirizzo; lascia intatto un ban.                                                    | `AllowRevoked`    |
| `ResetCounters`    | Azzera i conteggi dei filtri di un indirizzo, come fa un CAPTCHA risolto.                                          | `CountersReset`   |
| `PruneExpired`     | Elimina le regole scadute e i log più vecchi del periodo di conservazione. Un job pianificato.                     | `ExpiredPruned`   |
| `ResolveChallenge` | Verifica la risposta di un visitatore sottoposto a sfida (la richiama il middleware).                              | `CaptchaPassed`   |
| `UpdateSettings`   | Salva le impostazioni a runtime, verificate rispetto allo schema.                                                  | `SettingsUpdated` |
| `ArrangePipeline`  | Salva un nuovo ordine delle fasi, rifiutato quando `OrderJudge` trova un errore.                                   | `SettingsUpdated` |
| `KeepOffEdge`      | Aggiunge indirizzi all'impostazione `edge.never_block`, così la successiva sincronizzazione edge li rimuove.       | `SettingsUpdated` |
| `SyncEdge`         | Invia i ban permanenti ai firewall edge e registra l'esecuzione.                                                   | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Un indirizzo viene accettato in qualsiasi grafia e salvato in forma canonica
(`2001:DB8::1` come `2001:db8::1`); un indirizzo non valido, o una durata
fuori dall'intervallo tra un secondo e cento anni, viene rifiutato con
`InvalidArgumentError`.

## Pagine e traduzioni {#pages-and-translations}

Le pagine di sfida, di rifiuto e di coda sono HTML semplice generato dal
middleware, in inglese per impostazione predefinita. Traducile con le
opzioni del middleware:

- `locale`: la lingua delle pagine e del CAPTCHA (un valore, oppure
  `(req, res) => value` per ogni richiesta), inserita in `<html lang>`. Una
  lingua scritta da destra a sinistra (arabo, ebraico, persiano, ...) imposta
  anche `dir="rtl"`.
- `texts`: i testi delle pagine, con le chiavi di `PAGE_TEXTS`
  (`challenge.heading`, `rejection.message`, `queue.position`, ...); una
  chiave che lasci fuori mantiene il testo inglese.
- `captchaTexts`: i testi dei driver CAPTCHA (`image.label`,
  `pow.working`, `slider.hint`, ...; consulta `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` aggiunge un link per le persone bloccate per errore: un URL
`http(s)` o `mailto`, oppure un percorso. `showReason: true` aggiunge il
codice di motivazione, come `minutely_limit`, alle pagine e al JSON;
consulta [Verdetti](how-it-works.md#verdicts). Per pagine tue, chiama
direttamente il `Firewall` e rispondi al suo verdetto; consulta
[Il middleware](middleware.md#answering-the-verdict-yourself).

## Vedi anche {#see-also}

- [Installazione](installation.md).
- [Il middleware](middleware.md): le opzioni del middleware.
- [Estensione](extending.md#your-own-settings): impostazioni personalizzate.
