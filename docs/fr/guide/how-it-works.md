# Fonctionnement

[Toute la documentation](README.md)

Cette page explique ce que Shieldon fait d'une requête : la terminologie
qu'il emploie, les couches dans lesquelles il défend, le pipeline
d'inspection que traverse chaque requête, les verdicts qu'il peut rendre,
les règles et filtres qui y conduisent, ainsi que les bannissements qui
s'ensuivent. Les pages liées depuis celle-ci détaillent chaque élément.

## Terminologie {#terms}

| Terme                                  | Signification                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Étape (_Stage_)                        | Un maillon du pipeline d'inspection : une règle ou un filtre.                                                                                                                                                                                                                                                                                                                      |
| Règle (_Rule_)                         | Une étape qui décide d'après l'apparence de la requête (son adresse, son agent utilisateur, ses en-têtes, son chemin).                                                                                                                                                                                                                                                             |
| Filtre (_Filter_)                      | Une étape qui décide d'après le comportement du client dans le temps (ses compteurs).                                                                                                                                                                                                                                                                                              |
| Composant (_Component_)                | Une étape construite à partir de données, sans code ; voir [Composants de règles](rule-components.md).                                                                                                                                                                                                                                                                             |
| Verdict                                | Ce qu'une étape décide : autoriser (`allow`), refuser (`deny`), soumettre un défi (`challenge`) ou mettre en file d'attente (`queue`).                                                                                                                                                                                                                                             |
| Bloquée (_Blocked_)                    | Une requête ayant reçu tout verdict autre qu'autoriser.                                                                                                                                                                                                                                                                                                                            |
| Robot de confiance (_Trusted crawler_) | Un robot de moteur de recherche (Google, Bing et autres) vérifié par DNS.                                                                                                                                                                                                                                                                                                          |
| Bannissement temporaire                | Un bannissement qui débute lorsqu'une étape (généralement un filtre) soumet un défi au visiteur ; il prend fin après un certain délai, ou lorsque le visiteur résout le CAPTCHA.                                                                                                                                                                                                   |
| Bannissement permanent                 | Un bannissement qui ne prend jamais fin de lui-même et qu'un CAPTCHA ne peut pas lever : un bannissement issu d'une escalade, un bannissement manuel sans expiration, ou un bannissement demandé par une étape sans expiration. Ceux-ci, ainsi que les bannissements manuels assortis d'une expiration, peuvent être poussés vers les [pare-feu en périphérie](edge-firewalls.md). |
| Bannissement manuel                    | Un bannissement créé par un administrateur (`BanIp`), avec ou sans expiration. Un CAPTCHA ne peut pas le lever.                                                                                                                                                                                                                                                                    |
| Bannissement demandé par une étape     | Un bannissement qu'une étape demande lorsqu'elle refuse une requête, comme celui du pot de miel : d'une durée d'un jour par défaut, ou sans expiration.                                                                                                                                                                                                                            |

## Couches {#layers}

