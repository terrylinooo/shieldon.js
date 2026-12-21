# Sonde degli scanner

[Tutta la documentazione](README.md)

Gli scanner di vulnerabilità provano gli stessi percorsi su ogni sito:
`/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, il nome di una web shell. La fase
`ProbeRule` nega queste richieste e banna un client che continua a
provare. Questa pagina spiega il ban, il catalogo dei percorsi, come
scegliere i gruppi e scrivere i pattern, perché le tue rotte vincono sempre
e come la fase vede le richieste a cui nessuna rotta risponde.

## Cosa fa {#what-it-does}

`ProbeRule` nega una richiesta verso il percorso di una sonda, con qualsiasi
metodo, con la motivazione `scan_probe`, e banna il client per
`banSeconds` (un giorno; `null` per sempre, il che lo invia anche ai
[firewall edge](edge-firewalls.md)) non appena ha effettuato `banAfter`
richieste di questo tipo entro `banWindow` secondi (3 entro 10 minuti per
impostazione predefinita). Ogni sonda viene negata in ogni caso: il
conteggio risparmia solo una persona che ha seguito un link obsoleto,
mentre uno scanner ne prova decine.

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- La fase richiede il ban; il `RequestedBans` del `Firewall` lo salva e
  conta le sonde nello store dei contatori che gli fornisci. Senza
  `counters` la prima sonda comporta il ban; senza `requestedBans` non
  viene bannato nessuno.
- Il conteggio è conservato nello store dei contatori, quindi è condiviso
  tra i tuoi processi e server quando lo è lo store.
- Un client IPv6 viene contato in base alla sua rete (`ipv6Prefix` di
  `RequestedBans`, /64 per impostazione predefinita), come fa il filtro di
  frequenza; ogni indirizzo intercettato dal conteggio viene bannato.
- Il ban viene segnalato tramite [avviso](alerts.md) come `probe_ban`, che
  non rientra tra i tipi di avviso predefiniti, poiché le sonde sono il
  rumore di fondo di qualsiasi sito pubblico.

## Il catalogo {#the-catalogue}

I percorsi sono suddivisi in gruppi, conservati in `DefaultCatalogue.GROUPS`
e aggiornati insieme al pacchetto:

| Gruppo         | Esempi                                                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, a qualsiasi profondità                        |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (non `wp-content/uploads`)           |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` a qualsiasi profondità; `/pma/`, `/adminer/` dalla radice                                                |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                              |
| `cms`          | Percorsi di Drupal, Joomla, Magento, TYPO3 e di altri CMS                                                                               |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; `/actuator/` dalla radice                                      |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                                    |
| `backups`      | `*.sql` e i relativi archivi, `backup.zip`, `site.tar.gz`, `*.php.bak` e altre copie degli editor; `/backup/`, `/backups/` dalla radice |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                        |
| `devices`      | Percorsi di router, gateway VPN, Exchange, Tomcat, WebLogic e Solr                                                                      |
| `php_files`    | qualsiasi URL `.php`, `.asp`, `.aspx` o `.jsp`; disattivato per impostazione predefinita, per un'applicazione che non ne serve nessuno  |

Un pattern che è una parola comune (`backups`, `adminer`, `actuator`)
corrisponde solo dalla radice, quindi `/settings/backups` resta tuo.

## Scegliere gruppi e pattern {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` comprende tutti i gruppi tranne quelli in
  `DefaultCatalogue.OFF` (`php_files`). Passa invece i nomi da escludere,
  come sopra. Costruisci a partire da esso anziché copiare le liste, così
  un aggiornamento porta con sé i percorsi adottati dagli scanner nel
  frattempo.
- Un'applicazione Node.js non serve file `.php`, quindi spesso vale la pena
  attivare `php_files`: `DefaultCatalogue.groups([])` mantiene tutti i
  gruppi.
- Aggiungi all'oggetto gruppi personalizzati, prima o dopo quelli del
  catalogo: vengono provati in ordine e una corrispondenza indica il suo
  gruppo.
- Il secondo argomento di `ProbeCatalogue` elenca le eccezioni: percorsi
  che non sono mai sonde, come quelli che il tuo sito serve senza
  l'applicazione, o che serviva in passato (un sito migrato da WordPress
  conserva vecchi link a `/wp-content/...`).

