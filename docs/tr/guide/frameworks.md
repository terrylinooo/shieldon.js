# Framework'ler

[Tüm dokümantasyon](README.md)

Güvenlik duvarı yalnızca Node'un request ve response nesnelerine ihtiyaç
duyar; bu yüzden `node:http` üzerinde çalışan her framework'e bir adaptör
paketi olmadan takılır. Bu sayfa, middleware'in Express, Fastify, Koa,
Hono, NestJS ve Next.js içinde nereye konacağını gösterir. `firewall`,
`captcha` ve `resolve` nesnelerini [Kurulum](installation.md#protect-your-server)
sayfasında olduğu gibi başlangıçta bir kez oluşturun ve middleware'i
rotalarınızdan, statik dosyalarınızdan ve gövde ayrıştırıcılarınızdan (body
parser) önce, en başa koyun (middleware doğrulama formunu kendisi okur ya
da önce bir ayrıştırıcı çalıştıysa `req.body` değerini alır).

Middleware doğrulama formunun POST isteğini kendisi yanıtlar ve bunu
istemci başına dakikada 10 gönderimle sınırlar (`challengeLimit`);
uygulama birden fazla süreç olarak çalıştığında (bir küme (cluster), PM2, birden
fazla konteyner), sınırın hepsinde geçerli olması için paylaşılan
`counters` deposunu da verin: `{ firewall, captcha, resolve, counters }`.
Bu yol için framework'ün kendi hız sınırlayıcısına gerek yoktur.

Aşağıdaki her tarif şunu varsayar:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express ve connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Güvenlik duvarının veya bir deponun hatası `next(error)` üzerinden
Express'in hata işleyicisine gider. Bir proxy'nin arkasında,
güvenlik duvarının okumadığı `trust proxy` ayarına güvenmek yerine
middleware'e `visitors: new VisitorFactory({ trustedProxies: [...] })`
verin.

## Fastify {#fastify}

Fastify'ın hook'ları ham Node nesnelerini `request.raw` ve `reply.raw`
olarak verir. Güvenlik duvarı yanıt verdiğinde Fastify'a yanıtın
tamamlandığını bildirin:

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

Doğrulama formu, Fastify gövdeleri ayrıştırmadan önce `onRequest` içinde
akıştan (stream) okunur; bu yüzden onun için bir content-type
ayrıştırıcısına gerek yoktur.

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

## Node üzerinde Hono {#hono-on-node}

`@hono/node-server` ile Node nesneleri `c.env.incoming` ve
`c.env.outgoing` içindedir:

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

Varsayılan Express platformunda connect middleware'ini `listen()`
çağrısından önce kaydedin:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Fastify platformunda yukarıdaki Fastify hook'unu
`app.getHttpAdapter().getInstance()` üzerine ekleyin.

## Next.js {#next-js}

Next.js middleware'i (Next.js 16'da proxy), her iki çalışma ortamında da
Node'un `req` ve `res` nesnelerini değil, bir Web `Request` nesnesini
alır. Bunun yerine özel bir sunucu kullanın:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Kararı okuma {#reading-the-verdict}

`verdictOf(req)`, güvenlik duvarının geçirdiği bir isteğin kararını verir;
örneğin onu günlüğe kaydetmek veya güvenilir tarayıcılar için bazı işleri
atlamak için. Fastify'da `request.raw`, Koa'da `ctx.req`, Hono'da
`c.env.incoming` verin. Bkz. [Middleware](middleware.md#reading-the-verdict).

## Ayrıca bkz. {#see-also}

- [Middleware](middleware.md#options): middleware'in tüm seçenekleri.
- [Nasıl çalışır](how-it-works.md).
