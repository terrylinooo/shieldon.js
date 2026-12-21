# Come funziona

[Tutta la documentazione](README.md)

Questa pagina spiega cosa fa Shieldon con una richiesta: i termini che usa,
i livelli in cui difende, la pipeline di ispezione attraversata da ogni
richiesta, i verdetti che può emettere, le regole e i filtri che li
determinano e i ban che ne seguono. Le pagine collegate da qui trattano
ciascun elemento nel dettaglio.

## Terminologia {#terms}

| Termine                                 | Significato                                                                                                                                                                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fase (_Stage_)                          | Un passaggio della pipeline di ispezione: una regola o un filtro.                                                                                                                                                                                                                     |
| Regola (_Rule_)                         | Una fase che decide in base a come appare la richiesta (indirizzo, user agent, header, percorso).                                                                                                                                                                                     |
| Filtro (_Filter_)                       | Una fase che decide in base a come si comporta il client nel tempo (i suoi conteggi).                                                                                                                                                                                                 |
| Componente (_Component_)                | Una fase costruita a partire da dati, senza codice; consulta [Componenti delle regole](rule-components.md).                                                                                                                                                                           |
| Verdetto (_Verdict_)                    | Ciò che decide una fase: allow, deny, challenge o queue.                                                                                                                                                                                                                              |
| Bloccata (_Blocked_)                    | Una richiesta che ha ricevuto qualsiasi verdetto diverso da allow.                                                                                                                                                                                                                    |
| Crawler attendibile (_Trusted crawler_) | Un crawler di un motore di ricerca (Google, Bing e altri) verificato tramite DNS.                                                                                                                                                                                                     |
| Ban temporaneo                          | Un ban che inizia quando una fase (di solito un filtro) sottopone una sfida a un visitatore; termina dopo un certo tempo oppure quando il visitatore risolve il CAPTCHA.                                                                                                              |
| Ban permanente                          | Un ban che non termina mai da solo e che un CAPTCHA non può rimuovere: un ban per escalation, un ban manuale senza scadenza o un ban richiesto da una fase senza scadenza. Questi, insieme ai ban manuali con scadenza, possono essere inviati ai [firewall edge](edge-firewalls.md). |
| Ban manuale                             | Un ban creato da un amministratore (`BanIp`), con o senza scadenza. Un CAPTCHA non può rimuoverlo.                                                                                                                                                                                    |
| Ban richiesto da una fase               | Un ban che una fase richiede quando nega l'accesso, come quello dell'honeypot: dura un giorno per impostazione predefinita, oppure non ha scadenza.                                                                                                                                   |

## Livelli {#layers}

![Livelli di Shieldon: le richieste attraversano la blocklist edge (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) che scarta i client bannati, poi un livello server opzionale con fail2ban, quindi il middleware del firewall e la pipeline di ispezione della tua app JavaScript / TypeScript (Node.js) che restituiscono allow, deny 403, challenge CAPTCHA o queue 503; i ban con scadenza restano nell'app mentre i ban permanenti (per escalation, disattivati di default) e i ban manuali vengono inviati all'edge e scritti in un log per fail2ban.](../../images/layers.svg)

Shieldon difende su più livelli. Dall'esterno verso l'interno, una richiesta
incontra:

- **Edge.** Cloudflare, AWS WAF, Google Cloud Armor o Azure WAF, davanti al
  server. I ban permanenti possono essere inviati lì, in modo che un client
  bannato venga scartato prima che costi qualcosa al server. Dietro un edge,
  Shieldon legge l'indirizzo reale del client dall'header dell'edge.
  Consulta [Firewall edge](edge-firewalls.md).
- **Server** (opzionale). fail2ban, tra l'edge e l'applicazione. Shieldon
  non modifica mai il firewall del server, ma poche righe tue possono
  scrivere ogni ban permanente in un log letto da fail2ban, così che il
  firewall del server scarti il client prima dell'esecuzione di Node.js.
  Questo è adatto a un singolo server raggiunto direttamente dai visitatori;
  dietro un edge, il server vede soltanto l'indirizzo dell'edge. Consulta
  [fail2ban](fail2ban.md).
- **Applicazione.** Shieldon viene eseguito davanti al tuo codice. Le sue
  regole decidono in base all'aspetto della richiesta, i suoi filtri in base
  al comportamento del client; un client sospetto riceve un CAPTCHA e un ban
  temporaneo, e uno che insiste può essere bannato definitivamente.

## La pipeline di ispezione {#the-inspection-pipeline}

![Come una richiesta attraversa la pipeline di ispezione: le fasi vengono eseguite in ordine, prima la regola IP e le regole salvate, poi i crawler attendibili, l'honeypot, le sonde degli scanner e le altre regole, infine i filtri; decide la prima fase che restituisce un verdetto; allow lascia passare la richiesta all'app, deny risponde 403, challenge mostra un CAPTCHA e avvia un ban temporaneo, queue risponde 503; una richiesta non decisa da alcuna fase viene consentita.](../../images/pipeline.svg)

