# Sondes de scanners

[Toute la documentation](README.md)

Les scanners de vulnérabilités testent les mêmes chemins sur tous les sites :
`/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, ou encore le nom d'un web shell. L'étape
`ProbeRule` refuse ces requêtes et bannit un client qui insiste. Cette page
couvre le bannissement, le catalogue de chemins, la manière de choisir les
groupes et d'écrire des motifs, la raison pour laquelle vos propres routes
l'emportent toujours, et la façon dont l'étape voit les requêtes auxquelles
aucune route ne répond.

## Ce qu'elle fait {#what-it-does}

`ProbeRule` refuse une requête vers un chemin de sonde, quelle que soit la
méthode, avec le motif `scan_probe`, et bannit le client dès qu'il a effectué
`banAfter` requêtes de ce type en `banWindow` secondes (3 en 10 minutes par
défaut) pendant `banSeconds` (un jour ; `null` pour un bannissement définitif,
ce qui le pousse également vers les
[pare-feu en périphérie](edge-firewalls.md)). Chaque sonde est refusée dans
tous les cas : le seuil épargne seulement une personne qui aurait suivi un lien
périmé, là où un scanner en essaie des dizaines.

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

- L'étape demande le bannissement ; le `RequestedBans` du `Firewall`
  l'enregistre, et compte les sondes dans le magasin de compteurs que vous lui
  fournissez. Sans `counters`, la première sonde bannit ; sans
  `requestedBans`, rien n'est banni.
- Le compte est conservé dans le magasin de compteurs, il est donc partagé
  entre vos processus et vos serveurs lorsque ce magasin l'est.
- Il compte un client IPv6 par son réseau (`ipv6Prefix` de `RequestedBans`,
  /64 par défaut), comme le fait le filtre de fréquence ; chaque adresse
  interceptée par le comptage est bannie.
- Le bannissement fait l'objet d'une [alerte](alerts.md) `probe_ban`, qui ne
  figure pas parmi les types d'alertes par défaut, car les sondes font partie
  du bruit de fond de tout site public.

## Le catalogue {#the-catalogue}

Les chemins sont organisés par groupes, maintenus dans
`DefaultCatalogue.GROUPS` et mis à jour avec le paquet :

| Groupe         | Exemples                                                                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, à n'importe quelle profondeur                  |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (pas `wp-content/uploads`)            |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` à n'importe quelle profondeur ; `/pma/`, `/adminer/` depuis la racine                                     |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                               |
| `cms`          | Chemins Drupal, Joomla, Magento, TYPO3 et autres CMS                                                                                     |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/` ; `/actuator/` depuis la racine                                  |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                                     |
| `backups`      | `*.sql` et ses archives, `backup.zip`, `site.tar.gz`, `*.php.bak` et autres copies d'éditeurs ; `/backup/`, `/backups/` depuis la racine |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                         |
| `devices`      | Chemins de routeurs, de passerelles VPN, d'Exchange, de Tomcat, de WebLogic et de Solr                                                   |
| `php_files`    | toute URL `.php`, `.asp`, `.aspx` ou `.jsp` ; désactivé par défaut, pour une application qui n'en sert aucune                            |

Un motif qui est un mot ordinaire (`backups`, `adminer`, `actuator`) ne
correspond qu'à partir de la racine, de sorte que `/settings/backups` reste à
vous.

## Choisir les groupes et les motifs {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` contient tous les groupes sauf ceux de
  `DefaultCatalogue.OFF` (`php_files`). Passez-lui plutôt les noms à exclure,
  comme ci-dessus. Appuyez-vous dessus au lieu de recopier les listes, afin
  qu'une mise à jour apporte les chemins que les scanners ont adoptés depuis.
- Une application Node.js ne sert aucun fichier `.php` ; activer `php_files`
  est donc souvent judicieux : `DefaultCatalogue.groups([])` conserve tous les
  groupes.
- Ajoutez vos propres groupes à l'objet, avant ou après ceux du catalogue : ils
  sont essayés dans l'ordre, et une correspondance nomme son groupe.
