# Frameworks

[Toda a documentação](README.md)

O firewall precisa apenas da requisição e da resposta do Node, então ele se
encaixa em qualquer framework que rode sobre `node:http` sem um pacote
adaptador. Esta página mostra onde o middleware entra no Express, Fastify,
Koa, Hono, NestJS e Next.js. Crie o `firewall`, o `captcha` e o `resolve`
uma única vez na inicialização, como em
[Instalação](installation.md#protect-your-server), e coloque o middleware
em primeiro lugar, antes das suas rotas, dos arquivos estáticos e dos
parsers de corpo (o middleware lê o formulário de desafio por conta
própria, ou usa `req.body` quando um parser rodou antes).

O próprio middleware responde ao POST do formulário de desafio e o limita
a 10 envios por minuto por cliente (`challengeLimit`); quando a aplicação
roda como vários processos (um cluster, PM2, vários contêineres), passe
também o store `counters` compartilhado, para que o limite valha
entre todos eles: `{ firewall, captcha, resolve, counters }`. Um limitador
de taxa do próprio framework não é necessário para esse caminho.

Cada receita abaixo pressupõe:

```js
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve };
```

## Node `http` {#node-http}

```js
import { createServer } from 'node:http';

createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);
```

## Express e connect {#express-and-connect}

```js
import express from 'express';

const app = express();
app.set('trust proxy', false); // Shieldon reads the client IP itself; see `visitors`
app.use(shieldonMiddleware(options));
app.get('/', (req, res) => res.send('Hello'));
app.listen(3000);
```

Uma falha do firewall ou de um store vai para o tratador de erros
do Express por meio de `next(error)`. Atrás de um proxy, passe ao
middleware `visitors: new VisitorFactory({ trustedProxies: [...] })` em vez
de depender de `trust proxy`, que o firewall não lê.

## Fastify {#fastify}

Os hooks do Fastify entregam os objetos brutos do Node como `request.raw`
e `reply.raw`. Quando o firewall responder, informe ao Fastify que a
resposta foi concluída:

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

O formulário de desafio é lido do stream em `onRequest`, antes que o
Fastify faça o parse dos corpos, então nenhum parser de content-type é
necessário para ele.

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

## Hono no Node {#hono-on-node}

Com `@hono/node-server`, os objetos do Node ficam em `c.env.incoming` e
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

Na plataforma Express padrão, registre o middleware connect antes de
`listen()`:

```js
const app = await NestFactory.create(AppModule);
app.use(shieldonMiddleware(options));
await app.listen(3000);
```

Na plataforma Fastify, adicione o hook do Fastify mostrado acima a
`app.getHttpAdapter().getInstance()`.

## Next.js {#next-js}

O middleware do Next.js (proxy no Next.js 16) recebe um `Request` da Web, e
não o `req` e o `res` do Node, em qualquer um dos runtimes. Use um servidor
personalizado em vez disso:

```js
import { createServer } from 'node:http';
import next from 'next';

const app = next({ dev: false });
const handle = app.getRequestHandler();
await app.prepare();

createServer(shieldonHandler(options, (req, res) => handle(req, res))).listen(3000);
```

## Lendo o veredicto {#reading-the-verdict}

`verdictOf(req)` fornece o veredicto de uma requisição que o firewall
deixou passar, por exemplo para registrá-lo em log ou para pular trabalho
no caso de rastreadores confiáveis; no Fastify passe `request.raw`, no Koa
`ctx.req`, no Hono `c.env.incoming`. Consulte
[O middleware](middleware.md#reading-the-verdict).

## Veja também {#see-also}

- [O middleware](middleware.md#options): todas as opções do middleware.
- [Como funciona](how-it-works.md).
