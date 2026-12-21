# Frameworks

[Toda la documentación](README.md)

El firewall solo necesita la petición y la respuesta de Node, así que se
integra en cualquier framework que funcione sobre `node:http` sin ningún
paquete adaptador. Esta página muestra dónde va el middleware en Express,
Fastify, Koa, Hono, NestJS y Next.js. Crea `firewall`, `captcha` y
`resolve` una sola vez al arrancar, como en
[Instalación](installation.md#protect-your-server), y coloca el middleware
en primer lugar, antes de tus rutas, archivos estáticos y analizadores del
cuerpo (el middleware lee él mismo el formulario de desafío, o toma
`req.body` cuando un analizador se ha ejecutado antes).

El middleware responde él mismo al POST del formulario de desafío y lo
limita a 10 envíos por minuto por cliente (`challengeLimit`); cuando la
aplicación se ejecuta en varios procesos (un clúster, PM2, varios
contenedores), pasa también el almacén `counters` compartido, para que el
límite se mantenga entre todos ellos:
`{ firewall, captcha, resolve, counters }`. No hace falta un limitador de
tasa propio del framework para esa ruta.

Cada receta de abajo da por hecho:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express y connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Un fallo del firewall o de un almacén llega al manejador de errores de
Express a través de `next(error)`. Detrás de un proxy, pasa al middleware
`visitors: new VisitorFactory({ trustedProxies: [...] })` en lugar de
depender de `trust proxy`, que el firewall no lee.

## Fastify {#fastify}

Los hooks de Fastify exponen los objetos nativos de Node como
`request.raw` y `reply.raw`. Cuando el firewall responde, indica a Fastify
que la respuesta ya está hecha:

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

El formulario de desafío se lee del stream en `onRequest`, antes de que
Fastify analice los cuerpos, así que no necesita ningún analizador de
content-type.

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

## Hono en Node {#hono-on-node}

Con `@hono/node-server`, los objetos de Node están en `c.env.incoming` y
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

En la plataforma Express predeterminada, registra el middleware de connect
antes de `listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

En la plataforma Fastify, añade el hook de Fastify de arriba a
`app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

El middleware de Next.js (proxy en Next.js 16) recibe un `Request` web, no
los `req` y `res` de Node, en cualquiera de los dos runtimes. Usa en su
lugar un servidor personalizado:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Leer el veredicto {#reading-the-verdict}

`verdictOf(req)` devuelve el veredicto de una petición que el firewall dejó
pasar, por ejemplo para registrarla o para ahorrarse trabajo con los
rastreadores de confianza; en Fastify pasa `request.raw`, en Koa `ctx.req`
y en Hono `c.env.incoming`. Consulta
[El middleware](middleware.md#reading-the-verdict).

## Consulta también {#see-also}

- [El middleware](middleware.md#options): todas las opciones del
  middleware.
- [Cómo funciona](how-it-works.md).
