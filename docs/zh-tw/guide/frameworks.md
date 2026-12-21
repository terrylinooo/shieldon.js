# 框架整合

[所有文件](README.md)

防火牆只需要 Node 的 request 與 response，因此任何執行於 `node:http` 之上的框架都能直接接入，不需要額外的轉接套件。本頁說明在 Express、Fastify、Koa、Hono、NestJS 與 Next.js 中，中介軟體應該放在哪裡。請依照[安裝指南](installation.md#protect-your-server)，在啟動時建立一次 `firewall`、`captcha` 與 `resolve`，並將中介軟體放在最前面，位於路由、靜態檔案與 body parser 之前（中介軟體會自行讀取驗證表單；若 parser 先執行過，則直接採用 `req.body`）。

中介軟體會自行處理驗證表單的 POST，並將每個用戶端限制為每分鐘 10 次送出（`challengeLimit`）；當應用程式以多個行程執行時（cluster、PM2、多個容器），請一併傳入共用的 `counters` 儲存區，讓這項限制在各行程之間都能成立：`{ firewall, captcha, resolve, counters }`。這條路徑不需要再另外使用框架本身的速率限制器。

以下每個範例都假設：

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express 與 connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

防火牆或儲存區發生錯誤時，會透過 `next(error)` 交給 Express 的錯誤處理器。若位於代理伺服器後方，請傳給中介軟體 `visitors: new VisitorFactory({ trustedProxies: [...] })`，而不要依賴 `trust proxy`，因為防火牆不會讀取這項設定。

## Fastify {#fastify}

Fastify 的 hook 會以 `request.raw` 與 `reply.raw` 提供原始的 Node 物件。當防火牆已經回應時，要告訴 Fastify 這次回應已經完成：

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

驗證表單是在 `onRequest` 中、Fastify 解析 body 之前從串流讀取的，因此不需要為它設定 content-type parser。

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

## 在 Node 上執行 Hono {#hono-on-node}

使用 `@hono/node-server` 時，Node 物件位於 `c.env.incoming` 與 `c.env.outgoing`：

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

在預設的 Express 平台上，請於 `listen()` 之前註冊 connect 中介軟體：

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

在 Fastify 平台上，則將上方的 Fastify hook 加到 `app.getHttpAdapter().getInstance()`。

## Next.js {#next-js}

Next.js 的 middleware（在 Next.js 16 中稱為 proxy）不論在哪一種 runtime 上，接收到的都是 Web `Request`，而不是 Node 的 `req` 與 `res`。請改用自訂伺服器：

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## 讀取判定結果 {#reading-the-verdict}

`verdictOf(req)` 會傳回防火牆放行之請求的判定結果，例如可用來記錄日誌，或對受信任的爬蟲略過某些處理；在 Fastify 中請傳入 `request.raw`，在 Koa 中傳入 `ctx.req`，在 Hono 中傳入 `c.env.incoming`。請參閱[中介軟體](middleware.md#reading-the-verdict)。

## 延伸閱讀 {#see-also}

- [中介軟體](middleware.md#options)：中介軟體的所有選項。
- [運作原理](how-it-works.md)。
