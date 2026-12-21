# O middleware

[Toda a documentação](README.md)

O Shieldon não precisa de nada além do Node.js. Você mesmo cria os
estágios, os stores e o `Firewall` ([Instalação](installation.md))
e os coloca à frente do seu servidor com o middleware. Esta página trata
das três formas do middleware, de todas as opções, do que ele faz com
uma requisição bloqueada e com o formulário de desafio, do que acontece
quando um store falha e de como responder ao veredicto você
mesmo. Para Express, Fastify, Koa e os demais, consulte
[Frameworks](frameworks.md).

## Três formas {#three-forms}

- `shieldonHandler(options, listener)` envolve um listener de requisições
  do `node:http`.
- `shieldonMiddleware(options)` é o mesmo na forma de middleware connect /
  Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` é o que ambos chamam, para
  qualquer framework que lhe forneça o `req` e o `res` do Node. Ele
  resolve para `true` quando respondeu à requisição e para `false` quando
  a requisição segue para a sua aplicação.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## Opções {#options}

| Opção            | Padrão                          | O que faz                                                                                                                                                                                                               |
| ---------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (obrigatório)                   | O `Firewall` que inspeciona cada requisição.                                                                                                                                                                            |
| `visitors`       | `new VisitorFactory()`          | Cria o `Visitor`: os proxies confiáveis, ou `VisitorFactory.forEdge()`.                                                                                                                                                 |
| `captcha`        | nenhum                          | O CAPTCHA que um visitante desafiado resolve. Forneça-o junto com `resolve`, ou nenhum dos dois (apenas um deles lança um erro): sem eles, um visitante desafiado recebe a página de rejeição até o banimento terminar. |
| `resolve`        | nenhum                          | Um `ResolveChallenge`: verifica a resposta, suspende o banimento temporário e reinicia as contagens.                                                                                                                    |
| `challengePath`  | `'/shieldon/challenge'`         | Para onde o formulário de desafio é enviado. O próprio middleware responde a um POST nesse caminho.                                                                                                                     |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Quantos envios de desafio um cliente (um endereço IPv4, ou um /64 IPv6; `ipv6Prefix` define os bits) pode fazer por janela, como o `throttle:10,1` do pacote PHP; acima disso, 429 com Retry-After. `null` o desativa.  |
| `counters`       | um store em processo            | O `CounterStore` em que o limite de desafios é contado. Passe seu store compartilhado (`SqlCounterStore`, ...) quando a aplicação roda em vários processos.                                                             |
| `clock`          | `new SystemClock()`             | O relógio do limite de desafios.                                                                                                                                                                                        |
| `sessionId`      | nenhum                          | `(req) => string \| null`: a sessão do visitante, para os filtros de sessão.                                                                                                                                            |
| `locale`         | `'en'`                          | O idioma das páginas e do CAPTCHA (um valor ou `(req, res) => value`), que também define `dir="rtl"` para árabe, hebraico, persa, ...                                                                                   |
| `nonce`          | nenhum                          | O nonce de Content-Security-Policy da página (um valor ou uma função), colocado no `<style>` da página e nos scripts do CAPTCHA.                                                                                        |
| `texts`          | inglês                          | Textos das páginas traduzidos, com as chaves de `PAGE_TEXTS` (um valor ou uma função).                                                                                                                                  |
| `captchaTexts`   | inglês                          | Textos do CAPTCHA traduzidos (`image.label`, `pow.working`, ...; consulte `FormOptions`).                                                                                                                               |
| `contactUrl`     | nenhum                          | Um link para o visitante que acredita que o bloqueio é um engano: uma URL http(s) ou mailto, ou um caminho; qualquer outra coisa lança um erro.                                                                         |
| `showReason`     | `false`                         | Exibe o código de motivo (`minutely_limit`, ...) nas páginas e no JSON.                                                                                                                                                 |
| `maxBodyBytes`   | `65536`                         | O maior formulário de desafio lido; um maior recebe 413.                                                                                                                                                                |
| `skip`           | nenhum                          | `(req) => boolean`: requisições que o firewall deixa de lado, como um health check.                                                                                                                                     |
| `onError`        | um 500 simples                  | Apenas `shieldonHandler`: o que fazer quando o firewall ou um store falha. `shieldonMiddleware` chama `next(error)` em vez disso.                                                                                       |

## O que o middleware faz {#what-the-middleware-does}

- **O firewall falha fechado.** Quando um store falha, a
  requisição não passa sem verificação: `shieldonHandler` responde 500 (e
  grava o nome e a mensagem do erro, nunca um segredo, na saída de erro
  padrão), o middleware connect passa o erro para `next(error)` e
  `Shield.handle()` rejeita antes que qualquer coisa tenha sido enviada.
- **O formulário de desafio** é enviado para `challengePath`, com um
  campo oculto `return` contendo a página solicitada. Qualquer coisa que
  possa levar para fora do site (`//host`, um esquema, uma barra
  invertida) é enviada de volta para `/`, de modo que o formulário não é
  um open redirect. Um CAPTCHA resolvido responde 303 para essa página
  (ou `{"passed": true, "redirect": ...}` para clientes JSON), um CAPTCHA
  errado exibe a página novamente com 422 e um novo CAPTCHA, e um
  visitante banido em definitivo recebe a página de rejeição sem que o
  CAPTCHA seja verificado. O formulário é lido da requisição
  (`application/x-www-form-urlencoded`), ou de `req.body` quando um body
  parser foi executado antes.