![Les couches de Shieldon : les requêtes traversent d'abord la liste de blocage en périphérie (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) qui rejette les clients bannis, puis une couche serveur optionnelle exécutant fail2ban, et enfin le middleware de pare-feu et le pipeline d'inspection de votre application JavaScript / TypeScript (Node.js), qui renvoient autorisation, refus 403, défi CAPTCHA ou mise en file 503 ; les bannissements qui expirent restent dans l'application, tandis que les bannissements permanents (par escalade, désactivée par défaut) et manuels sont poussés vers la périphérie et écrits dans un journal pour fail2ban.](../../images/layers.svg)

Shieldon défend par couches successives. De l'extérieur vers l'intérieur,
une requête rencontre :

- **Périphérie (_Edge_).** Cloudflare, AWS WAF, Google Cloud Armor ou Azure
  WAF, devant le serveur. Les bannissements permanents peuvent y être
  poussés, de sorte qu'un client banni est rejeté avant de coûter quoi que
  ce soit au serveur. Derrière une périphérie, Shieldon lit la véritable
  adresse du client dans l'en-tête fourni par celle-ci. Voir
  [Pare-feu en périphérie](edge-firewalls.md).
- **Serveur** (optionnel). fail2ban, entre la périphérie et l'application.
  Shieldon ne modifie jamais le pare-feu du serveur lui-même, mais quelques
  lignes de votre cru peuvent écrire chaque bannissement permanent dans un
  journal que fail2ban lit, afin que le pare-feu du serveur rejette le
  client avant même que Node.js ne s'exécute. Cela convient à un serveur
  unique que les visiteurs atteignent directement ; derrière une
  périphérie, le serveur ne voit que l'adresse de la périphérie. Voir
  [fail2ban](fail2ban.md).
- **Application.** Shieldon s'exécute devant votre code. Ses règles
  décident d'après l'apparence de la requête, ses filtres d'après le
  comportement du client ; un client suspect reçoit un CAPTCHA et un
  bannissement temporaire, et celui qui insiste peut être banni
  définitivement.

## Le pipeline d'inspection {#the-inspection-pipeline}

![Comment une requête traverse le pipeline d'inspection : les étapes s'exécutent dans l'ordre, la règle IP et les règles stockées d'abord, puis les robots de confiance, le pot de miel, les sondes de scanners et les autres règles, puis les filtres ; la première étape qui rend un verdict décide ; allow laisse passer la requête vers l'application, deny répond 403, challenge affiche un CAPTCHA et déclenche un bannissement temporaire, queue répond 503 ; une requête qu'aucune étape ne tranche est autorisée.](../../images/pipeline.svg)

Chaque requête devient un `Visitor` (IP, agent utilisateur, en-têtes,
session, méthode, chemin), construit par une `VisitorFactory`. Le
`Firewall` lui fait traverser l'`InspectionPipeline` : les étapes que vous
lui fournissez, dans l'ordre. La première étape qui rend un verdict
tranche ; un visiteur qui franchit toutes les étapes est autorisé.

L'ordre fourni par Shieldon (`BuiltinStages.CLASSES`, l'ordre de la
configuration par défaut du paquet PHP) :

| Étape                | Ce sur quoi elle décide                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| `IpRule`             | Les listes d'autorisation et de refus IP.                                                        |
| `RuleListRule`       | Les autorisations et bannissements stockés dans le magasin de règles.                            |
| `TrustedBotRule`     | Robots de confiance : moteurs de recherche vérifiés par DNS.                                     |
| `HoneypotRule`       | Une requête vers une [URL leurre](honeypot.md).                                                  |
| `ProbeRule`          | Un chemin testé par les [scanners de vulnérabilités](scanner-probes.md).                         |
| `UserAgentRule`      | L'agent utilisateur.                                                                             |
| `HeaderRule`         | Les en-têtes de la requête.                                                                      |
| `RdnsRule`           | Le nom DNS inverse du client.                                                                    |
| `FrequencyFilter`    | Le nombre de requêtes envoyées par le client.                                                    |
| `CookieFilter`       | Le fait que le client ait exécuté ou non le script du [cookie JavaScript](javascript-cookie.md). |
| `RefererFilter`      | Les requêtes dépourvues d'en-tête `Referer`.                                                     |
| `MultiSessionFilter` | Le nombre de sessions par client.                                                                |
| `SessionLimitFilter` | Le nombre de visiteurs en ligne simultanément.                                                   |

