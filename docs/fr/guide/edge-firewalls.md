# Pare-feu en périphérie

[Toute la documentation](README.md)

Shieldon décide qui est banni ; un pare-feu en périphérie (Cloudflare, AWS WAF,
Google Cloud Armor, Azure WAF) peut bloquer ces clients avant qu'ils
n'atteignent le serveur. Cette page explique ce qui est poussé et ce qui ne
l'est jamais, la mise en place de la synchronisation, la configuration et les
limites de chaque fournisseur, ainsi que la lecture de l'adresse réelle du
client derrière une périphérie.

- [Ce qui est poussé](#what-is-pushed)
- [Ce qui n'est jamais poussé](#what-is-never-pushed)
- [Fonctionnement de la synchronisation](#how-the-sync-works)
- [Mise en place](#setting-it-up)
- [Fournisseurs](#providers)
- [L'adresse IP réelle du client derrière une périphérie](#the-real-client-ip-behind-an-edge)

## Ce qui est poussé {#what-is-pushed}

- **Bannissements permanents et bannissements manuels** : tout bannissement
  manuel (avec ou sans expiration), les bannissements temporaires escaladés en
  bannissements permanents, et les bannissements définitifs demandés par une
  étape (ceux du [pot de miel](honeypot.md) ou des
  [sondes de scanners](scanner-probes.md)). Un bannissement demandé par une
  étape avec une durée d'expiration n'est pas poussé : il provoquerait un
  va-et-vient dans la liste en périphérie et risquerait de pousser les
  bannissements manuels au-delà du plafond.
- **Les bannissements temporaires restent dans l'application.** Le pare-feu
  soumet ces visiteurs à un défi, et la résolution du CAPTCHA lève le
  bannissement, ce qu'un client bloqué à la périphérie ne pourrait jamais faire.
- **Les bannissements manuels d'abord, puis les plus récents, jusqu'à un
  plafond** (`maxEntries`, 1 000), afin que les bannissements automatiques ne
  prennent jamais la place d'un bannissement manuel. Les bannissements plus
  anciens au-delà du plafond restent dans le pare-feu, qui continue de les
  refuser. Gardez ce plafond dans les limites du fournisseur (voir chaque
  [fournisseur](#providers)).

`DesiredBlocklist.pushes(rule)` effectue ce test pour une règle enregistrée.

## Ce qui n'est jamais poussé {#what-is-never-pushed}

Une entrée n'est jamais poussée lorsqu'elle partage une adresse quelconque avec :

- une plage à usage spécial : espace privé, boucle locale (loopback), lien
  local, CGNAT, documentation, benchmarking, multicast et réservé ;
- `neverBlock` : les adresses et plages que vous listez, comme les adresses du
  serveur lui-même, ses répartiteurs de charge et le bureau ;
- `allowed` : la liste d'autorisation IP qu'utilise votre `IpRule` ;
- un robot d'indexation vérifié par `TrustedBotRule`, lorsque vous passez
  `isTrustedBot`.

## Fonctionnement de la synchronisation {#how-the-sync-works}

Chaque exécution lit la liste du fournisseur, la compare aux bannissements qui
devraient s'y trouver et applique la différence, de sorte que les bannissements
levés et expirés quittent la liste, et qu'une exécution échouée, une panne chez
le fournisseur ou une modification manuelle soient corrigées à l'exécution
suivante. Shieldon supprime tout ce qu'il n'y a pas placé lui-même, donc
**donnez à Shieldon une liste dédiée**, bloquée par une règle WAF. Un
fournisseur indisponible ne ralentit jamais une requête : rien ici ne s'exécute
sur le chemin des requêtes. Aucun SDK cloud n'est nécessaire : les pilotes
appellent les API REST des fournisseurs via le `fetch` global.

## Mise en place {#setting-it-up}

Exécutez la synchronisation depuis cron, par exemple toutes les cinq minutes,
avec la même configuration et le même magasin de règles que votre serveur :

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

- Les clés de paramètres des autres fournisseurs suivent le même modèle,
  `aws_*`, `google_*` et `azure_*`, et sont listées dans
  [Fournisseurs](#providers). Un fournisseur dont tous les paramètres sont vides
  est écarté silencieusement ; un fournisseur configuré mais mal formé ou
  incomplet est écarté et signalé (sur la sortie d'erreur standard, ou au
  troisième argument de `fromSettings()`, une fonction de rappel `report`), en nommant le
  paramètre en cause, et les autres se synchronisent quand même.
- Exécutez-la d'abord avec `--dry-run` : cela valide les identifiants et les
  permissions, et montre ce qu'une synchronisation modifierait, sans rien
  modifier.
- `run()` n'est jamais rejeté : le résultat de chaque fournisseur indique ce
  qui a changé et, en cas d'échec, pourquoi, avec les identifiants masqués.
- N'exécutez qu'une synchronisation à la fois par liste : depuis un seul
  serveur, ou sous un verrou qui vous est propre.
- `SyncEdge` exécute la synchronisation et conserve ce que chaque exécution a
  fait dans un `EdgeStateRepository` (`SqlEdgeStateRepository`), pour un
  tableau de bord de votre cru. `KeepOffEdge` ajoute des adresses au paramètre
  d'exécution `edge.never_block`, afin que la synchronisation suivante les
  retire.
- Passez `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` à `EdgeSafety`
  pour tenir également hors de la liste les robots d'indexation vérifiés par
  votre `TrustedBotRule`.

## Fournisseurs {#providers}

Les noms des fournisseurs sont `cloudflare`, `aws`, `google` et `azure`. Chaque
section indique la configuration avec le moindre privilège, les paramètres et
les limites dans lesquelles maintenir `maxEntries`.

### Cloudflare {#cloudflare}

Une **liste IP** au niveau du compte, utilisée par une **règle personnalisée
WAF** sur chaque zone devant bloquer les clients.

1. Créez une liste personnalisée de type IP dans le compte (Manage Account >
   Configurations > Lists), par exemple `shieldon_bans`. Ne l'utilisez pour
   rien d'autre : la synchronisation supprime tout ce qu'elle n'y a pas mis.
2. Ajoutez une règle personnalisée WAF à la zone, expression
   `ip.src in $shieldon_bans`, action Block
   ([utiliser les listes dans les expressions](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Créez un jeton d'API avec l'unique permission **Account Filter Lists Edit**
   pour ce compte
   ([permissions des points de terminaison d'éléments](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Définissez `cloudflare_api_token`, `cloudflare_account_id` et
   `cloudflare_list_id` (32 caractères hexadécimaux chacun pour les
   identifiants ; l'identifiant de la liste figure dans l'URL de la liste dans
   le tableau de bord, ou via `GET /accounts/{account_id}/rules/lists`).

Limites ([listes personnalisées](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[disponibilité](https://developers.cloudflare.com/waf/tools/lists/#availability),
[API Lists](https://developers.cloudflare.com/waf/tools/lists/lists-api/)) :

- Une liste IP accepte des adresses et plages IPv4 de /8 à /32 et des adresses
  et plages IPv6 de /12 à /128 ; les plages plus larges sont refusées.
- Éléments sur l'ensemble des listes personnalisées : 10 000 en Free, Pro et
  Business, 500 000 en Enterprise ; une seule liste personnalisée en Free.
  Définissez `maxEntries` en dessous de la limite de votre offre diminuée de ce
  que contiennent vos autres listes.
- Au plus 1 000 000 modifications d'éléments, et au plus 30 000 requêtes API
  modifiant des éléments, par période de 12 heures. Chaque lot correspond à une
  requête, gardez donc une taille de lot élevée : avec la valeur par défaut de
  1000 et une exécution toutes les cinq minutes, aucune des deux limites n'est
  approchée.
- Cloudflare ne documente aucun maximum d'éléments par requête ; la taille de
  lot (`batchSize` de `CloudflareIpList`, 1000 par défaut, au plus 10 000) est
  un choix propre au pilote.

### AWS WAF {#aws-waf}

Deux **IP sets**, un `IPV4` et un `IPV6` (un IP set ne contient qu'une seule
version d'adresse), chacun référencé par une instruction de référence d'IP set
dans une règle Block de l'ACL web. Un seul pilote maintient les deux ; ne lui
donnez qu'un seul ensemble et les bannissements de l'autre version seront
écartés comme non pris en charge.

1. Créez les IP sets dans la Région de l'ACL web (pour CloudFront, portée
   `CLOUDFRONT` dans `us-east-1`), par exemple `shieldon-v4` (IPv4) et
   `shieldon-v6` (IPv6), vides. Ne les utilisez pour rien d'autre.
2. Ajoutez une règle à l'ACL web : correspondance « IP set » sur chaque
   ensemble, action Block (ou une seule règle avec une instruction OR sur les
   deux).
3. Créez une identité IAM pour la synchronisation avec uniquement cette
   politique (les deux ARN figurent sur la page de chaque IP set) :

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

   Avec `aws_scope` défini sur `CLOUDFRONT`, les ensembles sont globaux, leurs
   ARN s'écrivent donc
   `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([actions, ressources et clés de condition pour AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Définissez `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` avec `aws_ipv4_set_id`, `aws_ipv6_set_name` avec
   `aws_ipv6_set_id`, et `aws_scope` (`REGIONAL`, par défaut, ou
   `CLOUDFRONT`). Avec des identifiants temporaires, ajoutez aussi
   `aws_session_token` ; ils expirent, donc ce qui exécute la synchronisation
   doit les renouveler.

Les Régions commerciales et GovCloud (`us-gov-*`) sont prises en charge
([points de terminaison AWS WAF](https://docs.aws.amazon.com/general/latest/gr/waf.html)) ;
les Régions Chine (`cn-*`) et isolées (`*-iso*-*`) sont refusées en tant
qu'erreur du paramètre `aws_region`. Les adresses sortent en notation CIDR
(`192.0.2.44/32`).

Limites ([quotas AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)) :
10 000 adresses en notation CIDR par IP set (fixe ; le pilote refuse d'en
écrire davantage, gardez donc `maxEntries` dans la limite de 10 000 par
version) ; 100 IP sets par compte et Région par défaut ; un appel par seconde
vers une action Update et cinq par seconde vers une action Get, par compte et
Région, ce que la taille de lot de 10 000 (par défaut et maximum) respecte
largement à chaque exécution.

### Google Cloud Armor {#google-cloud-armor}

Une règle de politique de sécurité Cloud Armor ne contient que dix plages
([quotas](https://docs.cloud.google.com/armor/quotas)), les bannissements vont
donc dans des **groupes d'adresses** Network Security référencés par une règle
deny. Un groupe est IPv4 ou IPv6, fixé à la création, tout comme sa capacité
([aperçu](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
le pilote en gère donc deux, un par version (l'un ou l'autre peut être omis).
Les groupes d'adresses nécessitent **Cloud Armor Enterprise** et fonctionnent
uniquement avec des politiques de sécurité backend globales. Le pilote
s'authentifie avec la clé du compte de service via `node:crypto`.

Configuration ([configurer les groupes d'adresses](https://docs.cloud.google.com/armor/docs/address-groups-using)) :

1. Activez l'API Network Security (`networksecurity.googleapis.com`).
2. Créez les groupes, par exemple :

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Ajoutez une règle deny à la politique de sécurité backend, expression
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Créez un compte de service et une clé JSON pour celui-ci, puis accordez-lui,
   sur le projet, un rôle personnalisé disposant uniquement de
   `networksecurity.addressGroups.get`, `networksecurity.addressGroups.update`
   et `networksecurity.operations.get` (les permissions mentionnées par les
   références
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   et [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems),
   ainsi que la lecture des opérations qu'elles lancent). Le rôle prédéfini
   Compute Network Admin fonctionne aussi, mais accorde bien plus de droits.
5. Définissez `google_credentials` (la clé JSON elle-même, ou le chemin du
   fichier la contenant, lisible uniquement par la synchronisation),
   `google_ipv4_group` et/ou `google_ipv6_group`, et éventuellement
   `google_project_id` (le `project_id` de la clé par défaut) et
   `google_location` (`global`).

Limites ([quotas](https://docs.cloud.google.com/armor/quotas)) : un groupe
contient jusqu'à la capacité définie à sa création, au plus 150 000 plages IPv4
ou 50 000 plages IPv6 ; un appel modifie au plus 50 000 plages IPv4 ou 20 000
plages IPv6, la taille de lot (1000 par défaut) est donc d'au plus 20 000. La
capacité de tous les groupes au niveau du projet est également décomptée d'un
quota par projet et par organisation, une plage IPv6 comptant triple. Maintenez
`maxEntries` dans la capacité des groupes ; au-delà, Google refuse la
modification et le résultat l'indique.

### Azure WAF {#azure-waf}

Des règles personnalisées avec une condition `IPMatch` dans une politique WAF
**Front Door** ou **Application Gateway**. Le pilote possède les règles nommées
`{prefix}1`, `{prefix}2`, ... (`ShieldonBans1`, ... par défaut) avec les
priorités à partir de `azure_first_priority` (90 à 99 par défaut), et laisse
intacts toutes les autres règles et tous les autres paramètres de la politique
tels qu'il les lit. Une règle contient au plus 600 plages, les bannissements
sont donc répartis sur autant de règles que nécessaire, jusqu'à
`azure_max_rules` (10 par défaut).

1. Créez (ou choisissez) la politique WAF associée au point de terminaison
   Front Door ou à l'Application Gateway. Laissez libres les priorités
   `azure_first_priority` à `azure_first_priority + azure_max_rules - 1` : la
   synchronisation refuse de s'exécuter si une autre règle occupe l'une
   d'elles.
2. Enregistrez une application dans Entra ID, créez un secret client pour
   elle, et attribuez à son principal de service, sur la politique uniquement,
   un rôle personnalisé avec :
   - Front Door : `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     et `/write` ;
   - Application Gateway : `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     et `/write`
     ([permissions réseau](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Définissez `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, par défaut, ou
   `application_gateway`), et éventuellement `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable` et `azure_ipv6` (ci-dessous).

L'adresse comparée par une règle :

- Front Door dispose de `SocketAddr`, l'adresse qui s'est connectée à Front
  Door, et de `RemoteAddr`, l'adresse client d'origine, provenant généralement
  de `X-Forwarded-For`, que le client peut écrire
  ([règles de restriction IP](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  Le pilote utilise `SocketAddr` par défaut, qu'un client banni ne peut pas
  modifier. `azure_match_variable` doit correspondre à l'en-tête dans lequel
  Shieldon lit l'IP du client : avec `SocketAddr`, lisez `X-Azure-SocketIP`,
  jamais `X-Azure-ClientIP`, sinon Shieldon bannirait une adresse écrite par le
  client tandis que la règle en périphérie en comparerait une autre.
  `TrustedEdge.Azure` lit `X-Azure-SocketIP`. Définissez `RemoteAddr`
  uniquement lorsqu'un proxy de confiance se trouve devant Front Door et que
  Shieldon lit l'adresse qu'il transmet.
- Les règles Application Gateway comparent `RemoteAddr`, l'adresse de la
  connexion, et leur `IPMatch` n'accepte que l'IPv4
  ([règles personnalisées](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview)) ;
  les bannissements IPv6 sont écartés comme non pris en charge.
- La documentation Front Door ne précise pas si `IPMatch` accepte l'IPv6, les
  bannissements IPv6 y sont donc également écartés à moins que `azure_ipv6` ne
  soit activé ; testez-le sur votre politique avant de l'activer, car une
  écriture refusée bloque également les bannissements IPv4.

Limites ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)) :
100 règles personnalisées par politique pour les deux, partagées avec vos
propres règles ; 600 plages IP par règle personnalisée (Front Door classique)
ou par condition de correspondance (Front Door Standard et Premium) ; 540
plages IP par condition de correspondance sur Application Gateway, 600 avec
CRS 3.2 ou DRS. `azure_values_per_rule` vaut 600 sur Front Door et 540 sur
Application Gateway par défaut (au plus 600), et les priorités Application
Gateway vont de 1 à 100. Le pilote refuse d'écrire plus de
`azure_max_rules × azure_values_per_rule` entrées (6 000 ou 5 400 par
défaut) ; maintenez `maxEntries` dans cette limite.

## L'adresse IP réelle du client derrière une périphérie {#the-real-client-ip-behind-an-edge}

Derrière une périphérie, la connexion provient de la périphérie : chaque
bannissement tomberait sur l'adresse de celle-ci. Construisez la fabrique de
visiteurs avec `VisitorFactory.forEdge(edge, { proxies: [...] })` et transmettez-la au
middleware via `visitors` :

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Shieldon lit alors le client depuis l'en-tête de la périphérie, uniquement
lorsque la connexion provient des plages publiées de la périphérie (ou des
`proxies` que vous listez), en parcourant `X-Forwarded-For` depuis la droite.
Une seule périphérie à la fois : les périphéries envoient des en-têtes
différents.

| Périphérie               | En-tête                                                              | Plages de confiance                                                  | Sources                                                                                                                                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                                   | Plages IP de Cloudflare                                              | [En-têtes HTTP](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [API liste IP](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                                      |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                                    | Serveurs orientés origine de CloudFront (`CLOUDFRONT_ORIGIN_FACING`) | [Comportement d'origine personnalisée](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [syntaxe ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                           |
| `TrustedEdge.Google`     | `X-Forwarded-For`, moins l'adresse du répartiteur de charge lui-même | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`              | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                                   |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                                   | le service tag `AzureFrontDoor.Backend`                              | [En-têtes Front Door](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [sécurité d'origine](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [téléchargement des service tags](https://www.microsoft.com/download/details.aspx?id=56519) |

- Le répartiteur de charge de Google ajoute `client, load-balancer` à
  `X-Forwarded-For`, la fabrique saute donc une entrée après chaque saut
  provenant des plages Google, et uniquement dans ce cas ; un proxy inverse
  qui vous appartient devant Node.js ne décale pas l'adresse du client.
- `X-Azure-SocketIP` est l'adresse que comparent les règles `SocketAddr` de
  Front Door ; `X-Azure-ClientIP`, modifiable par le client, n'est jamais lu.
- Un AWS Application Load Balancer n'a pas de plages publiées : ajoutez ses
  sous-réseaux dans `proxies`. Derrière CloudFront et un ALB, la fabrique fait
  confiance aux deux.
- Les plages sont livrées avec Shieldon, accompagnées de leur date de
  publication. Google ne documente ses plages qu'en prose, elles changent donc
  avec une nouvelle version de Shieldon ; celles de Cloudflare et d'AWS peuvent
  être actualisées (ci-dessous).

Pour utiliser des plages plus récentes que celles livrées, récupérez la liste
du fournisseur depuis une tâche planifiée, chaque semaine, sur chaque serveur
(ou dans un répertoire qu'ils partagent), et chargez-la au démarrage du
serveur :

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

Le fichier d'Azure change d'emplacement chaque semaine : téléchargez-le donc
manuellement depuis `EdgeRanges.AZURE_DOWNLOAD` et passez son contenu à
`parse()`. `EdgeRanges.toArray()` et `fromArray()` permettent de conserver les
plages dans votre propre magasin plutôt que dans des fichiers.

Cela ne couvre que la classe `Visitor` propre à Shieldon : le `trust proxy` et
le `req.ip` d'Express ne sont pas modifiés ; configurez-les donc également pour
le reste de l'application. Avec un répartiteur de charge entre la périphérie et
Node.js, consultez
[Fonctionnement sur plusieurs serveurs](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## Voir aussi {#see-also}

- [fail2ban](fail2ban.md) : blocage sur un serveur unique atteint directement,
  sans périphérie.
- [Configuration](configuration.md#run-time-settings) : la configuration
  de la périphérie sous forme de paramètres d'exécution, avec ses identifiants
  scellés.
