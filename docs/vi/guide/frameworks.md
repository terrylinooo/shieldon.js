# Framework

[Tất cả tài liệu](README.md)

Tường lửa chỉ cần request và response của Node, nên nó gắn được vào bất kỳ
framework nào chạy trên `node:http` mà không cần gói adapter nào. Trang này
cho biết nên đặt middleware ở đâu trong Express, Fastify, Koa, Hono, NestJS
và Next.js. Hãy tạo `firewall`, `captcha` và `resolve` một lần khi khởi động,
như trong [Cài đặt](installation.md#protect-your-server), và đặt middleware
lên đầu tiên, trước các route, tệp tĩnh và bộ phân tích body (middleware tự
đọc biểu mẫu thử thách, hoặc lấy `req.body` khi một bộ phân tích đã chạy
trước đó).

Middleware tự trả lời yêu cầu POST của biểu mẫu thử thách và giới hạn ở 10
lần gửi mỗi phút cho mỗi client (`challengeLimit`); khi ứng dụng chạy trên
nhiều tiến trình (một cluster, PM2, nhiều container), hãy truyền thêm kho
`counters` dùng chung để giới hạn này có hiệu lực trên tất cả các tiến trình:
`{ firewall, captcha, resolve, counters }`. Bạn không cần bộ giới hạn tốc độ
riêng của framework cho đường dẫn này.

Mỗi ví dụ bên dưới giả định:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express và connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Lỗi của tường lửa hoặc của một kho lưu trữ sẽ được chuyển tới trình xử lý
lỗi của Express qua `next(error)`. Khi chạy phía sau proxy, hãy truyền cho
middleware `visitors: new VisitorFactory({ trustedProxies: [...] })` thay vì
dựa vào `trust proxy`, vì tường lửa không đọc thiết lập này.

## Fastify {#fastify}

Các hook của Fastify cung cấp đối tượng Node gốc qua `request.raw` và
`reply.raw`. Khi tường lửa đã trả lời, hãy báo cho Fastify biết phản hồi đã
xong:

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

Biểu mẫu thử thách được đọc từ stream trong `onRequest`, trước khi Fastify
phân tích body, nên không cần bộ phân tích content-type nào cho nó.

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

## Hono trên Node {#hono-on-node}

Với `@hono/node-server`, các đối tượng Node nằm trong `c.env.incoming` và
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

Trên nền tảng Express mặc định, hãy đăng ký middleware connect trước
`listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Trên nền tảng Fastify, hãy thêm hook Fastify ở trên vào
`app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

Middleware của Next.js (proxy trong Next.js 16) nhận một `Request` theo chuẩn
Web, chứ không phải `req` và `res` của Node, trên cả hai runtime. Thay vào đó,
hãy dùng một custom server:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Đọc phán quyết {#reading-the-verdict}

`verdictOf(req)` trả về phán quyết của một yêu cầu mà tường lửa đã cho qua,
chẳng hạn để ghi nhật ký hoặc bỏ qua một số xử lý cho các trình thu thập dữ
liệu đáng tin cậy; trong Fastify hãy truyền `request.raw`, trong Koa là
`ctx.req`, trong Hono là `c.env.incoming`. Xem
[Middleware](middleware.md#reading-the-verdict).

## Xem thêm {#see-also}

- [Middleware](middleware.md#options): mọi tùy chọn của middleware.
- [Cách hoạt động](how-it-works.md).
