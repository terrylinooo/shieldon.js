# フレームワーク

[すべてのドキュメント](README.md)

ファイアウォールが必要とするのは Node のリクエストとレスポンスだけなので、`node:http` 上で動作するフレームワークであれば、アダプターパッケージなしで組み込めます。このページでは、Express、Fastify、Koa、Hono、NestJS、Next.js でミドルウェアをどこに置くかを示します。`firewall`、`captcha`、`resolve` は[インストール](installation.md#protect-your-server)と同様に起動時に一度だけ構築し、ミドルウェアはルート、静的ファイル、ボディパーサーよりも前、最初に配置してください（ミドルウェアはチャレンジフォームを自分で読み取ります。パーサーが先に実行された場合は `req.body` を使います）。

ミドルウェアはチャレンジフォームの POST に自ら応答し、クライアントあたり 1 分間に 10 回の送信に制限します（`challengeLimit`）。アプリを複数のプロセス（クラスター、PM2、複数のコンテナ）で実行する場合は、共有の `counters` ストアも渡して、プロセス間で制限が保たれるようにしてください：`{ firewall, captcha, resolve, counters }`。このパスのためにフレームワーク独自のレートリミッターを用意する必要はありません。

以下の各レシピは、次のコードを前提としています：

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express と connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

ファイアウォールやストアで発生したエラーは、`next(error)` を通じて Express のエラーハンドラーに渡されます。プロキシの背後では、ファイアウォールが参照しない `trust proxy` に頼るのではなく、ミドルウェアに `visitors: new VisitorFactory({ trustedProxies: [...] })` を渡してください。

## Fastify {#fastify}

Fastify のフックでは、Node の生のオブジェクトが `request.raw` と `reply.raw` として渡されます。ファイアウォールが応答した場合は、レスポンスが完了したことを Fastify に伝えます：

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

チャレンジフォームは、Fastify がボディを解析する前の `onRequest` でストリームから読み取られるため、そのための content-type パーサーは不要です。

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

## Node 上の Hono {#hono-on-node}

`@hono/node-server` を使う場合、Node のオブジェクトは `c.env.incoming` と `c.env.outgoing` にあります：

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

デフォルトの Express プラットフォームでは、`listen()` の前に connect ミドルウェアを登録します：

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Fastify プラットフォームでは、上記の Fastify フックを `app.getHttpAdapter().getInstance()` に追加します。

## Next.js {#next-js}

Next.js のミドルウェア（Next.js 16 では proxy）は、どちらのランタイムでも Node の `req` と `res` ではなく Web の `Request` を受け取ります。代わりにカスタムサーバーを使用してください：

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## 判定の読み取り {#reading-the-verdict}

`verdictOf(req)` は、ファイアウォールが通過させたリクエストの判定を返します。ログへの記録や、信頼されたクローラーに対する処理の省略などに使えます。Fastify では `request.raw`、Koa では `ctx.req`、Hono では `c.env.incoming` を渡してください。[ミドルウェア](middleware.md#reading-the-verdict)を参照してください。

## 関連項目 {#see-also}

- [ミドルウェア](middleware.md#options)：ミドルウェアのすべてのオプション。
- [動作の仕組み](how-it-works.md)。
