# 프레임워크

[전체 문서](README.md)

방화벽은 Node의 요청(request)과 응답(response)만 있으면 되므로, 어댑터 패키지 없이도 `node:http` 위에서 동작하는 모든 프레임워크에 연결할 수 있습니다. 이 페이지는 Express, Fastify, Koa, Hono, NestJS, Next.js에서 미들웨어를 어디에 두는지 보여 줍니다. [설치](installation.md#protect-your-server)에서처럼 시작 시점에 `firewall`, `captcha`, `resolve`를 한 번만 만들고, 미들웨어를 라우트, 정적 파일, 본문 파서(body parser)보다 앞에 맨 먼저 두세요(미들웨어는 챌린지 폼을 직접 읽거나, 파서가 먼저 실행된 경우 `req.body`를 사용합니다).

미들웨어는 챌린지 폼의 POST를 직접 처리하며, 클라이언트당 분당 10회로 제한합니다(`challengeLimit`). 앱이 여러 프로세스(클러스터, PM2, 여러 컨테이너)로 실행된다면 공유 `counters` 저장소도 함께 전달해 이 제한이 프로세스 전체에 걸쳐 유지되도록 하세요: `{ firewall, captcha, resolve, counters }`. 이 경로를 위해 프레임워크 자체의 속도 제한기(rate limiter)는 필요하지 않습니다.

아래의 각 예제는 다음을 전제로 합니다.

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express와 connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

방화벽이나 저장소에서 발생한 오류는 `next(error)`를 통해 Express의 오류 처리기로 전달됩니다. 프록시 뒤에서는 방화벽이 읽지 않는 `trust proxy`에 의존하지 말고, 미들웨어에 `visitors: new VisitorFactory({ trustedProxies: [...] })`를 전달하세요.

## Fastify {#fastify}

Fastify의 훅은 원시 Node 객체를 `request.raw`와 `reply.raw`로 제공합니다. 방화벽이 응답한 경우 Fastify에 응답이 끝났음을 알려 주세요.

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

챌린지 폼은 Fastify가 본문을 파싱하기 전인 `onRequest`에서 스트림으로부터 읽히므로, 이를 위한 content-type 파서는 필요하지 않습니다.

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

## Node에서 Hono 사용하기 {#hono-on-node}

`@hono/node-server`를 사용하면 Node 객체는 `c.env.incoming`과 `c.env.outgoing`에 있습니다.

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

기본 Express 플랫폼에서는 `listen()` 전에 connect 미들웨어를 등록합니다.

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Fastify 플랫폼에서는 위의 Fastify 훅을 `app.getHttpAdapter().getInstance()`에 추가하세요.

## Next.js {#next-js}

Next.js 미들웨어(Next.js 16에서는 proxy)는 어느 런타임에서든 Node의 `req`와 `res`가 아닌 Web `Request`를 받습니다. 대신 커스텀 서버를 사용하세요.

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## 판정 읽기 {#reading-the-verdict}

`verdictOf(req)`는 방화벽이 통과시킨 요청의 판정을 돌려줍니다. 예를 들어 이를 로그로 남기거나, 신뢰할 수 있는 크롤러에 대해서는 일부 작업을 건너뛰는 데 쓸 수 있습니다. Fastify에서는 `request.raw`, Koa에서는 `ctx.req`, Hono에서는 `c.env.incoming`을 전달하세요. [미들웨어](middleware.md#reading-the-verdict)를 참고하세요.

## 참고 {#see-also}

- [미들웨어](middleware.md#options): 미들웨어의 모든 옵션.
- [동작 방식](how-it-works.md).
