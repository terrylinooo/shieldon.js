# Installation

[Toute la documentation](README.md)

Ce guide installe Shieldon dans une application Node.js : le paquet, ses
tables, le pare-feu et le middleware, l'adresse du client derrière un
proxy, et le nettoyage planifié. Il se termine par une vérification à
lancer et par ce qu'il faut faire après une mise à jour de Shieldon. Pour
Express, Fastify, Koa et les autres frameworks, voir
[Frameworks](frameworks.md).

## Prérequis {#requirements}

- Node.js 22.13 ou ultérieur. Le paquet est uniquement ESM, écrit en
  TypeScript strict, et fournit ses déclarations de types.
- Aucune dépendance d'exécution : Shieldon n'utilise que les modules
  intégrés `node:` et le `fetch` global.
- Un magasin pour les règles stockées, les journaux et les paramètres :
  SQLite via `node:sqlite` (intégré), ou MySQL, MariaDB ou PostgreSQL au
  moyen de quelques lignes au-dessus du pilote que vous utilisez déjà. Voir
  [Stockage](storage.md).
- Un magasin de compteurs partagé par tous les processus, pour les
  comptages des filtres : le magasin SQL, ou un cache que chaque processus
  peut atteindre (`FileCache` sur un seul hôte, un adaptateur au-dessus de
  Redis ou de Memcached entre plusieurs hôtes). Un magasin interne au
  processus compte chaque processus séparément, de sorte qu'un client qui
  répartit ses requêtes entre eux passe sous les limites.
- Rien pour les CAPTCHA image, preuve de travail et puzzle à glissière (ils dessinent
  sans aucune bibliothèque d'images) ; Google reCAPTCHA et Cloudflare
  Turnstile nécessitent leurs clés. Voir [Pilotes CAPTCHA](captcha.md).

## Installer le paquet {#install-the-package}

```sh
npm install shieldon
```

## Créer les tables {#create-the-tables}

Les magasins SQL utilisent les tables des magasins PDO du paquet PHP, de
sorte qu'une application PHP et une application Node peuvent partager une
même base de données. `SqlSchema` crée ce qui manque et laisse le reste
intact ; exécutez-le donc à chaque déploiement :

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

Le préfixe des tables est le second argument de `Database` (`shieldon_`
par défaut).

> **Créez les tables avant que le pare-feu ne reçoive des requêtes.** Les
> règles stockées sont lues à chaque requête. Tant que les tables
> n'existent pas, et chaque fois que la base de données est indisponible,
> les requêtes qui passent par le middleware échouent avec une erreur au
> lieu de passer sans contrôle : le pare-feu échoue en mode fermé.

## Protéger votre serveur {#protect-your-server}

Construisez les étapes, les magasins et le `Firewall` une seule fois au
démarrage, et placez le middleware devant votre application. Un serveur
`node:http` avec les magasins dans SQLite :

<!-- test/plain-node-setup.test.ts runs this wiring. -->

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
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Une requête que le pare-feu laisse passer atteint votre écouteur. Une
requête bloquée reçoit une page 403 (avec le CAPTCHA lorsqu'un défi lui est
soumis) ou une page d'attente 503, ou du JSON lorsque le client demande du
JSON. Le formulaire CAPTCHA est envoyé à `/shieldon/challenge`, et un
visiteur qui le résout revient à la page qu'il avait demandée.

- Avec Express ou connect, utilisez plutôt `shieldonMiddleware()` avec les
  mêmes options, avant vos routes ; voir [Frameworks](frameworks.md).
- [Le middleware](middleware.md) liste toutes les options, comme
  l'identifiant de session pour les filtres de session, la langue des
  pages et un nonce Content-Security-Policy.
- Ajoutez les étapes dont vous avez besoin : le [pot de miel](honeypot.md),
  les [sondes de scanners](scanner-probes.md), les robots de confiance et
  les autres règles et filtres décrits dans
  [Fonctionnement](how-it-works.md). Passez-les à
  `InspectionPipeline` dans l'ordre où elles doivent s'exécuter.
- Exécutez le pare-feu en premier, avant vos routes et vos fichiers
  statiques, et à chaque requête : les sondes de scanners et le pot de miel
  ne voient que ce qui leur parvient.

## Derrière un CDN ou un répartiteur de charge {#behind-a-cdn-or-a-load-balancer}

Derrière un CDN ou un répartiteur de charge, la connexion provient du
proxy, et non du visiteur. Tant que Shieldon n'en est pas informé, tous les
visiteurs ont l'adresse du proxy : ils partagent tous un même jeu de
compteurs, quelques minutes chargées suffisent à soumettre un défi à tout
le monde, et un bannissement frappe le proxy, et avec lui chaque visiteur.
Configurez ceci avant de placer le middleware devant du trafic réel :

- **Derrière une périphérie** (Cloudflare, Amazon CloudFront,
  le répartiteur de charge de Google, Azure Front Door), construisez les
  visiteurs pour celle-ci :

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Shieldon lit alors l'adresse du client dans l'en-tête de la périphérie,
  et seulement lorsque la connexion provient des plages publiées par
  celle-ci. Voir
  [La véritable IP du client derrière une périphérie](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Derrière un répartiteur de charge ou un proxy inverse qui vous
  appartient**, listez ses adresses :
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`. Shieldon
  parcourt `X-Forwarded-For` depuis la droite en passant ces adresses. Si
  une périphérie se trouve également devant, voir
  [Fonctionnement sur plusieurs serveurs](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Passez la fabrique au middleware sous le nom `visitors`. Shieldon lit
lui-même l'IP du client : le réglage `trust proxy` d'Express et les
réglages similaires des frameworks ne sont pas lus.

## Planifier le nettoyage {#schedule-the-clean-up}

Exécutez ceci depuis cron ou un planificateur, sur un seul serveur, jamais
pendant les requêtes :

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Vérifier l'installation {#check-the-setup}

Envoyez une requête fictive à travers le pare-feu depuis un script, avec la
même configuration que le serveur, pour vérifier que les magasins
répondent et voir ce que décide le pipeline :

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

L'exécuter compte une requête pour cette adresse, comme le ferait une
vraie requête.

## Après une mise à jour de Shieldon {#after-updating-shieldon}

Après `npm update shieldon` :

1. Exécutez `new SqlSchema(db).create()` (à chaque déploiement, comme
   ci-dessus) pour les nouvelles tables et colonnes.
2. Lisez [CHANGELOG.md](../../../CHANGELOG.md) pour savoir ce qui a changé.

## Voir aussi {#see-also}

- [Fonctionnement](how-it-works.md) : ce que le pare-feu fait de
  chaque requête.
- [Le middleware](middleware.md) : toutes les options du middleware.
- [Configuration](configuration.md) : les options de chaque étape.