Ogni richiesta diventa un `Visitor` (IP, user agent, header, sessione,
metodo, percorso), costruito da una `VisitorFactory`. Il `Firewall` lo fa
passare attraverso la `InspectionPipeline`: le fasi che le fornisci, in
ordine. La prima fase che restituisce un verdetto decide; un visitatore che
supera ogni fase viene consentito.

L'ordine fornito da Shieldon (`BuiltinStages.CLASSES`, l'ordine della
configurazione predefinita del pacchetto PHP):

| Fase                 | In base a cosa decide                                                             |
| -------------------- | --------------------------------------------------------------------------------- |
| `IpRule`             | Le liste degli IP consentiti e negati.                                            |
| `RuleListRule`       | Le autorizzazioni e i ban salvati nello store delle regole.                       |
| `TrustedBotRule`     | Crawler attendibili: motori di ricerca, verificati tramite DNS.                   |
| `HoneypotRule`       | Una richiesta verso un [URL esca](honeypot.md).                                   |
| `ProbeRule`          | Un percorso provato dagli [scanner di vulnerabilità](scanner-probes.md).          |
| `UserAgentRule`      | Lo user agent.                                                                    |
| `HeaderRule`         | Gli header della richiesta.                                                       |
| `RdnsRule`           | Il nome DNS inverso del client.                                                   |
| `FrequencyFilter`    | Quante richieste ha inviato il client.                                            |
| `CookieFilter`       | Se il client ha eseguito lo script del [cookie JavaScript](javascript-cookie.md). |
| `RefererFilter`      | Richieste prive di `Referer`.                                                     |
| `MultiSessionFilter` | Sessioni per client.                                                              |
| `SessionLimitFilter` | Visitatori online contemporaneamente.                                             |

