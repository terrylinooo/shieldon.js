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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), sans quoi chaque visiteur
apparaîtra avec l'adresse du proxy et le proxy lui-même finira banni ;
consultez
[Installation](https://terrylinooo.github.io/shieldon.js/fr/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Planifiez le nettoyage (`PruneExpired`, `counters.prune()`) sur un seul
serveur.

Le guide d'[Installation](https://terrylinooo.github.io/shieldon.js/fr/guide/installation.html)
détaille chaque étape, et
[Frameworks](https://terrylinooo.github.io/shieldon.js/fr/guide/frameworks.html)
présente Express, Fastify, Koa, Hono, NestJS et Next.js.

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
```

Le site de documentation se trouve dans `docs/` : `npm run docs:dev` y lance
le serveur, et `npm run docs:check -- <code>` vérifie une traduction.

## Auteur

Créé par **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Français)](https://terryl.in/fr/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licence

MIT, voir [LICENSE](../LICENSE).
