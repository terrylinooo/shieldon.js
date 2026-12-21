# Frameworks

[Gesamte Dokumentation](README.md)

Die Firewall benötigt nur Request und Response von Node, daher lässt sie sich
ohne Adapterpaket in jedes Framework einbinden, das auf `node:http` läuft.
Diese Seite zeigt, wo die Middleware in Express, Fastify, Koa, Hono, NestJS
und Next.js hingehört. Erstellen Sie `firewall`, `captcha` und `resolve`
einmalig beim Start, wie unter [Installation](installation.md#protect-your-server)
beschrieben, und setzen Sie die Middleware an die erste Stelle, vor Ihre
Routen, statischen Dateien und Body-Parser (die Middleware liest das
Challenge-Formular selbst oder übernimmt `req.body`, wenn zuvor ein Parser
gelaufen ist).

Die Middleware beantwortet den POST des Challenge-Formulars selbst und
begrenzt ihn auf 10 Übermittlungen pro Minute und Client (`challengeLimit`).
Läuft die Anwendung in mehreren Prozessen (ein Cluster, PM2, mehrere
Container), übergeben Sie zusätzlich den gemeinsamen `counters`-Store, damit
das Limit prozessübergreifend gilt:
`{ firewall, captcha, resolve, counters }`. Ein eigener Rate-Limiter des
Frameworks ist für diesen Pfad nicht nötig.

Jedes der folgenden Rezepte setzt Folgendes voraus:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express und connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Ein Fehler der Firewall oder eines Stores gelangt über `next(error)` zum
Error-Handler von Express. Hinter einem Proxy übergeben Sie der Middleware
`visitors: new VisitorFactory({ trustedProxies: [...] })`, statt sich auf
`trust proxy` zu verlassen, das die Firewall nicht ausliest.

## Fastify {#fastify}

Die Hooks von Fastify stellen die rohen Node-Objekte als `request.raw` und
`reply.raw` bereit. Wenn die Firewall antwortet, teilen Sie Fastify mit, dass
die Antwort erledigt ist:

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

Das Challenge-Formular wird in `onRequest` aus dem Stream gelesen, bevor
Fastify Bodies parst, daher ist dafür kein Content-Type-Parser nötig.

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

## Hono auf Node {#hono-on-node}

Mit `@hono/node-server` liegen die Node-Objekte in `c.env.incoming` und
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

Auf der Standardplattform Express registrieren Sie die connect-Middleware vor
`listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Auf der Fastify-Plattform fügen Sie den obigen Fastify-Hook zu
`app.getHttpAdapter().getInstance()` hinzu.

## Next.js {#next-js}

Die Middleware von Next.js (in Next.js 16 „Proxy“) erhält in beiden Runtimes
einen Web-`Request`, nicht `req` und `res` von Node. Verwenden Sie
stattdessen einen eigenen Server:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Die Entscheidung auslesen {#reading-the-verdict}

`verdictOf(req)` liefert die Entscheidung zu einer Anfrage, die die Firewall
durchgelassen hat, etwa um sie zu protokollieren oder um Arbeit für
vertrauenswürdige Crawler zu überspringen; in Fastify übergeben Sie
`request.raw`, in Koa `ctx.req`, in Hono `c.env.incoming`. Siehe
[Die Middleware](middleware.md#reading-the-verdict).

## Siehe auch {#see-also}

- [Die Middleware](middleware.md#options): alle Optionen der Middleware.
- [Funktionsweise](how-it-works.md).