Inserisci solo le fasi che ti servono: una fase che lasci fuori non costa
nulla. Mantieni le regole prima dei filtri: un IP consentito o un crawler
attendibile salta tutte le fasi successive alla propria regola. `OrderJudge`
controlla un ordine e indica cosa non va (un filtro sopra la lista dei
consentiti, le regole salvate escluse mentre i ban temporanei sono
attivi, ...); consulta
[Componenti delle regole](rule-components.md#the-order-check). Una richiesta
su cui nessuna fase decide ottiene `Verdict.undecided()`, cioè
un'autorizzazione: verifica un verdetto con `isAllowed()` o con la sua
`action`, mai confrontandolo con `Verdict.allow()`.

## Verdetti {#verdicts}

| Verdetto  | Cosa riceve il visitatore dal middleware                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| allow     | La tua applicazione.                                                                                                                                         |
| deny      | Una pagina di rifiuto 403.                                                                                                                                   |
| challenge | Una pagina 403 con un [CAPTCHA](captcha.md). Risolverlo rimuove il ban temporaneo del visitatore, azzera i suoi conteggi e lo rimanda alla pagina richiesta. |
| queue     | Una pagina 503 che informa che il sito è occupato (il limite di utenti online).                                                                              |

I client che chiedono JSON (il primo tipo del loro `Accept` è JSON) ricevono
invece `{"message", "action"}`, con `retry_after` e un header `Retry-After`
quando il blocco termina, oppure una `position` in coda. `Retry-After` viene
inviato volutamente anche con le pagine 403: un ban temporaneo termina, ed è
l'header che i client già leggono per «riprova più tardi».

I codici di motivazione interni (come `minutely_limit`) non vengono mai
mostrati a meno che non passi `showReason: true` al middleware: utile per
l'assistenza, ma rivela a uno scraper quale limite ha raggiunto. Il dettaglio
del verdetto non viene mai mostrato. I testi delle pagine possono essere
tradotti; consulta
[Configurazione](configuration.md#pages-and-translations).

## Regole {#rules}

Le **regole** decidono in base all'aspetto della richiesta:

- `IpRule`: indirizzi IPv4 e IPv6 e intervalli CIDR. Vince la lista dei
  consentiti; `denyAll` nega chiunque non sia consentito.
- `RuleListRule`: le autorizzazioni e i ban nello store delle regole
  (autorizzazioni e ban manuali, ban temporanei, i ban richiesti dalle fasi)
  e l'escalation.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook e Twitter, più
  qualsiasi crawler aggiunto da te, verificati tramite DNS inverso e diretto.
  Un crawler attendibile viene consentito; gli impostori che usano il suo
  user agent vengono negati. Ogni esito viene ricordato per indirizzo e i
  nuovi indirizzi vengono verificati entro un budget di lookup per client e
  complessivo (`lookupsPerClient`, `lookupsTotal`), così un'ondata di finti
  crawler non può tenere occupato il resolver.
- `HoneypotRule`: banna un client che richiede un URL esca; consulta
  [Honeypot](honeypot.md).
- `ProbeRule`: nega i percorsi provati dagli scanner di vulnerabilità,
  come `/.env` o `/wp-login.php`, e banna un client che continua a provare;
  consulta [Sonde degli scanner](scanner-probes.md).
- `UserAgentRule`: frammenti di user agent da negare e, facoltativamente,
  uno user agent vuoto.
- `HeaderRule`: valori di header da negare e header inviati da ogni
  browser che una richiesta deve possedere.
- `RdnsRule`: nega gli hostname sotto i domini elencati e,
  facoltativamente, i client privi di hostname o il cui hostname non risolve
  all'indietro. Esegue una ricerca DNS a ogni richiesta (messa in cache per
  indirizzo) senza budget di lookup, quindi usala solo dietro qualcosa che
  limiti tali richieste, come una CDN o un rate limit sul proxy.

[Configurazione](configuration.md#the-stages) elenca le opzioni di ciascuna
fase.

## Filtri {#filters}

I **filtri** contano ciò che fa ciascun client nel `CounterStore` e
sottopongono una sfida al client che supera un limite:

- `FrequencyFilter`: richieste al secondo, minuto, ora e giorno; ogni limite
  che lasci fuori (o imposti a `null`) è disattivato. I valori predefiniti
  del pacchetto PHP sono 5, 60, 1.000 e 5.000.
- `CookieFilter`: un cookie impostato tramite JavaScript; consulta
  [Il cookie JavaScript](javascript-cookie.md).
- `RefererFilter`: richieste prive di `Referer`.
- `MultiSessionFilter`: sessioni distinte per client. Richiede l'opzione
  `sessionId` del middleware.
- `SessionLimitFilter`: visitatori online contemporaneamente. Invece di una
  sfida, un visitatore oltre il limite viene messo in coda (un 503). I
  visitatori sono contati per sessione, quindi un bot che scarta il cookie
  di sessione occupa un nuovo posto a ogni richiesta: mantieni il filtro di
  frequenza davanti.

Un client è un indirizzo IPv4 o un `/64` IPv6 (`ipv6Prefix`). Ogni processo
che serve richieste deve condividere lo store dei contatori; consulta
[Esecuzione su più server](several-servers.md).

## Ban {#bans}

- **Ban temporanei.** Con `TemporaryBans` passato al `Firewall`, un
  visitatore sfidato da una fase viene bannato per i suoi `seconds` (3.600,
  un'ora) e vede il CAPTCHA a ogni richiesta finché non lo risolve o il ban
  scade. Senza di esso, la sfida dura solo quanto la finestra che è scattata.
- **Escalation** (disattivata di default). `RuleListRule` con una
  `Escalation` banna definitivamente un visitatore bannato che continua a
  inviare richieste in rapida successione: `attempts` (10) richieste,
  ciascuna al massimo `within` (5) secondi dopo la precedente; una pausa più
  lunga di `resetAfter` (1.800) secondi fa ripartire il conteggio. Costa una
  scrittura sullo store delle regole per ogni richiesta proveniente da un
  visitatore bannato. Attivala con cautela: un ban permanente non scade mai e
  anche gli utenti reali possono farlo scattare (chi ricarica la pagina di
  sfida, una single-page app che invia più richieste per vista, molti utenti
  dietro un unico IP condiviso, crawler dei social media che recuperano un
  link più volte).
- **Ban manuali** creati con `BanIp`; consulta
  [Configurazione](configuration.md#actions). Un CAPTCHA non può rimuoverli.
- **Ban richiesti da una fase.** L'[honeypot](honeypot.md) e le
  [sonde degli scanner](scanner-probes.md) chiedono al `Firewall` di bannare
  il client, per un giorno di default; fornisci un `RequestedBans` per
  salvarli. Anche una [tua fase personalizzata](extending.md#asking-for-a-ban)
  può chiederlo.

I ban vengono letti da `RuleListRule`: senza di essa, i ban temporanei
vengono salvati ma nulla agisce su di essi. I ban permanenti possono essere
inviati ai [firewall edge](edge-firewalls.md) e a [fail2ban](fail2ban.md).

## Eventi {#events}

Fornisci al `Firewall` e alle azioni un `EventDispatcher` per sapere cosa
fanno: `IpBanned`, `BanEscalated` e `VisitorBlocked` dal firewall,
`CaptchaPassed` da `ResolveChallenge` e gli eventi delle
[azioni](configuration.md#actions). Gli [avvisi](alerts.md) sono listener di
questi eventi, così come il log per [fail2ban](fail2ban.md).

## Vedi anche {#see-also}

- [Componenti delle regole](rule-components.md): il controllo dell'ordine e
  le fasi costruite a partire da dati.
- [Configurazione](configuration.md): ogni opzione di regole, filtri e ban.
- [Limitazioni note](known-limitations.md).
