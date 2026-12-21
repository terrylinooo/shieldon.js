# Frameworks

[Toute la documentation](README.md)

Le pare-feu n'a besoin que de la requête et de la réponse de Node : il se
branche donc sur n'importe quel framework qui s'exécute sur `node:http`, sans
paquet d'adaptation. Cette page montre où placer le middleware dans Express,
Fastify, Koa, Hono, NestJS et Next.js. Construisez le `firewall`, le `captcha`
et `resolve` une seule fois au démarrage, comme dans
[Installation](installation.md#protect-your-server), et placez le middleware en
premier, avant vos routes, vos fichiers statiques et vos analyseurs de corps de
requête (le middleware lit lui-même le formulaire de défi, ou reprend
`req.body` lorsqu'un analyseur s'est exécuté avant lui).

Le middleware traite lui-même le POST du formulaire de défi et le limite à
10 envois par minute et par client (`challengeLimit`) ; lorsque l'application
s'exécute sur plusieurs processus (un cluster, PM2, plusieurs conteneurs),
transmettez également le magasin de compteurs partagé `counters`, afin que la
limite s'applique à l'ensemble d'entre eux :
`{ firewall, captcha, resolve, counters }`. Un limiteur de débit propre au
framework n'est pas nécessaire pour ce chemin.

Chaque recette ci-dessous suppose :

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express et connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Une défaillance du pare-feu ou d'un magasin est transmise au gestionnaire
d'erreurs d'Express via `next(error)`. Derrière un proxy, donnez au middleware
`visitors: new VisitorFactory({ trustedProxies: [...] })` plutôt que de vous
fier à `trust proxy`, que le pare-feu ne lit pas.

## Fastify {#fastify}

Les hooks de Fastify exposent les objets Node bruts sous `request.raw` et
`reply.raw`. Lorsque le pare-feu répond, indiquez à Fastify que la réponse est
terminée :

```js
import Fastify from 'fastify';

const fastify = Fastify();
const shield = new Shield(options);

fastify.addHook('onRequest', async (request, reply) => {
  if (await shield.handle(request.raw, reply.raw)) {
    reply.hijack();
  }
});

fastify.get('/', async () => 'Hello');
await fastify.listen({ port: 3000 });
```

Le formulaire de défi est lu depuis le flux dans `onRequest`, avant que Fastify
n'analyse les corps de requête ; aucun analyseur de type de contenu n'est donc
nécessaire pour lui.

## Koa {#koa}

```js
import Koa from 'koa';

const app = new Koa();
const shield = new Shield(options);

app.use(async (ctx, next) => {
  if (await shield.handle(ctx.req, ctx.res)) {
    ctx.respond = false; // the firewall answered on ctx.res
    return;
  }

  await next();
});

app.use((ctx) => {
  ctx.body = 'Hello';
});
app.listen(3000);
```

## Hono sur Node {#hono-on-node}

Avec `@hono/node-server`, les objets Node se trouvent dans `c.env.incoming` et
`c.env.outgoing` :

```js
import { serve } from '@hono/node-server';
import { RESPONSE_ALREADY_SENT } from '@hono/node-server/utils/response';
import { Hono } from 'hono';

const app = new Hono();
const shield = new Shield(options);

app.use(async (c, next) => {
  if (await shield.handle(c.env.incoming, c.env.outgoing)) {
    return RESPONSE_ALREADY_SENT;
  }

  await next();
});

app.get('/', (c) => c.text('Hello'));
serve({ fetch: app.fetch, port: 3000 });
```

## NestJS {#nestjs}

Sur la plateforme Express par défaut, enregistrez le middleware connect avant
`listen()` :

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Sur la plateforme Fastify, ajoutez le hook Fastify ci-dessus à
`app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

Le middleware de Next.js (proxy dans Next.js 16) reçoit une `Request` Web, et
non les `req` et `res` de Node, quel que soit le runtime. Utilisez plutôt un
serveur personnalisé :

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Lire le verdict {#reading-the-verdict}

`verdictOf(req)` donne le verdict d'une requête que le pare-feu a laissée
passer, par exemple pour la journaliser ou pour épargner du travail aux robots
de confiance ; dans Fastify, passez `request.raw`, dans Koa `ctx.req`, dans Hono
`c.env.incoming`. Voir [Le middleware](middleware.md#reading-the-verdict).

## Voir aussi {#see-also}

- [Le middleware](middleware.md#options) : toutes les options du middleware.
- [Fonctionnement](how-it-works.md).
