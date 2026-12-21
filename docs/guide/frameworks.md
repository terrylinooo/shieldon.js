# Frameworks

[All documentation](README.md)

The firewall needs only Node's request and response, so it plugs into any
framework that runs on `node:http` without an adapter package. This page
shows where the middleware goes in Express, Fastify, Koa, Hono, NestJS
and Next.js. Build the `firewall`, `captcha` and `resolve` once at
start-up, as in [Installation](installation.md#protect-your-server), and
put the middleware first, before your routes, static files and body
parsers (the middleware reads the challenge form itself, or takes
`req.body` when a parser ran first).

The middleware answers the challenge form's POST itself and limits it to
10 posts a minute per client (`challengeLimit`); when the app runs as
several processes (a cluster, PM2, several containers), pass the shared
`counters` store too, so the limit holds across them:
`{ firewall, captcha, resolve, counters }`. A rate limiter of the
framework's own is not needed for that path.

Each recipe below assumes:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http`

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express and connect

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

A failure of the firewall or a store goes to Express's error handler
through `next(error)`. Behind a proxy, give the middleware
`visitors: new VisitorFactory({ trustedProxies: [...] })` rather than
relying on `trust proxy`, which the firewall does not read.

## Fastify

Fastify's hooks give the raw Node objects as `request.raw` and
`reply.raw`. When the firewall answers, tell Fastify the reply is done:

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

The challenge form is read from the stream in `onRequest`, before
Fastify parses bodies, so no content-type parser is needed for it.

## Koa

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

## Hono on Node

With `@hono/node-server`, the Node objects are in `c.env.incoming` and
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

## NestJS

On the default Express platform, register the connect middleware before
`listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

On the Fastify platform, add the Fastify hook above to
`app.getHttpAdapter().getInstance()`.

## Next.js

Next.js middleware (proxy in Next.js 16) receives a Web `Request`, not
Node's `req` and `res`, on either runtime. Use a custom server instead:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Reading the verdict

`verdictOf(req)` gives the verdict of a request the firewall let through,
for example to log it or to skip work for trusted crawlers; in Fastify
pass `request.raw`, in Koa `ctx.req`, in Hono `c.env.incoming`. See
[The middleware](middleware.md#reading-the-verdict).

## See also

- [The middleware](middleware.md#options): every option of the
  middleware.
- [How it works](how-it-works.md).