- Le second argument de `ProbeCatalogue` liste les exceptions : des chemins qui
  ne sont jamais des sondes, comme ceux que votre site sert sans passer par
  l'application, ou qu'il servait autrefois (un site qui a quitté WordPress
  conserve d'anciens liens vers `/wp-content/...`).

Pour savoir ce que le catalogue dit d'un chemin, interrogez-le :

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Écrire un motif {#writing-a-pattern}

Un motif s'écrit comme ceux du catalogue, sans expression régulière :

| Motif           | Correspond à                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | Ce chemin, depuis la racine.                                                                                                |
| `/wp-admin/`    | Un `/` final : le chemin et tout ce qui se trouve en dessous.                                                               |
| `/*.sql`        | `*` représente n'importe quels caractères au sein d'un même segment.                                                        |
| `**/.env`       | Un premier segment `**` correspond à n'importe quelle profondeur : `/.env`, `/api/.env` et `/laravel/core/.env` aussi bien. |

La casse est ignorée. Un motif doit comporter au moins 3 caractères en dehors
de `*` et `/`, et au plus 8 étoiles, afin qu'aucun ne puisse englober tous les
chemins. Un motif ne peut pas terminer un segment par un point, qu'aucun chemin
comparé ne conserve. Un motif non conforme lève `InvalidProbePatternError` lors
de la construction du catalogue.

Les chemins sont comparés décodés et résolus, un `\` étant lu comme `/`, chaque
segment étant coupé à un octet NUL et privé de ses points et espaces finaux, de
sorte que `/%2eenv`, `//.env`, `/x/../.env`, `/.ENV` et `/.env.` sont tous
`/.env`.

## Une route de votre application l'emporte toujours {#a-route-of-your-app-always-wins}

Un chemin que sert votre application n'est jamais une sonde, quoi qu'en disent
les motifs : une application qui sert `/info.php` le conserve. Indiquez à
l'étape quels chemins sont les vôtres avec `routes`, un `AppRoutes` : une seule
méthode, `answering(visitor)`, qui nomme ce qui, dans l'application, répond au
chemin du visiteur, ou renvoie `null`.

- `StaticAppRoutes` prend la liste des chemins que sert votre application,
  écrits sous forme de motifs (`'/info.php'`, `'/admin/'`,
  `'**/status.json'`).
- Au-dessus de votre propre routeur, implémentez `answering()` à partir de la
  correspondance du routeur. Elle doit répondre immédiatement (l'étape décide
  en mémoire) et ne jamais lever d'exception : un chemin qu'elle ne sait pas
  situer n'appartient pas à l'application.
- Une route fourre-tout (la route de repli d'une application monopage,
  `app.get('*')`) répond à tous les chemins, elle ne doit donc pas compter :
  renvoyez `null` pour elle, sinon une route fourre-tout laisserait passer
  toutes les sondes.

## Atteindre les sondes auxquelles aucune route ne répond {#reaching-the-probes-no-route-answers}

![Comment une sonde de scanner atteint le pare-feu : le middleware s'exécute avant votre routeur à chaque requête, de sorte qu'un chemin auquel aucune route ne répond, un chemin pris par une route fourre-tout et un chemin servi par l'une de vos routes atteignent tous l'étape des sondes de scanners ; une sonde est refusée avec une réponse 403 journalisée comme scan_probe et le client est banni à la troisième sonde en 10 minutes, tandis qu'un chemin que sert votre application (AppRoutes) est transmis à votre gestionnaire.](../../images/probes.svg)

La plupart des sondes ne correspondent à aucune route de votre application. Le
middleware de Shieldon s'exécute avant votre routeur, à chaque requête, il les
voit donc malgré tout : placez-le en premier, avant les routes, les fichiers
statiques et le gestionnaire 404. Une requête que le pare-feu ne voit jamais ne
peut pas être refusée : une page mise en cache devant l'application (un CDN, un
fichier statique servi par le serveur web) n'atteint jamais Node.js, pas plus
qu'une sonde à laquelle le serveur web répond lui-même.

## Requêtes qui ne bannissent pas {#hits-that-do-not-ban}

Le reste fonctionne comme pour le [pot de miel](honeypot.md#hits-that-do-not-ban) :

- Une adresse interne est refusée mais jamais bannie.
- Un bannissement manuel reste tel quel.
- Un client qui se réclame de l'agent utilisateur d'un robot de confiance sans
  être vérifié est banni pour 10 minutes au plus, lorsque vous passez
  `crawlers`.
- Une requête d'un navigateur effectuée pour un autre site (une balise `<img>`
  sur la page de quelqu'un pointant vers `/.env`) est refusée mais n'entraîne
  pas de bannissement, sauf si vous passez `banCrossSite: true` ; voir
  [Bannir les requêtes destinées à d'autres sites](cross-site-bans.md) pour
  ce que l'interrupteur intercepte et ce qu'il n'intercepte pas.

Conservez l'étape en dessous de la règle IP, des règles stockées et des robots
de confiance ; autorisez vos propres scanners de sécurité avant de les diriger
vers le site.

## Voir aussi {#see-also}

- [Pot de miel](honeypot.md).
- [Bannir les requêtes destinées à d'autres sites](cross-site-bans.md).
- [Composants de règles](rule-components.md) : la vérification de l'ordre.
