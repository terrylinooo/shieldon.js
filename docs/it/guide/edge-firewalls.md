# Firewall edge

[Tutta la documentazione](README.md)

Shieldon decide chi viene bannato; un firewall edge (Cloudflare, AWS WAF,
Google Cloud Armor, Azure WAF) può bloccare quei client prima che
raggiungano il server. Questa pagina illustra cosa viene inviato e cosa
non lo viene mai, la configurazione della sincronizzazione,
configurazione e limiti di ogni provider, e come leggere il vero
indirizzo del client dietro un edge.

- [Cosa viene inviato](#what-is-pushed)
- [Cosa non viene mai inviato](#what-is-never-pushed)
- [Come funziona la sincronizzazione](#how-the-sync-works)
- [Configurazione](#setting-it-up)
- [Provider](#providers)
- [Il vero IP del client dietro un edge](#the-real-client-ip-behind-an-edge)

## Cosa viene inviato {#what-is-pushed}

- **Ban permanenti e ban manuali**: ogni ban manuale (con o senza
  scadenza), i ban temporanei convertiti in permanenti tramite
  escalation e i ban definitivi richiesti da una fase (quelli
  dell'[honeypot](honeypot.md) e delle [sonde degli scanner](scanner-probes.md)).
  Un ban con scadenza richiesto da una fase non viene inviato: farebbe
  ruotare continuamente la lista edge e potrebbe spingere i ban manuali
  oltre il limite massimo.
- **I ban temporanei restano nell'applicazione.** Il firewall sottopone a
  sfida quei visitatori e risolvere il CAPTCHA rimuove il ban, cosa
  che un client bloccato sull'edge non potrebbe mai fare.
- **Prima i ban manuali, poi i più recenti, fino a un limite massimo**
  (`maxEntries`, 1.000), così i ban automatici non prendono mai il posto
  di un ban manuale. I ban più vecchi oltre il limite restano nel
  firewall, che continua a negarli. Mantieni il limite entro il
  massimo consentito dal provider (vedi ogni [provider](#providers)).

`DesiredBlocklist.pushes(rule)` è proprio questo controllo, per una
singola regola salvata.

## Cosa non viene mai inviato {#what-is-never-pushed}

Una voce non viene mai inviata quando condivide qualsiasi indirizzo con:

- un intervallo a uso speciale: privato, loopback, link-local, CGNAT,
  documentazione, benchmarking, multicast e spazio riservato;
- `neverBlock`: indirizzi e intervalli elencati da te, come gli
  indirizzi del server stesso, i suoi load balancer e l'ufficio;
- `allowed`: la lista di indirizzi IP consentiti usata dal tuo `IpRule`;
- un crawler verificato da `TrustedBotRule`, quando passi `isTrustedBot`.

## Come funziona la sincronizzazione {#how-the-sync-works}

Ogni esecuzione legge la lista del provider, la confronta con i ban che
dovrebbero esserci e applica la differenza, così i ban revocati e
scaduti escono dalla lista, mentre un'esecuzione fallita, un disservizio
del provider o una modifica manuale vengono corretti dall'esecuzione
successiva. Shieldon rimuove tutto ciò che non ha inserito lui stesso,
quindi **dedica a Shieldon una lista tutta sua**, bloccata da una sola
regola WAF. Un provider non disponibile non rallenta mai una richiesta:
nulla di tutto ciò viene eseguito nel percorso della richiesta. Non serve
alcun SDK cloud: i driver chiamano le API REST dei provider tramite il
`fetch` globale.

## Configurazione {#setting-it-up}

Esegui la sincronizzazione da cron, per esempio ogni cinque minuti, con
la stessa configurazione e lo stesso store delle regole del tuo server:

<!-- test/plain-node-edge.test.ts runs this example. -->

```ts
import { DesiredBlocklist, EdgeProviders, EdgeSafety, EdgeSync, FetchEdgeHttp } from 'shieldon';

const http = new FetchEdgeHttp({ timeout: 10_000 });

const sync = new EdgeSync(
  new DesiredBlocklist(rules, {
    // Never pushed: your own servers and load balancers, and the list IpRule allows.
    safety: new EdgeSafety({ neverBlock: ['198.51.100.10', '2001:db8::10'], allowed: config.ipAllow }),
    maxEntries: 5000, // the most recent bans first; keep it within your plan's list limit
  }),
  await EdgeProviders.fromSettings(http, {
    cloudflare_api_token: process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] ?? null,
    cloudflare_account_id: process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] ?? null,
    cloudflare_list_id: process.env['SHIELDON_CLOUDFLARE_LIST_ID'] ?? null,
  }),
);

// node shieldon-edge.js --dry-run shows the difference and changes nothing.
for (const result of (await sync.run(process.argv.includes('--dry-run'))).values()) {
  console.log(result.summary());
}
```

- Le chiavi di impostazione degli altri provider seguono lo stesso
  schema, `aws_*`, `google_*` e `azure_*`, e sono elencate in
  [Provider](#providers). Un provider con tutte le impostazioni vuote
  viene escluso in silenzio; uno impostato ma malformato o incompleto
  viene escluso e segnalato (sullo standard error, oppure al terzo
  argomento di `fromSettings()`, una callback `report`), indicando
  l'impostazione errata, e gli altri continuano a sincronizzarsi.
- Eseguila prima con `--dry-run`: verifica le credenziali e i permessi e
  mostra cosa cambierebbe una sincronizzazione, senza modificare nulla.
- `run()` non viene mai rifiutata: il risultato di ogni provider indica
  cosa è cambiato e, in caso di errore, il perché, con le credenziali
  oscurate.
- Esegui una sola sincronizzazione alla volta per lista: da un solo
  server, oppure sotto un tuo lock.
- `SyncEdge` esegue la sincronizzazione e conserva ciò che ha fatto ogni
  esecuzione in un `EdgeStateRepository` (`SqlEdgeStateRepository`), per
  una tua dashboard. `KeepOffEdge` aggiunge indirizzi all'impostazione a
  runtime `edge.never_block`, così la sincronizzazione successiva li
  rimuove.
- Passa `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` a
  `EdgeSafety` per tenere fuori dalla lista anche i crawler verificati
  dal tuo `TrustedBotRule`.

## Provider {#providers}

I nomi dei provider sono `cloudflare`, `aws`, `google` e `azure`.
Ciascuna sezione indica la configurazione con i privilegi minimi, le
impostazioni e i limiti entro cui mantenere `maxEntries`.

### Cloudflare {#cloudflare}

Una **IP list** a livello di account, utilizzata da una **WAF custom rule**
su ogni zona che deve bloccare i client.

1. Crea una custom list di tipo IP nell'account (Manage Account >
   Configurations > Lists), per esempio `shieldon_bans`. Non usarla per
   nient'altro: la sincronizzazione rimuove tutto ciò che non vi ha
   inserito.
2. Aggiungi una WAF custom rule alla zona, espressione
   `ip.src in $shieldon_bans`, azione Block
   ([uso delle liste nelle espressioni](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Crea un token API con il solo permesso **Account Filter Lists Edit**
   per quell'account
   ([permessi degli endpoint items](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Imposta `cloudflare_api_token`, `cloudflare_account_id` e
   `cloudflare_list_id` (32 caratteri esadecimali ciascuno per gli ID;
   l'ID della lista si trova nell'URL della lista nella dashboard oppure
   tramite `GET /accounts/{account_id}/rules/lists`).

Limiti ([custom lists](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[disponibilità](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- Una IP list accetta indirizzi e intervalli IPv4 da /8 a /32 e
  indirizzi e intervalli IPv6 da /12 a /128; quelli più ampi vengono
  rifiutati.
- Voci complessive tra tutte le custom list: 10.000 su Free, Pro e
  Business, 500.000 su Enterprise; una sola custom list su Free. Imposta
  `maxEntries` al di sotto del limite del tuo piano meno quanto occupano
  le altre liste.
- Al massimo 1.000.000 di modifiche di voci e al massimo 30.000 richieste
  API che modificano voci in 12 ore. Ogni batch corrisponde a una
  richiesta, quindi mantieni grande la dimensione del batch: con il
  valore predefinito di 1000 e un'esecuzione ogni cinque minuti nessuno
  dei due limiti è vicino.
- Cloudflare non documenta alcun massimo di voci per richiesta; la
  dimensione del batch (`batchSize` di `CloudflareIpList`, 1000 per
  impostazione predefinita, al massimo 10.000) è una scelta del driver
  stesso.

### AWS WAF {#aws-waf}

Due **IP set**, uno `IPV4` e uno `IPV6` (un IP set contiene una sola
versione di indirizzo), ciascuno richiamato da una IP set reference
statement in una regola Block della web ACL. Un solo driver gestisce
entrambi; forniscigli un solo set e i ban dell'altra versione verranno
esclusi come non supportati.

1. Crea gli IP set nella Region della web ACL (per CloudFront, scope
   `CLOUDFRONT` in `us-east-1`), per esempio `shieldon-v4` (IPv4) e
   `shieldon-v6` (IPv6), vuoti. Non usarli per nient'altro.
2. Aggiungi una regola alla web ACL: corrispondenza "IP set" su ciascun
   set, azione Block (oppure una sola regola con una condizione OR su
   entrambi).
3. Crea un'identità IAM per la sincronizzazione con questa sola policy (i
   due ARN si trovano nella pagina di ciascun IP set):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["wafv2:GetIPSet", "wafv2:UpdateIPSet"],
         "Resource": [
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v4/a1b2c3d4-...",
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v6/a1b2c3d4-..."
         ]
       }
     ]
   }
   ```

   Con `aws_scope` `CLOUDFRONT` i set sono globali, quindi i loro ARN
   sono `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([azioni, risorse e chiavi di condizione per AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Imposta `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` con `aws_ipv4_set_id`, `aws_ipv6_set_name` con
   `aws_ipv6_set_id` e `aws_scope` (`REGIONAL`, predefinito, oppure
   `CLOUDFRONT`). Con credenziali temporanee, imposta anche
   `aws_session_token`; tali credenziali scadono, quindi ciò che esegue
   la sincronizzazione deve aggiornarle.

Sono supportate le Region commerciali e GovCloud (`us-gov-*`)
([endpoint AWS WAF](https://docs.aws.amazon.com/general/latest/gr/waf.html));
Cina (`cn-*`) e Region isolate (`*-iso*-*`) vengono rifiutate come
errore di impostazione di `aws_region`. Gli indirizzi escono in notazione
CIDR (`192.0.2.44/32`).

Limiti ([quote AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10.000 indirizzi in notazione CIDR per IP set (fisso; il driver rifiuta
di scriverne di più, quindi mantieni `maxEntries` entro 10.000 per
versione); 100 IP set per account e Region per impostazione predefinita;
una chiamata al secondo a un'azione Update e cinque al secondo a
un'azione Get, per account e Region, entro cui la dimensione del batch di
10.000 (valore predefinito e massimo) mantiene ampiamente ogni
esecuzione.

### Google Cloud Armor {#google-cloud-armor}

Una regola di policy di sicurezza Cloud Armor contiene solo dieci
intervalli ([quote](https://docs.cloud.google.com/armor/quotas)), quindi
i ban vengono inviati ad **address group** di Network Security
richiamati da un'unica regola deny. Un gruppo è IPv4 o IPv6, fissato alla
creazione così come la sua capacità
([panoramica](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
quindi il driver ne gestisce due, uno per versione (uno dei due può
essere omesso). Gli address group richiedono **Cloud Armor Enterprise** e
funzionano solo con policy di sicurezza di backend globali. Il driver
esegue l'autenticazione con la chiave del service account tramite
`node:crypto`.

Configurazione ([configurare gli address group](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Abilita la Network Security API (`networksecurity.googleapis.com`).
2. Crea i gruppi, ad esempio:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Aggiungi una regola deny alla policy di sicurezza di backend, con
   espressione
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Crea un service account e una relativa chiave JSON, e assegnagli sul
   progetto un ruolo personalizzato con i soli permessi
   `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update` e
   `networksecurity.operations.get` (i permessi indicati dai riferimenti
   di [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   e [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems),
   oltre alla lettura delle operazioni avviate). Funziona anche il ruolo
   predefinito Compute Network Admin, ma concede molto di più.
5. Imposta `google_credentials` (la chiave JSON stessa, oppure il
   percorso del file che la contiene, leggibile solo dalla
   sincronizzazione), `google_ipv4_group` e/o `google_ipv6_group`, e
   facoltativamente `google_project_id` (per impostazione predefinita il
   `project_id` della chiave) e `google_location` (`global`).

Limiti ([quote](https://docs.cloud.google.com/armor/quotas)): un gruppo
contiene fino alla capacità impostata alla creazione, al massimo 150.000
intervalli IPv4 o 50.000 intervalli IPv6; una chiamata modifica al massimo
50.000 intervalli IPv4 o 20.000 IPv6, quindi la dimensione del batch
(1000 per impostazione predefinita) è al massimo 20.000. La capacità di
tutti i gruppi con ambito di progetto conta anche rispetto a una quota
per progetto e per organizzazione, in cui un intervallo IPv6 vale tre
volte. Mantieni `maxEntries` entro la capacità dei gruppi; oltre tale
limite Google rifiuta la modifica e il risultato lo segnala.

### Azure WAF {#azure-waf}

Regole personalizzate con una condizione `IPMatch` in una policy WAF di
**Front Door** o **Application Gateway**. Il driver possiede le regole
chiamate `{prefix}1`, `{prefix}2`, ... (`ShieldonBans1`, ... per
impostazione predefinita) con le priorità a partire da
`azure_first_priority` in su (da 90 a 99 per impostazione predefinita),
e lascia invariata ogni altra regola e impostazione letta dalla policy.
Una regola contiene al massimo 600 intervalli, quindi i ban vengono
suddivisi su tante regole quante ne servono, fino a `azure_max_rules`
(10 per impostazione predefinita).

1. Crea (o scegli) la policy WAF associata all'endpoint Front Door o
   all'Application Gateway. Mantieni libere le priorità da
   `azure_first_priority` a `azure_first_priority + azure_max_rules - 1`:
   la sincronizzazione rifiuta di essere eseguita finché un'altra regola
   ne occupa una.
2. Registra un'app in Entra ID, crea un client secret per essa e assegna
   al suo service principal, sulla sola policy, un ruolo personalizzato
   con:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     e `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     e `/write`
     ([permessi di rete](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Imposta `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, predefinito, oppure
   `application_gateway`), e facoltativamente `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable` e `azure_ipv6` (vedi sotto).

L'indirizzo confrontato da una regola:

- Front Door dispone di `SocketAddr`, l'indirizzo che si è connesso a
  Front Door, e `RemoteAddr`, l'indirizzo originale del client, di
  solito ricavato da `X-Forwarded-For`, che il client può scrivere
  ([regole di restrizione IP](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  Il driver usa `SocketAddr` per impostazione predefinita, un valore che
  un client bannato non può modificare. `azure_match_variable` deve
  coincidere con l'header da cui Shieldon legge l'IP del client: con
  `SocketAddr`, leggi `X-Azure-SocketIP`, mai `X-Azure-ClientIP`,
  altrimenti Shieldon banna un indirizzo scritto dal client e la regola
  edge ne confronta un altro. `TrustedEdge.Azure` legge
  `X-Azure-SocketIP`. Imposta `RemoteAddr` solo quando davanti a Front
  Door si trova un proxy attendibile e Shieldon legge l'indirizzo
  inoltrato da quest'ultimo.
- Le regole di Application Gateway confrontano `RemoteAddr`, l'indirizzo
  della connessione, e il suo `IPMatch` accetta solo IPv4
  ([regole personalizzate](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  i ban IPv6 vengono esclusi come non supportati.
- La documentazione di riferimento di Front Door non indica se `IPMatch`
  accetti IPv6, quindi i ban IPv6 vengono esclusi anche lì a meno che
  non sia impostato `azure_ipv6`; provalo sulla tua policy prima di
  impostarlo, poiché una scrittura rifiutata ferma anche i ban IPv4.

Limiti ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 regole personalizzate per policy su entrambi, condivise con le tue
regole; 600 intervalli IP per regola personalizzata (Front Door classic) o
per condizione di corrispondenza (Front Door Standard e Premium); 540
intervalli IP per condizione di corrispondenza su Application Gateway,
600 con CRS 3.2 o DRS. `azure_values_per_rule` è 600 su Front Door e 540
su Application Gateway per impostazione predefinita (al massimo 600), e
le priorità di Application Gateway vanno da 1 a 100. Il driver rifiuta
di scrivere più di `azure_max_rules × azure_values_per_rule` voci
(6.000 o 5.400 per impostazione predefinita); mantieni `maxEntries` entro
questo valore.

## Il vero IP del client dietro un edge {#the-real-client-ip-behind-an-edge}

Dietro un edge, la connessione proviene dall'edge stesso: ogni ban
cadrebbe sull'indirizzo dell'edge. Costruisci i visitatori con
`VisitorFactory.forEdge(edge, { proxies: [...] })` e passalo al
middleware come `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Shieldon legge quindi il client dall'header dell'edge solo quando la
connessione proviene dagli intervalli pubblicati dall'edge (o dai
`proxies` elencati da te), scorrendo `X-Forwarded-For` da destra. Un edge
alla volta: gli edge inviano header diversi.

| Edge                     | Header                                                       | Intervalli attendibili                                                  | Fonti                                                                                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                           | Gli intervalli IP di Cloudflare                                         | [HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [IP list API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                          |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                            | I server di CloudFront rivolti all'origine (`CLOUDFRONT_ORIGIN_FACING`) | [Custom origin behaviour](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [sintassi ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                         |
| `TrustedEdge.Google`     | `X-Forwarded-For`, meno l'indirizzo del load balancer stesso | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`                 | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                     |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                           | Il service tag `AzureFrontDoor.Backend`                                 | [Front Door headers](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [origin security](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [download service tags](https://www.microsoft.com/download/details.aspx?id=56519) |

- Il load balancer di Google accoda `client, load-balancer` a
  `X-Forwarded-For`, quindi la factory salta una voce dopo ogni hop
  proveniente dagli intervalli di Google, e solo in quel caso; un tuo
  reverse proxy davanti a Node.js non sposta il client.
- `X-Azure-SocketIP` è l'indirizzo confrontato dalle regole `SocketAddr`
  di Front Door; `X-Azure-ClientIP`, scrivibile dal client, non viene
  mai letto.
- Un AWS Application Load Balancer non dispone di intervalli pubblicati:
  aggiungi le sue sottoreti a `proxies`. Dietro CloudFront e un ALB, la
  factory si fida di entrambi.
- Gli intervalli sono inclusi in Shieldon con la relativa data di
  pubblicazione. Google documenta i propri intervalli solo in testo,
  quindi cambiano con una nuova release di Shieldon; quelli di Cloudflare
  e di AWS possono essere aggiornati (vedi sotto).

Per usare intervalli più recenti di quelli inclusi, scarica la lista del
provider da un job pianificato, settimanalmente, su ogni server (o in una
directory che condividono), e caricala all'avvio del server:

```ts
import { EdgeRanges, TrustedEdge, VisitorFactory } from 'shieldon';

const directory = '/var/lib/myapp/edge-ranges';

// Weekly, from a scheduled job:
const source = EdgeRanges.SOURCES[TrustedEdge.Cloudflare] ?? '';
const ranges = EdgeRanges.parse(TrustedEdge.Cloudflare, await (await fetch(source)).text());
await EdgeRanges.write(TrustedEdge.Cloudflare, ranges, new Date().toISOString().slice(0, 10), source, directory);

// At start-up: the refreshed file when it can be read, the shipped ranges otherwise.
const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare, {
  ranges: await EdgeRanges.load(TrustedEdge.Cloudflare, directory),
});
```

Il file di Azure cambia indirizzo ogni settimana, quindi scaricalo a mano
da `EdgeRanges.AZURE_DOWNLOAD` e passane il contenuto a `parse()`.
`EdgeRanges.toArray()` e `fromArray()` conservano gli intervalli in un
tuo store anziché in file.

Questo riguarda solo il `Visitor` di Shieldon: `trust proxy` e `req.ip`
di Express non vengono toccati, quindi configurali anche per il resto
dell'applicazione. Con un load balancer tra l'edge e Node.js, consulta
[Esecuzione su più server](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## Vedi anche {#see-also}

- [fail2ban](fail2ban.md): blocco su un singolo server raggiunto
  direttamente, senza un edge.
- [Configurazione](configuration.md#run-time-settings): la configurazione
  edge come impostazioni a runtime, con le credenziali sigillate.