- **O formulário de desafio tem limite de taxa.** Todo POST para
  `challengePath` conta contra o `challengeLimit` do cliente (10 por
  minuto por padrão, como o `throttle:10,1` do pacote PHP), qualquer que
  seja o driver de CAPTCHA. Sem ele, um solucionador automatizado poderia
  resolver, ser readmitido com as contagens reiniciadas e recomeçar, e os
  drivers reCAPTCHA e Turnstile chamariam o Google ou a Cloudflare a cada
  envio. Acima do limite, o cliente recebe 429 com Retry-After e seu envio
  não é verificado. Mantenha o limite ativado; com vários processos, passe
  os `counters` compartilhados para que contem juntos.
- **As páginas nunca são armazenadas em cache**
  (`Cache-Control: no-store, private`) e exibem apenas
  `Verdict.visibleContext()`: quanto tempo dura o banimento e uma posição
  na fila.
- **Uma vez por requisição.** Uma requisição passa pelo firewall uma
  única vez, mesmo quando duas camadas usam o middleware.
- **Estilos do CAPTCHA.** Um driver com estilos (o quebra-cabeça
  deslizante) tem esses estilos colocados no `<style>` da página para
  você.
- **Execute-o primeiro**, antes das suas rotas e dos arquivos estáticos,
  e em todas as requisições: as sondas de scanner e o honeypot só
  enxergam o que chega até eles.

## Lendo o veredicto {#reading-the-verdict}

`verdictOf(req)` fornece o veredicto de uma requisição que o firewall
deixou passar, por exemplo para registrá-lo em log ou para pular trabalho
para rastreadores confiáveis; ele é `undefined` para uma requisição que o
firewall não inspecionou:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Respondendo ao veredicto você mesmo {#answering-the-verdict-yourself}

Para páginas próprias, dispense o middleware: crie o `Visitor` com uma
`VisitorFactory`, consulte o `Firewall` e responda ao veredicto:

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

Um visitante desafiado precisa de um formulário:
`captcha.form(visitor, options)` fornece seus campos, e
`resolve.run(visitor, captcha, input)` verifica a resposta enviada,
suspende o banimento temporário e reinicia as contagens. Aplique você
mesmo um limite de taxa a esse caminho; o middleware faz tudo isso por
você.

## Veja também {#see-also}

- [Frameworks](frameworks.md).
- [Como funciona](how-it-works.md): os estágios e os veredictos.
- [Configuração](configuration.md#pages-and-translations): as traduções
  das páginas.