Per sapere cosa dice il catalogo di un percorso, chiediglielo:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Scrivere un pattern {#writing-a-pattern}

Un pattern si scrive come quelli del catalogo, senza espressioni regolari:

| Pattern         | Corrisponde a                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `/wp-login.php` | Quel percorso, dalla radice.                                                                                             |
| `/wp-admin/`    | Una `/` finale: il percorso e tutto ciò che sta sotto.                                                                   |
| `/*.sql`        | `*` indica qualsiasi carattere all'interno di un segmento.                                                               |
| `**/.env`       | Un primo segmento `**` corrisponde a qualsiasi profondità: `/.env`, `/api/.env` e `/laravel/core/.env` allo stesso modo. |

Maiuscole e minuscole vengono ignorate. Un pattern richiede almeno 3
caratteri oltre a `*` e `/`, e al massimo 8 asterischi, così nessuno può
catturare ogni percorso. Un pattern non può terminare un segmento con un
punto, che nessun percorso confrontato conserva. Un pattern non valido
lancia `InvalidProbePatternError` quando viene costruito il catalogo.

I percorsi vengono confrontati decodificati e risolti, con `\` letto come
`/`, ogni segmento troncato a un byte NUL e privo di punti e spazi finali,
quindi `/%2eenv`, `//.env`, `/x/../.env`, `/.ENV` e `/.env.` sono tutti
`/.env`.

## Una rotta della tua applicazione vince sempre {#a-route-of-your-app-always-wins}

Un percorso servito dalla tua applicazione non è mai una sonda, qualunque
cosa dicano i pattern: un'applicazione che serve `/info.php` lo mantiene.
Indica alla fase quali percorsi sono tuoi con `routes`, un `AppRoutes`: un
unico metodo, `answering(visitor)`, che indica quale parte
dell'applicazione risponde al percorso del visitatore, oppure restituisce
`null`.

- `StaticAppRoutes` accetta la lista dei percorsi serviti dalla tua
  applicazione, scritti come pattern (`'/info.php'`, `'/admin/'`,
  `'**/status.json'`).
- Sopra un tuo router, implementa `answering()` a partire dal meccanismo di
  corrispondenza del router. Deve rispondere subito (la fase decide in
  memoria) e non lanciare mai eccezioni: un percorso che non sa collocare
  non appartiene all'applicazione.
- Una rotta catch-all (il fallback di una single-page app,
  `app.get('*')`) risponde a ogni percorso, quindi non deve contare:
  restituisci `null` per essa, altrimenti una catch-all lascerebbe passare
  ogni sonda.

## Raggiungere le sonde a cui nessuna rotta risponde {#reaching-the-probes-no-route-answers}

![Come una sonda di uno scanner raggiunge il firewall: il middleware viene eseguito prima del router a ogni richiesta, quindi un percorso a cui non risponde alcuna rotta, uno preso da una catch-all e uno servito da una tua rotta raggiungono tutti la fase delle sonde degli scanner; una sonda viene negata con un 403 registrato come scan_probe e il client viene bannato alla terza sonda entro 10 minuti, mentre un percorso servito dalla tua applicazione (AppRoutes) arriva al tuo handler.](../../images/probes.svg)

La maggior parte delle sonde non corrisponde ad alcuna rotta della tua
applicazione. Il middleware di Shieldon viene eseguito prima del router, a
ogni richiesta, quindi le vede comunque: mettilo per primo, prima delle
rotte, dei file statici e del gestore 404. Una richiesta che il firewall
non vede mai non può essere negata: una pagina messa in cache davanti
all'applicazione (una CDN, un file statico servito dal web server) non
raggiunge mai Node.js, e lo stesso vale per una sonda a cui risponde
direttamente il web server.

## Richieste che non comportano il ban {#hits-that-do-not-ban}

Il resto funziona come per l'[honeypot](honeypot.md#hits-that-do-not-ban):

- Un indirizzo interno viene negato ma mai bannato.
- Un ban manuale resta invariato.
- Un client che dichiara lo user agent di un crawler attendibile senza
  essere verificato viene bannato al massimo per 10 minuti, quando passi
  `crawlers`.
- La richiesta di un browser effettuata per un altro sito (un `<img>` sulla
  pagina di qualcuno che punta a `/.env`) viene negata ma non bannata, a
  meno che tu non passi `banCrossSite: true`; consulta
  [Bannare le richieste destinate ad altri siti](cross-site-bans.md) per
  sapere cosa intercetta l'opzione e cosa no.

Mantieni la fase sotto la regola IP, le regole salvate e i crawler
attendibili; consenti i tuoi scanner di sicurezza prima di puntarli verso
il sito.

## Vedi anche {#see-also}

- [Honeypot](honeypot.md).
- [Bannare le richieste destinate ad altri siti](cross-site-bans.md).
- [Componenti delle regole](rule-components.md): il controllo
  dell'ordine.
