# Framework

[Semua dokumentasi](README.md)

Firewall hanya membutuhkan request dan response milik Node, sehingga dapat
dipasang di framework apa pun yang berjalan di atas `node:http` tanpa paket
adaptor. Halaman ini menunjukkan di mana middleware diletakkan pada Express,
Fastify, Koa, Hono, NestJS, dan Next.js. Buat `firewall`, `captcha`, dan
`resolve` sekali saat aplikasi dimulai, seperti di
[Instalasi](installation.md#protect-your-server), lalu letakkan middleware
paling awal, sebelum rute, berkas statis, dan body parser Anda (middleware
membaca sendiri formulir tantangan, atau mengambil `req.body` jika sebuah
parser sudah berjalan lebih dulu).

Middleware menangani sendiri POST dari formulir tantangan dan membatasinya
hingga 10 kiriman per menit per klien (`challengeLimit`); jika aplikasi
berjalan sebagai beberapa proses (cluster, PM2, beberapa container), berikan
juga store `counters` bersama agar batas tersebut berlaku di semua
proses: `{ firewall, captcha, resolve, counters }`. Rate limiter bawaan
framework tidak diperlukan untuk jalur tersebut.

Setiap resep di bawah ini mengasumsikan:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express dan connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Kegagalan pada firewall atau sebuah store diteruskan ke error handler Express
melalui `next(error)`. Di balik proxy, berikan middleware
`visitors: new VisitorFactory({ trustedProxies: [...] })` alih-alih
mengandalkan `trust proxy`, yang tidak dibaca oleh firewall.

## Fastify {#fastify}

Hook Fastify menyediakan objek Node mentah sebagai `request.raw` dan
`reply.raw`. Ketika firewall sudah menjawab, beri tahu Fastify bahwa balasan
sudah selesai:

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

Formulir tantangan dibaca dari stream di `onRequest`, sebelum Fastify mem-parse
body, sehingga tidak diperlukan content-type parser untuknya.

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

## Hono di Node {#hono-on-node}

Dengan `@hono/node-server`, objek Node berada di `c.env.incoming` dan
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

Pada platform Express bawaan, daftarkan middleware connect sebelum
`listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Pada platform Fastify, tambahkan hook Fastify di atas ke
`app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

Middleware Next.js (proxy di Next.js 16) menerima `Request` Web, bukan `req`
dan `res` milik Node, di runtime mana pun. Gunakan custom server sebagai
gantinya:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Membaca putusan {#reading-the-verdict}

`verdictOf(req)` memberikan putusan atas permintaan yang diloloskan firewall,
misalnya untuk mencatatnya atau melewati pekerjaan tertentu bagi crawler
tepercaya; di Fastify berikan `request.raw`, di Koa `ctx.req`, di Hono
`c.env.incoming`. Lihat [Middleware](middleware.md#reading-the-verdict).

## Lihat juga {#see-also}

- [Middleware](middleware.md#options): semua opsi middleware.
- [Cara kerja](how-it-works.md).
