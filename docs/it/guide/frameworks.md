# Framework

[Tutta la documentazione](README.md)

Il firewall ha bisogno solo della richiesta e della risposta di Node, quindi si
integra in qualsiasi framework che gira su `node:http` senza un pacchetto
adattatore. Questa pagina mostra dove va inserito il middleware in Express,
Fastify, Koa, Hono, NestJS e Next.js. Crea `firewall`, `captcha` e `resolve`
una sola volta all'avvio, come in [Installazione](installation.md#protect-your-server),
e metti il middleware per primo, prima delle rotte, dei file statici e dei
body parser (il middleware legge da solo il modulo di sfida, oppure usa
`req.body` quando un parser è già stato eseguito).

Il middleware risponde da solo al POST del modulo di sfida e lo limita a
10 invii al minuto per client (`challengeLimit`); quando l'applicazione gira
su più processi (un cluster, PM2, più container), passa anche lo store
condiviso `counters`, così il limite vale per tutti:
`{ firewall, captcha, resolve, counters }`. Per quel percorso non serve un
rate limiter del framework.

Ogni esempio qui sotto presuppone:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express e connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Un errore del firewall o di uno store arriva al gestore degli errori di
Express tramite `next(error)`. Dietro un proxy, passa al middleware
`visitors: new VisitorFactory({ trustedProxies: [...] })` invece di
affidarti a `trust proxy`, che il firewall non legge.

## Fastify {#fastify}

Gli hook di Fastify forniscono gli oggetti Node originali come `request.raw`
e `reply.raw`. Quando risponde il firewall, comunica a Fastify che la
risposta è conclusa:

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

Il modulo di sfida viene letto dallo stream in `onRequest`, prima che
Fastify analizzi i body, quindi non serve alcun content-type parser.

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

## Hono su Node {#hono-on-node}

Con `@hono/node-server`, gli oggetti Node si trovano in `c.env.incoming` e
`c.env.outgoing`:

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

Sulla piattaforma Express predefinita, registra il middleware connect prima
di `listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Sulla piattaforma Fastify, aggiungi l'hook Fastify visto sopra a
`app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

Il middleware di Next.js (proxy in Next.js 16) riceve una `Request` Web, non
i `req` e `res` di Node, su entrambi i runtime. Usa invece un server
personalizzato:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Leggere il verdetto {#reading-the-verdict}

`verdictOf(req)` restituisce il verdetto di una richiesta che il firewall ha
lasciato passare, per esempio per registrarla nei log o per evitare lavoro
inutile con i crawler attendibili; in Fastify passa `request.raw`, in Koa
`ctx.req`, in Hono `c.env.incoming`. Consulta
[Il middleware](middleware.md#reading-the-verdict).

## Vedi anche {#see-also}

- [Il middleware](middleware.md#options): tutte le opzioni del
  middleware.
- [Come funziona](how-it-works.md).
