# أطر العمل

[جميع الوثائق](README.md)

لا يحتاج جدار الحماية إلا إلى كائنَي الطلب والاستجابة في Node، لذا يمكن توصيله بأي إطار عمل يعمل فوق `node:http` دون حزمة محوِّل. تبيّن هذه الصفحة موضع البرمجية الوسيطة في Express وFastify وKoa وHono وNestJS وNext.js. أنشئ `firewall` و`captcha` و`resolve` مرة واحدة عند بدء التشغيل، كما في [التثبيت](installation.md#protect-your-server)، وضع البرمجية الوسيطة أولًا، قبل مساراتك والملفات الثابتة ومحلّلات جسم الطلب (فالبرمجية الوسيطة تقرأ نموذج التحدي بنفسها، أو تأخذ `req.body` إذا عمل محلّل قبلها).

تجيب البرمجية الوسيطة بنفسها على طلب POST الخاص بنموذج التحدي، وتحدّه بـ 10 إرسالات في الدقيقة لكل عميل (`challengeLimit`)؛ وعندما يعمل التطبيق في عدة عمليات (عنقود cluster، أو PM2، أو عدة حاويات)، مرّر أيضًا مخزن `counters` المشترك، لكي يسري الحد عليها جميعًا: `{ firewall, captcha, resolve, counters }`. ولا حاجة إلى محدِّد معدّل خاص بإطار العمل لهذا المسار.

تفترض كل وصفة أدناه ما يلي:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express وconnect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

يذهب أي إخفاق في جدار الحماية أو في أحد المخازن إلى معالج الأخطاء في Express عبر `next(error)`. وخلف وكيل، أعطِ البرمجية الوسيطة `visitors: new VisitorFactory({ trustedProxies: [...] })` بدلًا من الاعتماد على `trust proxy`، الذي لا يقرؤه جدار الحماية.

## Fastify {#fastify}

تعطي خطافات Fastify كائنات Node الخام على هيئة `request.raw` و`reply.raw`. وعندما يجيب جدار الحماية، أخبر Fastify بأن الرد قد انتهى:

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

يُقرأ نموذج التحدي من التدفق في `onRequest`، قبل أن يحلّل Fastify أجسام الطلبات، لذا لا حاجة إلى محلّل content-type من أجله.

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

## Hono على Node {#hono-on-node}

مع `@hono/node-server`، تكون كائنات Node في `c.env.incoming` و`c.env.outgoing`:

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

على منصة Express الافتراضية، سجّل البرمجية الوسيطة بأسلوب connect قبل `listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

وعلى منصة Fastify، أضف خطاف Fastify المذكور أعلاه إلى `app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

تستقبل البرمجية الوسيطة في Next.js (‏proxy في Next.js 16) كائن `Request` من Web، لا `req` و`res` من Node، أيًا كانت بيئة التشغيل. لذا استخدم خادمًا مخصّصًا بدلًا منها:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## قراءة الحكم {#reading-the-verdict}

تعطي `verdictOf(req)` حكم الطلب الذي سمح جدار الحماية بمروره، مثلًا لتسجيله أو لتخطّي بعض العمل للزواحف الموثوقة؛ ففي Fastify مرّر `request.raw`، وفي Koa ‏`ctx.req`، وفي Hono ‏`c.env.incoming`. راجع [البرمجية الوسيطة](middleware.md#reading-the-verdict).

## انظر أيضًا {#see-also}

- [البرمجية الوسيطة](middleware.md#options): كل خيارات البرمجية الوسيطة.
- [آلية العمل](how-it-works.md).
