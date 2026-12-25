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
  <strong>Français</strong> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

Un pare-feu d'application web pour JavaScript / TypeScript (Node.js) : le
portage du Core de [Shieldon](https://github.com/terrylinooo/shieldon) 3.x.

Shieldon examine chaque requête avant qu'elle n'atteigne votre application. Il
refuse les adresses et les robots d'indexation indésirables, vérifie les
moteurs de recherche par DNS, mesure la vitesse et les anomalies de navigation
de chaque client, et présente un CAPTCHA à ceux qui se comportent comme des
scripts. Un visiteur qui le résout poursuit sa navigation ; un script qui
continue à marteler le serveur peut être banni définitivement, et les
bannissements permanents peuvent être poussés vers votre pare-feu en
périphérie.

Il fonctionne en Node.js pur : un écouteur de requêtes pour `node:http` et un
middleware connect / Express, avec des recettes pour Fastify, Koa, Hono, NestJS
et Next.js. Il n'a aucune dépendance d'exécution (uniquement les modules
intégrés `node:`), est écrit en TypeScript strict avec ses déclarations
fournies, et conserve la détection, les valeurs par défaut, les formats de
données et le schéma de base de données du paquet PHP, de sorte qu'une
application PHP et une application Node.js peuvent partager la même base de
données.

## Comment il protège

![Couches de Shieldon : les requêtes traversent d'abord la liste de blocage en périphérie (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) qui rejette les clients bannis, puis une couche serveur optionnelle exécutant fail2ban, et enfin le middleware de pare-feu et le pipeline d'inspection de votre application JavaScript / TypeScript (Node.js) qui renvoient autorisation, refus 403, défi CAPTCHA ou mise en file 503 ; les bannissements qui expirent restent dans l'application tandis que les bannissements permanents (par escalade, désactivés par défaut) et manuels sont poussés vers la périphérie et écrits dans un journal pour fail2ban.](../docs/images/layers.svg)

Chaque requête traverse un pipeline d'étapes au sein de votre application. Les
règles décident en fonction de l'apparence de la requête, les filtres selon le
comportement du client. Un client suspect reçoit un CAPTCHA et un bannissement
temporaire ; s'il insiste, il peut être banni définitivement, et les
bannissements permanents peuvent être poussés vers votre pare-feu en
périphérie, afin que le client soit rejeté avant même d'atteindre le serveur.
Sur un serveur unique sans couche périphérique en frontal,
[fail2ban](https://terrylinooo.github.io/shieldon.js/fr/guide/fail2ban.html)
peut les bloquer directement au niveau du pare-feu du serveur. Consultez
[Fonctionnement](https://terrylinooo.github.io/shieldon.js/fr/guide/how-it-works.html).

## Fonctionnalités

- **[Règles](https://terrylinooo.github.io/shieldon.js/fr/guide/how-it-works.html#rules)** :
  listes d'autorisation et de refus d'adresses IP, bannissements enregistrés,
  agents utilisateurs, en-têtes et DNS inverse.
- **[Robots d'indexation de confiance](https://terrylinooo.github.io/shieldon.js/fr/guide/how-it-works.html#rules)** :
  Google, Bing et d'autres vérifiés par DNS ; les usurpateurs sont refusés.
- **[Filtres comportementaux](https://terrylinooo.github.io/shieldon.js/fr/guide/how-it-works.html#filters)** :
  fréquence des requêtes, cookie JavaScript, référent, nombre de sessions par
  client et visiteurs en ligne.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/fr/guide/captcha.html)** :
  image, preuve de travail ou puzzle à glissière sans service tiers, ou
  reCAPTCHA et Turnstile.
- **[Pot de miel (Honeypot)](https://terrylinooo.github.io/shieldon.js/fr/guide/honeypot.html)** :
  des URL leurres dissimulées dans votre JavaScript bannissent les scanners qui
  les sollicitent.
- **[Sondes de scanners](https://terrylinooo.github.io/shieldon.js/fr/guide/scanner-probes.html)** :
  `/.env`, `/wp-login.php` et les autres chemins ciblés par les scanners sont
  refusés, et tout scanner qui insiste est banni.
- **[Composants de règles](https://terrylinooo.github.io/shieldon.js/fr/guide/rule-components.html)** :
  une vérification de l'ordre de votre pipeline, et des étapes construites à
  partir de données, sans code.
- **[Pare-feu en périphérie](https://terrylinooo.github.io/shieldon.js/fr/guide/edge-firewalls.html)** :
  bannissements permanents poussés vers Cloudflare, AWS WAF, Google
  Cloud Armor ou Azure WAF.
- **[Alertes](https://terrylinooo.github.io/shieldon.js/fr/guide/alerts.html)** :
  Slack, Discord et Telegram, avec protection contre la saturation.
- **[Paramètres d'exécution et actions](https://terrylinooo.github.io/shieldon.js/fr/guide/configuration.html#run-time-settings)** :
  bannir, autoriser et débannir des adresses, et modifier les limites sans
  redéploiement.
- **[Stockage](https://terrylinooo.github.io/shieldon.js/fr/guide/storage.html)** :
  SQLite intégré, MySQL et PostgreSQL en quelques lignes au-dessus de votre
  pilote, ou n'importe quel cache pour les compteurs.
- **[Plusieurs serveurs](https://terrylinooo.github.io/shieldon.js/fr/guide/several-servers.html)** :
  magasins partagés, une seule synchronisation planifiée, aucun état par
  processus.

## Prérequis

- Node.js 22.13 ou supérieur (ESM uniquement).
- Aucune dépendance d'exécution.
- Un magasin pour les règles : SQLite via `node:sqlite`, ou MySQL, MariaDB
  ou PostgreSQL via votre pilote ; un magasin de compteurs partagé par tous
  les processus.

La section [Installation](https://terrylinooo.github.io/shieldon.js/fr/guide/installation.html#requirements)
présente les détails.

## Démarrage rapide

Installez le paquet :

```sh
npm install shieldon
```

Placez le pare-feu devant un serveur `node:http`. Les magasins utilisés ici
reposent sur SQLite via `node:sqlite` ; consultez
[Stockage](https://terrylinooo.github.io/shieldon.js/fr/guide/storage.html)
pour MySQL, PostgreSQL et les caches.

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

Une requête que le pare-feu laisse passer atteint votre écouteur. Une requête
bloquée reçoit une page 403 (avec le CAPTCHA lorsqu'elle est soumise à un
défi) ou une page d'attente 503, ou du JSON lorsque le client demande du JSON.
Un visiteur qui résout le CAPTCHA revient à la page qu'il avait demandée.

Avec Express ou connect, utilisez plutôt le middleware, avant vos routes :

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Derrière un CDN ou un répartiteur de charge, informez d'abord le pare-feu
(`visitors: new VisitorFactory({ trustedProxies: [...] })`, ou
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)` ; avec `Shieldon.create()`,
la clé `trustedProxies` de « Choisir le stockage »), sans quoi chaque visiteur
apparaîtra avec l'adresse du proxy et le proxy lui-même finira banni ;
consultez
[Installation](https://terrylinooo.github.io/shieldon.js/fr/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Planifiez le nettoyage (`PruneExpired`, `counters.prune()`) sur un seul
serveur.

Le guide d'[Installation](https://terrylinooo.github.io/shieldon.js/fr/guide/installation.html)
détaille chaque étape, et
[Frameworks](https://terrylinooo.github.io/shieldon.js/fr/guide/frameworks.html)
présente Express, Fastify, Koa, Hono, NestJS et Next.js.

## Choisir le stockage

L'endroit où tout est conservé relève de la configuration, comme dans le
`config/shieldon.php` du paquet PHP : une seule `database` pour toutes les
tables (les règles, les journaux, les paramètres, l'état de la périphérie
ainsi que les comptes, la politique d'authentification à deux facteurs et
les sessions du panneau), `counters` pour les compteurs des filtres et les
limites de débit, et `panel.sessions` pour les connexions au panneau.
`Shieldon.create()` construit chaque magasin à partir de celle-ci et les
renvoie avec les éléments du Firewall et du middleware qui en ont besoin ;
rien n'est global, l'application monte ce qu'elle reçoit. Construire chaque
magasin avec son constructeur, comme le font les exemples ci-dessus, reste
la marche à suivre pour tout ce que la configuration ne couvre pas.

Un fichier SQLite, ouvert par le paquet avec `node:sqlite` :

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

Le pare-feu exécute `shieldon.pipeline`, un `ArrangedPipeline` : les
`stages` configurées, les étapes propres à Shieldon qu'elles omettent
(désactivées) et les composants construits dans le panneau, dans l'ordre et
avec les interrupteurs qu'enregistre la page Composants de règles du
panneau. Chaque requête lit les paramètres enregistrés (et, tant qu'un
composant est activé, la table des composants), et les étapes ne sont
reconstruites que lorsqu'elles ou les composants activés ont changé : une
modification faite dans le panneau, par ce processus ou par n'importe quel
autre sur la même base de données, s'applique dès la requête suivante, sans
redémarrage. Les composants sont eux aussi conservés dans la base de données
(la table `components` que crée `migrate()`, `SqlComponentRepository`) ;
avec `driver: 'memory'`, tout, composants compris, n'appartient qu'à ce
processus. Une étape désactivée n'est jamais construite. La durée d'un
bannissement temporaire est elle aussi le paramètre enregistré
`bans.temporary_seconds` (la page Paramètres ; `firewall({ banSeconds })`
le remplace).
Sans `stages`, la configuration exécute la liste par défaut du paquet PHP
(`StageRegistry.DEFAULT` : `ip`, `rule_list`, `trusted_bots`, `honeypot`,
`probes`, `user_agent`, `header`, `frequency`).

Une étape propre à l'application se place dans `stages` sous son
identifiant : une instance, ou une fabrique appelée uniquement tant que
l'étape est activée. Une classe d'étape dotée d'une méthode statique
`describe()` indique au panneau son nom, ses verdicts et son coût sans être
construite :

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

Les mêmes objets peuvent toujours être construits à la main : un
`InspectionPipeline` d'étapes que vous instanciez, dans un `Firewall` à
vous. Le panneau ne fait alors que décrire ce pipeline
(`panelOptions({ pipeline })`) : l'ordre et les interrupteurs de la page
Composants de règles ne l'atteignent pas, et la page Système le signale.
`panelOptions({ pipeline })` transmet au panneau les `components`, `traps`
et `routes` configurés, pour qu'il les liste et les exécute à blanc.

La fabrique d'une application reçoit les paramètres et la disposition pour
lesquels elle est construite ; l'exécution à blanc du panneau réutilise les
étapes que le pare-feu a construites au lieu de l'appeler à nouveau. Une
fabrique ou une instance placée sous l'identifiant de l'une des étapes
propres à Shieldon (`ip`, `header`...) remplace la façon dont cette étape
est construite, et le panneau la présente toujours comme l'étape Shieldon
de cet identifiant.

MySQL, MariaDB et PostgreSQL utilisent la connexion de l'application :
l'adaptateur `SqlConnection` décrit dans
[Stockage](https://terrylinooo.github.io/shieldon.js/fr/guide/storage.html#sql-stores),
au-dessus de `mysql2` ou de `pg` (`driver: 'pgsql'` pour PostgreSQL) :

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Les compteurs et les sessions du panneau peuvent aller dans un cache
partagé par tous les processus, comme Redis, tandis que les règles restent
dans la base de données (un cache peut les évincer). N'importe quel `Cache`
convient : quelques lignes au-dessus du client qu'utilise l'application.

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

Derrière un réseau périphérique ou un répartiteur de charge,
`trustedProxies` l'indique une seule fois pour le pare-feu et le panneau
(le `shieldon.trusted_proxies` du paquet PHP) : `shieldon.visitors`, la
`VisitorFactory` que fournissent à la fois `middleware()` et
`panelOptions()`, fait confiance aux plages publiées du préréglage
(`VisitorFactory.forEdge()`, ou les plages actualisées de
`rangesDirectory` lorsqu'il en contient) et aux `proxies`, et lit l'adresse
du client dans l'en-tête de la périphérie. Les pages Périphérie et la page
Système du panneau affichent ce préréglage, de sorte qu'elles ne
contredisent jamais le pare-feu :

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Les pare-feu en périphérie que configure la page Pare-feu en périphérie du
panneau (`edge.*` dans les paramètres statiques ou enregistrés depuis le
panneau) sont alimentés par `shieldon.runEdgeSync()` : lancez-le depuis une
tâche planifiée. Il construit un `SyncEdge` (`shieldon.syncEdge()`) sur les
pilotes que liste `edge.drivers`, conserve ce qu'a fait chaque exécution
pour les pages Périphérie, respecte l'interrupteur « Exécution à blanc »
(`edge.dry_run`), et tient les robots d'indexation vérifiés par l'étape des
robots de confiance à l'écart de la périphérie tant que
`edge.skip_trusted_bots` est activé, comme le montre la page Liste de
blocage en périphérie. Pour « Synchroniser peu après chaque bannissement ou
débannissement » (`edge.sync_on_change`), passez les écouteurs de
`shieldon.edgeSyncOnChange()` à l'`EventDispatcher` vers lequel le pare-feu
et les actions (`BanIp`, `UnbanIp`, ...) émettent leurs événements : il
lance une synchronisation quelques secondes après une rafale de
modifications, dans ce processus, tant que l'interrupteur est activé.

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

`database.driver: 'memory'` garde tout dans ce processus, perdu au
redémarrage et non partagé entre processus : pour les tests et les
démonstrations uniquement.

Un serveur ou plusieurs :

- `sqlite` correspond à un seul hôte : un fichier sur son disque local,
  réservé aux processus de cet hôte (pas sur un partage réseau).
- `mysql` et `pgsql` sont partagés par tous les serveurs qui s'y
  connectent : les règles, les bannissements, les journaux, les comptes et,
  par défaut, les compteurs et les sessions. Leurs compteurs
  (`SqlCounterStore`) comptent de façon atomique, de sorte que des requêtes
  concurrentes sur plusieurs serveurs ne perdent jamais un comptage.
- Les compteurs et sessions `cache` sont partagés par tous les processus
  qui utilisent ce cache, mais `CacheCounterStore` n'est pas atomique :
  deux requêtes au même instant peuvent n'être comptées qu'une fois. Sur
  une base MySQL ou PostgreSQL partagée, les compteurs `database` sont déjà
  partagés et exacts ; un cache sert à soulager la base de données.
- Les compteurs ou sessions `memory` sont propres à chaque processus même
  lorsque la base de données est partagée : chaque processus compte de son
  côté, et une connexion ne vaut que sur le processus qui l'a ouverte.

Les clés du cache commencent par `shieldon.` : deux applications sur un
même Redis ont besoin chacune de leur base (`SELECT`) ou de leurs propres
`CacheCounterStore` et `CacheSessionStore` avec un `prefix`, construits à
la main. `migrate()` crée toutes les tables, y compris les tables
`counters` et `panel_sessions` lorsque ces magasins sont sur un cache
(elles restent vides). Le `requestedBans` du pot de miel n'est pas
construit par `firewall()` : passez-le dans ses options au-dessus de
`shieldon.stores.rules`.

| Clé                                                                                            | Valeurs                                                           | Valeur par défaut                                                         |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                              | le pilote de la connexion, ou `sqlite` avec un `path` ; obligatoire sinon |
| `database.path`                                                                                | le fichier SQLite                                                 | obligatoire pour `sqlite` (ou une `connection`)                           |
| `database.connection`                                                                          | la `SqlConnection` de l'application                               | obligatoire pour `mysql` et `pgsql`                                       |
| `database.prefix`                                                                              | le préfixe des tables                                             | `shieldon_`                                                               |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                                     | `database` (`memory` avec une base en mémoire)                            |
| `counters.cache`                                                                               | le `Cache` de l'application                                       | obligatoire pour `cache`                                                  |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | les options du panneau                                            | comme `PanelOptions` ; pas de panneau sans `secretKey`                    |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                                     | comme `counters.driver`                                                   |
| `panel.sessions.cache`                                                                         | le `Cache` de l'application                                       | obligatoire pour `cache`                                                  |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (ou `gcp`), `azure`                 | aucun : l'adresse de la connexion est celle du client                     |
| `trustedProxies.proxies`                                                                       | adresses et plages CIDR                                           | aucun                                                                     |
| `trustedProxies.rangesDirectory`                                                               | l'endroit où `EdgeRanges.write()` conserve les plages actualisées | les plages fournies avec Shieldon                                         |

Les pilotes qui n'ont besoin d'aucun objet de l'application peuvent aussi
provenir de l'environnement : `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`,
`SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`,
`SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`,
`SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES` et
`SHIELDON_TRUSTED_PROXY_PRESET`. Une clé définie par la configuration
l'emporte sur sa variable, et la variable sur la valeur par défaut : le
code dit ce qu'il doit, le déploiement complète le reste. L'emplacement de
la base de données compte comme une seule clé : lorsque la configuration
nomme un pilote, un chemin ou une connexion, `SHIELDON_DB_DRIVER` n'est pas
lue, et `SHIELDON_DB_PATH` ne fournit que le fichier d'un pilote `sqlite`
que la configuration nomme sans chemin. Une variable vide, ou un
`panel.secretKey` vide, compte comme non défini. Une configuration refusée
nomme sa clé, ainsi que la variable lorsque c'est elle qui est en cause
(`database.connection is required for driver mysql: ...`) ; elle n'affiche
jamais une valeur susceptible de contenir un secret. `console.log(shieldon)`
n'affiche aucune clé secrète : la configuration vérifiée est privée, et
`shieldon.drivers` indique quels pilotes ont été choisis.

La ligne de commande lit la même configuration : un fichier JSON avec les
mêmes clés (`--config shieldon.json`), ou les seules variables. Elle ne lit
que la base de données et `panel.sessions` (avec les variables
`SHIELDON_DB_*` et `SHIELDON_PANEL_SESSIONS_DRIVER`) : la clé secrète du
panneau et les compteurs relèvent du serveur, si bien qu'un
`shieldon.json` partagé fonctionne dans un shell qui ne les a pas. Les
sessions placées sur un cache que la commande ne reçoit pas sont laissées
de côté ; un nouveau mot de passe y met tout de même fin, car chaque
session conserve une empreinte du mot de passe avec lequel elle s'est
connectée.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Un fichier JSON ne peut pas contenir de connexion : pour MySQL et
PostgreSQL, l'application lance donc la commande depuis un script à elle,
qui lui fournit la connexion :

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Panneau d'administration (aperçu)

Le paquet embarque le panneau d'administration de Shieldon 3.x : le même
frontend React que le paquet PHP, compilé et livré dans le paquet (aucun
outillage Node à lancer pour lui), servi par ce paquet sous un chemin de
votre site, `/shieldon` par défaut. Cet aperçu sert la page de connexion,
les pages du panneau et ses fichiers compilés, la connexion (un mot de
passe, puis un code issu d'une application d'authentification ou un code
de récupération), la page Compte (mot de passe, authentification à deux
facteurs, codes de récupération) et les pages en lecture seule : les pages
Tableau de bord, Règles, Journaux, Journal d'audit, Utilisateurs,
Paramètres et Système, les pages Pare-feu en périphérie (la configuration
de chaque fournisseur, un test de connexion, les adresses qu'il détient ou
qui l'attendent, et les plages des réseaux périphériques) et la page
Composants de règles (le pipeline avec ce qui cloche dans son ordre, une
exécution à blanc d'une requête, et les sondes de scanners avec un testeur
de chemins). Les contrôles de santé de la page Système sont ceux du
`shieldon:doctor` du paquet PHP qui s'appliquent ici : chaque magasin
répond à une lecture (les comptes, les sessions, la politique
d'authentification à deux facteurs, les règles, les journaux, le journal
d'audit et l'état de synchronisation de la périphérie), le magasin de
compteurs compte, les identifiants enregistrés s'ouvrent avec la clé
secrète, le pipeline du pare-feu se construit et son ordre passe la
vérification d'ordre, ainsi que des avertissements lorsqu'il n'existe
encore aucun Owner (lancez `npx shieldon admin create`), lorsque les
compteurs sont la mémoire d'un seul processus ou un seul fichier SQLite,
lorsque `edge.dry_run` est activé et lorsqu'un pare-feu en périphérie
listé ne s'est pas encore synchronisé. La modification des règles, des
paramètres, des comptes, des composants et de la périphérie depuis le
panneau arrive dans les prochaines versions.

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

Avec Express ou connect : `app.use(shieldonPanelMiddleware(panel))`, qui
laisse passer toute requête hors du chemin du panneau. Donnez au panneau
les `visitors` du pare-feu (une `VisitorFactory` avec vos proxys de
confiance) afin que tous deux voient la même adresse client ; la page
Périphérie affiche le préréglage d'une fabrique construite par
`VisitorFactory.forEdge()` (`Shieldon.panelOptions()` fournit celle qui
est configurée).

La page Composants de règles affiche et organise le pipeline propre du
pare-feu : donnez au panneau, en tant que `pipeline`, l'`ArrangedPipeline`
qu'exécute le pare-feu (c'est ce que fait `Shieldon.panelOptions()`), et
l'ordre et les interrupteurs qu'elle enregistre s'appliquent dès la requête
suivante. Ses étapes, ses composants (`ComponentRepository` :
`SqlComponentRepository` sur une base de données,
`InMemoryComponentRepository` en mémoire), les `traps` du pot de miel et
les `routes` sont ceux du pipeline, que son exécution à blanc et son
testeur de sondes utilisent aussi ; le panneau lit alors les paramètres du
pipeline, laissez donc de côté ses `settings` et `staticSettings`. Un
`InspectionPipeline` construit à la main n'y est que décrit : son ordre et
ses interrupteurs ne l'atteignent pas, et la page Système le signale ;
donnez au panneau les `components`, `traps` et `routes` de ce pipeline
pour qu'il les liste et que son exécution à blanc les exécute.

Le panneau possède ses propres comptes. Le premier Owner se crée
uniquement en ligne de commande, jamais sur le web :

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

Le mot de passe est demandé deux fois sans écho (`--password-stdin` le lit
plutôt sur l'entrée standard, pour les scripts). La commande lit aussi la
configuration de « Choisir le stockage » (`--config shieldon.json`, les
variables `SHIELDON_DB_*`, ou le script propre de l'application avec
`shieldonCli()` pour MySQL et PostgreSQL), ou un module dont l'export par
défaut est l'objet d'options du panneau, ou une fonction qui le résout : la
commande utilise alors ses `accounts` (et `sessions`, `hasher`).
`npx shieldon admin --help` liste toutes les tâches et options. Les mots
de passe sont hachés en PBKDF2-HMAC-SHA256 avec 600 000 itérations. Un
nouveau mot de passe met fin à chaque session ouverte avec l'ancien, quel
que soit le magasin où le serveur garde ses sessions (sa propre mémoire
comprise) : chaque session conserve une empreinte du hachage du mot de
passe avec lequel elle s'est connectée, et le panneau la vérifie à chaque
requête.

La connexion suit le contrat du panneau : les mauvais mots de passe sont
limités par nom d'utilisateur et adresse (5 par minute) et par adresse
(20), les mauvais codes par compte (5 par minute depuis une adresse, 15 en
15 minutes depuis toutes) ; un nouveau mot de passe exige le mot de passe
actuel dans la même requête ; activer ou désactiver l'authentification à
deux facteurs et générer de nouveaux codes de récupération exigent le mot
de passe (ou un code) saisi au cours des 15 dernières minutes. Chaque
connexion et chaque événement de compte est inscrit au journal d'audit,
que liste la page Journal d'audit, de même que chaque modification
effectuée par `shieldon admin` (create, password, reset-2fa), attribuée à
la ligne de commande : `SqlAuditStore` le conserve dans la table
`panel_audit` (que crée `PanelSqlSchema`), `InMemoryAuditStore` dans la
mémoire de ce processus, avec les 10 000 entrées les plus récentes.
L'option `audit` et ses types sont expérimentaux tant que le journal
d'audit du panneau n'est pas complet : ils peuvent changer dans une
version mineure. Avec `Shieldon.create()`, `panelOptions()` fournit chacun
de ces magasins à partir de la configuration, ainsi que
l'`ArrangedPipeline` du pare-feu et ses `visitors`, de sorte que la page
Périphérie affiche le préréglage de `trustedProxies`.
Les pages parlent de ce paquet dans les 15 langues (les paramètres
statiques et le pipeline de l'application, les commandes `npx shieldon`,
Node.js), et non du `config/shieldon.php`, du `.env` ou du `php artisan`
du paquet PHP, à trois exceptions près, que le frontend écrit dans ses
composants plutôt que dans ses messages et que le contrat règle à une
étape ultérieure : tant que le premier Owner n'existe pas, l'indication de
configuration de la page de connexion affiche
`php artisan shieldon:admin create` (lancez plutôt
`npx shieldon admin create`, voir ci-dessus) ; et le chemin de
configuration de repli de la page Système ainsi que la commande
d'installation MCP de la page des clés d'API (des pages ou états que ce
portage ne sert pas encore) mentionnent `config/shieldon.php` et
`composer require laravel/mcp`.
[PANEL.md](../PANEL.md) les répertorie.
[PANEL.md](../PANEL.md) explique comment le frontend est copié depuis le
dépôt PHP et compilé, et en quoi ce serveur diffère de celui de PHP.

## Documentation

L'[index de la documentation](https://terrylinooo.github.io/shieldon.js/fr/guide/)
présente chaque document.

- **Démarrage :** [Installation](https://terrylinooo.github.io/shieldon.js/fr/guide/installation.html),
  [Fonctionnement](https://terrylinooo.github.io/shieldon.js/fr/guide/how-it-works.html),
  [Configuration](https://terrylinooo.github.io/shieldon.js/fr/guide/configuration.html),
  [Le middleware](https://terrylinooo.github.io/shieldon.js/fr/guide/middleware.html),
  [Frameworks](https://terrylinooo.github.io/shieldon.js/fr/guide/frameworks.html).
- **Protection :** [Composants de règles](https://terrylinooo.github.io/shieldon.js/fr/guide/rule-components.html),
  [Pot de miel](https://terrylinooo.github.io/shieldon.js/fr/guide/honeypot.html),
  [Sondes de scanners](https://terrylinooo.github.io/shieldon.js/fr/guide/scanner-probes.html),
  [Bannir les requêtes destinées à d'autres sites](https://terrylinooo.github.io/shieldon.js/fr/guide/cross-site-bans.html),
  [Le cookie JavaScript](https://terrylinooo.github.io/shieldon.js/fr/guide/javascript-cookie.html),
  [Pilotes CAPTCHA](https://terrylinooo.github.io/shieldon.js/fr/guide/captcha.html).
- **Opérations :** [Stockage](https://terrylinooo.github.io/shieldon.js/fr/guide/storage.html),
  [Alertes](https://terrylinooo.github.io/shieldon.js/fr/guide/alerts.html),
  [Pare-feu en périphérie](https://terrylinooo.github.io/shieldon.js/fr/guide/edge-firewalls.html),
  [Blocage sur le serveur avec fail2ban](https://terrylinooo.github.io/shieldon.js/fr/guide/fail2ban.html),
  [Fonctionnement sur plusieurs serveurs](https://terrylinooo.github.io/shieldon.js/fr/guide/several-servers.html),
  [Limitations connues](https://terrylinooo.github.io/shieldon.js/fr/guide/known-limitations.html).
- **Au-delà des étapes intégrées :** [Extension](https://terrylinooo.github.io/shieldon.js/fr/guide/extending.html).

[PORTING.md](../PORTING.md) fait correspondre chaque fichier PHP à son
équivalent TypeScript et énumère toutes les différences volontaires par rapport
à PHP. [CHANGELOG.md](../CHANGELOG.md) répertorie les modifications par
version.

## Également disponible pour

- [PHP](https://github.com/terrylinooo/shieldon), l'original, avec une
  intégration Laravel de premier plan et un panneau d'administration
  ([documentation](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Développement

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

Le site de documentation se trouve dans `docs/` : `npm run docs:dev` y lance
le serveur, et `npm run docs:check -- <code>` vérifie une traduction.

## Auteur

Créé par **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Français)](https://terryl.in/fr/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licence

MIT, voir [LICENSE](../LICENSE).
