# 框架集成

[全部文档](README.md)

防火墙只需要 Node 的 request 与 response 对象，因此无需任何适配包，就能接入任何运行在 `node:http` 之上的框架。本页说明在 Express、Fastify、Koa、Hono、NestJS 和 Next.js 中中间件应放在哪里。请像[安装](installation.md#protect-your-server)中那样，在启动时一次性创建 `firewall`、`captcha` 和 `resolve`，并将中间件放在最前面，位于路由、静态文件和请求体解析器之前（中间件会自行读取质询表单；如果解析器已先运行，则直接使用 `req.body`）。

中间件会自行处理质询表单的 POST 请求，并将其限制为每个客户端每分钟 10 次（`challengeLimit`）；当应用以多个进程运行时（cluster、PM2、多个容器），请同时传入共享的 `counters` 存储，使该限制在所有进程之间生效：`{ firewall, captcha, resolve, counters }`。该路径不需要再使用框架自带的限流器。

下面每个示例都假定已有：

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express 与 connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

防火墙或存储发生的故障会通过 `next(error)` 交给 Express 的错误处理器。位于代理之后时，请为中间件传入 `visitors: new VisitorFactory({ trustedProxies: [...] })`，而不要依赖 `trust proxy`，因为防火墙不会读取该设置。

## Fastify {#fastify}

Fastify 的钩子以 `request.raw` 和 `reply.raw` 提供原始的 Node 对象。当防火墙已作出响应时，请告知 Fastify 该响应已完成：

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

质询表单在 `onRequest` 中直接从数据流读取，早于 Fastify 解析请求体，因此无需为它配置 content-type 解析器。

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

## 在 Node 上运行 Hono {#hono-on-node}

使用 `@hono/node-server` 时，Node 对象位于 `c.env.incoming` 和 `c.env.outgoing`：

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

在默认的 Express 平台上，请在 `listen()` 之前注册 connect 中间件：

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

在 Fastify 平台上，请将上文的 Fastify 钩子添加到 `app.getHttpAdapter().getInstance()`。

## Next.js {#next-js}

无论在哪种运行时下，Next.js 中间件（Next.js 16 中称为 proxy）接收的都是 Web `Request`，而不是 Node 的 `req` 和 `res`。请改用自定义服务器：

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## 读取裁决结果 {#reading-the-verdict}

`verdictOf(req)` 可获取防火墙已放行请求的裁决结果，例如用于记录日志，或为可信爬虫跳过部分处理；在 Fastify 中传入 `request.raw`，在 Koa 中传入 `ctx.req`，在 Hono 中传入 `c.env.incoming`。请参阅[中间件](middleware.md#reading-the-verdict)。

## 另请参阅 {#see-also}

- [中间件](middleware.md#options)：中间件的全部选项。
- [工作原理](how-it-works.md)。
