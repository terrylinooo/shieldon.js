# Esecuzione su più server

[Tutta la documentazione](README.md)

Shieldon funziona allo stesso modo in un solo processo e in più processi:
un cluster, PM2, più container o più server dietro un load balancer,
purché condividano lo stato descritto sotto. Questa pagina elenca dove
risiede ciascuno stato, cosa va condiviso, cosa si rompe quando non lo è
e come eseguire i job pianificati e considerare attendibili i proxy tra
più server.

Un singolo processo non ha bisogno di nulla di tutto ciò: lì funzionano
gli store in memoria e SQLite.

## In breve {#in-short}

Ogni processo che serve richieste deve condividere un unico store delle
regole e un unico store dei contatori, e i driver CAPTCHA self-hosted
richiedono lo stesso segreto in ciascuno. Altrimenti ogni processo conta
per conto proprio, e un client che distribuisce le sue richieste tra di
essi resta sotto i limiti. Esegui la pulizia, i riepiloghi degli avvisi e
la sincronizzazione edge da un unico job pianificato, non nel percorso
delle richieste.

## Dove risiede ciascuno stato {#what-state-lives-where}

| Stato                                                                                                                                                                                                                                                                                                           | Dove                                                                            | Condiviso tramite                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Regole (ban, autorizzazioni, ban temporanei e i relativi tentativi di escalation)                                                                                                                                                                                                                               | il `RuleRepository`: `SqlRuleRepository`, tabella `shieldon_rules`              | il database                                                             |
| Log                                                                                                                                                                                                                                                                                                             | il `LogRepository`: `SqlLogRepository`, tabella `shieldon_logs`                 | il database                                                             |
| Impostazioni a runtime, ordine e interruttori della pipeline                                                                                                                                                                                                                                                    | il `SettingsRepository`: `SqlSettingsRepository`, tabella `shieldon_settings`   | il database; una tua cache di queste va aggiornata su `SettingsUpdated` |
| Stato della sincronizzazione edge (ultima esecuzione, voci presenti)                                                                                                                                                                                                                                            | l'`EdgeStateRepository`: `SqlEdgeStateRepository`                               | il database                                                             |
| Contatori dei filtri (frequenza, cookie, referer, multi-sessione), le sonde contate prima di un ban, i pool del limite di sessioni, i token CAPTCHA usati, il limite di errori del puzzle a scorrimento, il limite del modulo di sfida, i budget di lookup dei crawler attendibili, la limitazione degli avvisi | il `CounterStore`: `SqlCounterStore`, oppure `CacheCounterStore` su una `Cache` | il database, oppure una cache raggiungibile da ogni processo            |
| Risposte DNS per le regole dei crawler attendibili e del DNS inverso                                                                                                                                                                                                                                            | la `Cache` di `CachedResolver`                                                  | non serve nulla: una cache per processo si limita a ripetere il lookup  |
| Token CAPTCHA                                                                                                                                                                                                                                                                                                   | il modulo del visitatore, firmato con il segreto del driver                     | lo stesso segreto in ogni processo                                      |
| Copie ridimensionate degli sfondi del puzzle a scorrimento                                                                                                                                                                                                                                                      | il processo, e `cacheDirectory` sul disco di ciascun server                     | non serve nulla: ogni processo decodifica un'immagine una sola volta    |
| File delle trappole dell'honeypot                                                                                                                                                                                                                                                                               | il percorso del `TrapFile`                                                      | il deploy: ogni server riceve lo stesso file                            |

I CAPTCHA a immagine, proof of work e a scorrimento non conservano nulla in una
sessione: i loro token sono firmati per l'IP del visitatore e contrassegnati
come usati nello store dei contatori, quindi un token emesso da un
processo viene accettato da un altro solo se entrambi hanno lo stesso
segreto e lo stesso store dei contatori. Anche il limite di errori del
puzzle a scorrimento risiede nello store dei contatori. reCAPTCHA e Turnstile vengono
verificati presso il provider.

## Cosa va condiviso {#what-must-be-shared}