N'incluez que les étapes que vous souhaitez : une étape que vous omettez ne
coûte rien. Conservez les règles avant les filtres : une IP autorisée ou un
robot de confiance contourne toutes les étapes situées après sa règle.
`OrderJudge` vérifie un ordre et indique ce qui ne va pas (un filtre placé
au-dessus de la liste d'autorisation, les règles stockées omises alors que
les bannissements temporaires sont activés, ...) ; voir
[Composants de règles](rule-components.md#the-order-check). Une requête
qu'aucune étape ne tranche reçoit `Verdict.undecided()`, qui équivaut à une
autorisation : testez un verdict avec `isAllowed()` ou son `action`, jamais
en le comparant à `Verdict.allow()`.

## Verdicts {#verdicts}

| Verdict   | Ce que le visiteur reçoit du middleware                                                                                                                                          |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| allow     | Votre application.                                                                                                                                                               |
| deny      | Une page de refus 403.                                                                                                                                                           |
| challenge | Une page 403 avec un [CAPTCHA](captcha.md). Le résoudre lève le bannissement temporaire du visiteur, remet ses compteurs à zéro et le renvoie vers la page qu'il avait demandée. |
| queue     | Une page 503 indiquant que le site est surchargé (la limite de visiteurs en ligne).                                                                                              |

Les clients qui demandent du JSON (leur premier type `Accept` est JSON)
reçoivent à la place `{"message", "action"}`, avec `retry_after` et un
en-tête `Retry-After` lorsque le blocage a une fin, ou une `position` dans
la file d'attente. `Retry-After` est également envoyé avec les pages 403,
délibérément : un bannissement temporaire prend fin, et c'est l'en-tête que
les clients lisent déjà pour « revenez plus tard ».

Les codes de raison internes (comme `minutely_limit`) ne sont jamais
affichés, sauf si vous passez `showReason: true` au middleware : utile pour
le support, mais cela indique à un scraper quelle limite il a atteinte. Le
détail du verdict n'est jamais affiché. Les textes des pages peuvent être
traduits ; voir
[Configuration](configuration.md#pages-and-translations).

## Règles {#rules}

Les **règles** décident d'après l'apparence de la requête :

- `IpRule` : adresses IPv4 et IPv6 et plages CIDR. La liste d'autorisation
  l'emporte ; `denyAll` refuse toute personne non autorisée.
- `RuleListRule` : les autorisations et bannissements du magasin de règles
  (autorisations et bannissements manuels, bannissements temporaires,
  bannissements demandés par les étapes), ainsi que l'escalade.
- `TrustedBotRule` : Google, Bing, Yahoo, Yandex, Facebook et Twitter,
  ainsi que tout robot que vous ajoutez, vérifiés par DNS inverse puis
  direct. Un robot de confiance est autorisé ; les imposteurs qui utilisent
  son agent utilisateur sont refusés. Chaque résultat est mémorisé par
  adresse, et les nouvelles adresses sont vérifiées dans la limite d'un
  budget de résolutions par client et au total (`lookupsPerClient`,
  `lookupsTotal`), de sorte qu'un afflux de faux robots ne peut pas
  monopoliser le résolveur.
- `HoneypotRule` : bannit un client qui demande une URL leurre ; voir
  [Pot de miel](honeypot.md).
- `ProbeRule` : refuse les chemins que testent les scanners de
  vulnérabilités, comme `/.env` ou `/wp-login.php`, et bannit un client qui
  persiste ; voir [Sondes de scanners](scanner-probes.md).
- `UserAgentRule` : fragments d'agents utilisateurs à refuser et,
  optionnellement, un agent utilisateur vide.
- `HeaderRule` : valeurs d'en-têtes à refuser, et en-têtes envoyés par tout
  navigateur qu'une requête doit comporter.
- `RdnsRule` : refuse les noms d'hôte situés sous les domaines que vous
  listez et, optionnellement, les clients sans nom d'hôte ou dont le nom
  d'hôte ne résout pas vers leur adresse. Elle interroge le DNS à chaque
  requête (avec un cache par adresse) sans budget de résolutions ;
  utilisez-la donc uniquement derrière un élément qui limite cela, comme un
  CDN ou une limitation de débit au niveau d'un proxy.

[Configuration](configuration.md#the-stages) liste les options de chaque
étape.

## Filtres {#filters}

Les **filtres** comptent ce que fait chaque client dans le `CounterStore`,
et soumettent un défi au client qui dépasse une limite :

- `FrequencyFilter` : requêtes par seconde, minute, heure et jour ; chaque
  limite que vous omettez (ou que vous fixez à `null`) est désactivée. Les
  valeurs par défaut du paquet PHP sont 5, 60, 1 000 et 5 000.
- `CookieFilter` : un cookie défini par JavaScript ; voir
  [Le cookie JavaScript](javascript-cookie.md).
- `RefererFilter` : les requêtes dépourvues de `Referer`.
- `MultiSessionFilter` : le nombre de sessions distinctes par client. Il
  nécessite l'option `sessionId` du middleware.
- `SessionLimitFilter` : le nombre de visiteurs en ligne simultanément. Au
  lieu d'un défi, un visiteur au-delà de la limite est mis en file
  d'attente (une 503). Les visiteurs sont comptés par session ; un robot
  qui abandonne son cookie de session occupe donc une nouvelle place à
  chaque requête : conservez le filtre de fréquence devant.

Un client est une adresse IPv4 ou un `/64` IPv6 (`ipv6Prefix`). Tous les
processus qui servent des requêtes doivent partager le magasin de
compteurs ; voir [Fonctionnement sur plusieurs serveurs](several-servers.md).

## Bannissements {#bans}

- **Bannissements temporaires.** Lorsque `TemporaryBans` est fourni au
  `Firewall`, un visiteur à qui une étape soumet un défi est banni pendant
  ses `seconds` (3 600, soit une heure) et voit le CAPTCHA à chaque requête
  jusqu'à ce qu'il le résolve ou que le bannissement prenne fin. Sans lui,
  le défi ne dure que le temps de la fenêtre qui s'est déclenchée.
- **Escalade** (désactivée par défaut). `RuleListRule` avec une
  `Escalation` bannit définitivement un visiteur banni qui continue
  d'envoyer des requêtes en rafale : `attempts` (10) requêtes, chacune au
  plus `within` (5) secondes après la précédente ; une pause plus longue que
  `resetAfter` (1 800) secondes remet le compte à zéro. Cela coûte une
  écriture dans le magasin de règles par requête d'un visiteur banni.
  Activez-la avec prudence : un bannissement permanent n'expire jamais, et
  des personnes réelles le déclenchent aussi (quelqu'un qui recharge la
  page de défi, une application monopage qui envoie plusieurs requêtes par
  vue, de nombreux utilisateurs derrière une même IP partagée, des robots de
  réseaux sociaux qui récupèrent un lien plusieurs fois).
- Les **bannissements manuels** sont créés avec `BanIp` ; voir
  [Configuration](configuration.md#actions). Un CAPTCHA ne peut pas les
  lever.
- **Bannissements demandés par une étape.** Le [pot de miel](honeypot.md)
  et les [sondes de scanners](scanner-probes.md) demandent au `Firewall` de
  bannir le client, pour un jour par défaut ; fournissez-lui un
  `RequestedBans` pour les stocker. Une
  [étape de votre cru](extending.md#asking-for-a-ban) peut aussi le
  demander.

Les bannissements sont lus par `RuleListRule` : sans elle, les
bannissements temporaires sont stockés mais rien n'agit en conséquence. Les
bannissements permanents peuvent être poussés vers les
[pare-feu en périphérie](edge-firewalls.md) et vers
[fail2ban](fail2ban.md).

## Événements {#events}

Fournissez au `Firewall` et aux actions un `EventDispatcher` pour être
informé de ce qu'ils font : `IpBanned`, `BanEscalated` et `VisitorBlocked`
depuis le pare-feu, `CaptchaPassed` depuis `ResolveChallenge`, ainsi que
les événements des [actions](configuration.md#actions). Les
[alertes](alerts.md) sont des écouteurs de ces événements, tout comme le
journal [fail2ban](fail2ban.md).

## Voir aussi {#see-also}

- [Composants de règles](rule-components.md) : la vérification de l'ordre
  et les étapes construites à partir de données.
- [Configuration](configuration.md) : toutes les options des règles, des
  filtres et des bannissements.
- [Limitations connues](known-limitations.md).
