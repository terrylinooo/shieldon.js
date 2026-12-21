# Фреймворки

[Вся документация](README.md)

Файрволу нужны только объекты запроса и ответа Node, поэтому он
подключается к любому фреймворку, работающему поверх `node:http`, без
пакета-адаптера. На этой странице показано, где размещается middleware в
Express, Fastify, Koa, Hono, NestJS и Next.js. Создайте `firewall`, `captcha`
и `resolve` один раз при запуске, как описано в разделе
[Установка](installation.md#protect-your-server), и подключите middleware
первым — перед маршрутами, статическими файлами и парсерами тела запроса
(middleware само читает форму проверки или берёт `req.body`, если парсер уже
отработал).

Middleware само отвечает на POST-запрос формы проверки и ограничивает его
10 отправками в минуту на клиента (`challengeLimit`); если приложение работает
в нескольких процессах (кластер, PM2, несколько контейнеров), передайте также
общее хранилище `counters`, чтобы ограничение действовало для всех процессов:
`{ firewall, captcha, resolve, counters }`. Собственный ограничитель частоты
запросов фреймворка для этого пути не нужен.

В каждом из приведённых ниже рецептов предполагается:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express и connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Сбой файрвола или хранилища передаётся в обработчик ошибок Express
через `next(error)`. За прокси передайте middleware
`visitors: new VisitorFactory({ trustedProxies: [...] })`, а не полагайтесь
на `trust proxy`: файрвол этот параметр не читает.

## Fastify {#fastify}

Хуки Fastify предоставляют исходные объекты Node как `request.raw` и
`reply.raw`. Когда файрвол отвечает сам, сообщите Fastify, что ответ
уже отправлен:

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

Форма проверки читается из потока в `onRequest`, до того как Fastify разберёт
тело запроса, поэтому парсер content-type для неё не нужен.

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

## Hono на Node {#hono-on-node}

При использовании `@hono/node-server` объекты Node находятся в
`c.env.incoming` и `c.env.outgoing`:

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

На платформе Express, используемой по умолчанию, зарегистрируйте
connect-middleware до вызова `listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

На платформе Fastify добавьте приведённый выше хук Fastify к
`app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

Middleware Next.js (proxy в Next.js 16) получает Web-объект `Request`, а не
`req` и `res` Node, в любой из сред выполнения. Вместо него используйте
собственный сервер:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Чтение вердикта {#reading-the-verdict}

`verdictOf(req)` возвращает вердикт для запроса, который файрвол
пропустил, — например, чтобы записать его в журнал или пропустить лишнюю
работу для доверенных краулеров; в Fastify передайте `request.raw`, в Koa —
`ctx.req`, в Hono — `c.env.incoming`. См. раздел
[Middleware](middleware.md#reading-the-verdict).

## См. также {#see-also}

- [Middleware](middleware.md#options): все параметры middleware.
- [Принцип работы](how-it-works.md).