- **Un unico store delle regole** per tutti i processi: gli store SQL
  su un solo database. Crea le tabelle una volta per deploy
  (`SqlSchema.create()` è idempotente).
- **Un unico store dei contatori** per tutti i processi:
  `SqlCounterStore` sullo stesso database (atomico), oppure
  `CacheCounterStore` su una cache raggiungibile da ogni processo:
  `FileCache` in una directory condivisa dai processi di uno stesso host,
  oppure un tuo adattatore su Redis o Memcached tra più host.
- **I `counters` del middleware.** Il rate limit del modulo di
  sfida viene contato nello store proprio del middleware, che resta
  interno al processo a meno che tu non passi lo store condiviso come
  `counters`.
- **Lo stesso segreto CAPTCHA** in ogni processo (e lo stesso store dei
  contatori, vedi sopra).
- **L'id di sessione.** I filtri di sessione (`MultiSessionFilter`,
  `SessionLimitFilter`) contano in base all'id di sessione fornito dal
  `sessionId` del middleware, mai in base al contenuto della sessione. Ogni
  processo deve leggere lo stesso id dal cookie del visitatore; serve
  lo store dei contatori condiviso, non uno store di sessioni condiviso
  né sessioni sticky.

## Cosa si rompe quando non lo è {#what-breaks-when-it-is-not}

- **Contatori nella memoria di ciascun processo** (`InMemoryCounterStore`,
  `MapCache`). Ogni processo conta per conto proprio. Un attaccante che
  distribuisce le richieste su N processi invia N volte il limite prima che
  un filtro scatti; un token CAPTCHA già usato in un processo viene
  accettato di nuovo in un altro, e ogni processo consuma il proprio budget
  di lookup dei crawler attendibili.
- **Regole nella memoria di ciascun processo** (`InMemoryRuleRepository`).
  Un ban applicato in un processo è sconosciuto agli altri.
- **`node:sqlite` condiviso da più processi.** Le sue chiamate sono
  sincrone, quindi mentre un'istruzione attende il lock di un altro
  processo, l'intero event loop attende con essa; consulta
  [Archiviazione](storage.md). Usa un `timeout` breve e WAL, oppure MySQL
  o PostgreSQL.
- **Un segreto CAPTCHA diverso in ogni processo.** Un token firmato in un
  processo viene rifiutato in un altro.

## Pianificazione {#scheduling}

Esegui i job che agiscono sugli store condivisi o su un provider una
sola volta per cluster: da cron su un solo server, oppure sotto un tuo
lock.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- La sincronizzazione edge (`EdgeSync.run()`, [Firewall edge](edge-firewalls.md))
  ogni cinque minuti, una sola esecuzione alla volta per lista.
- Gli intervalli edge aggiornati (`EdgeRanges.write()`) sono file sul disco
  locale: aggiornali su ogni server, oppure tieni la directory su uno
  storage condiviso.

## Proxy attendibili dietro un load balancer e un edge {#trusted-proxies-behind-a-load-balancer-and-an-edge}

L'indirizzo del client deve sopravvivere a ogni passaggio:

- **Solo un load balancer.** Elenca i suoi indirizzi o la sua subnet:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Un edge (Cloudflare, CloudFront, Google, Azure Front Door) davanti a un
  load balancer.** Costruisci i visitatori per l'edge ed elenca la subnet
  del load balancer come `proxies`:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Shieldon allora considera attendibili gli intervalli dell'edge e il tuo
  load balancer, e percorre `X-Forwarded-For` da destra oltre entrambi.
  Consulta [Firewall edge](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Rendi i server raggiungibili solo attraverso il load balancer, altrimenti
  un client può connettersi direttamente e indicare negli header qualsiasi
  indirizzo voglia.
- Elenca gli indirizzi dei server, del load balancer e del gateway NAT nel
  `neverBlock` della sincronizzazione edge e nella lista degli IP
  consentiti, in modo che non vengano mai inviati all'edge né bannati.

## Vedi anche {#see-also}

- [Archiviazione](storage.md).
- [Installazione](installation.md).
