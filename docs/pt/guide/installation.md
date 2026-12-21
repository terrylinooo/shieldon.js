# Instalação

[Toda a documentação](README.md)

Este guia instala o Shieldon em uma aplicação Node.js: o pacote, suas
tabelas, o firewall e o middleware, o endereço do cliente atrás de um
proxy e a limpeza agendada. Ele termina com uma verificação a executar e
o que fazer após atualizar o Shieldon. Para Express, Fastify, Koa e os
demais frameworks, consulte [Frameworks](frameworks.md).

## Requisitos {#requirements}

- Node.js 22.13 ou posterior. O pacote é somente ESM, escrito em
  TypeScript estrito, e inclui suas declarações de tipos.
- Nenhuma dependência em tempo de execução: o Shieldon usa apenas os
  módulos nativos `node:` e o `fetch` global.
- Um store para as regras armazenadas, os logs e as configurações:
  SQLite por meio de `node:sqlite` (nativo), ou MySQL, MariaDB ou
  PostgreSQL com algumas linhas sobre o driver que você já usa. Consulte
  [Armazenamento](storage.md).
- Um store de contadores compartilhado por todos os processos,
  para as contagens dos filtros: o store SQL, ou um cache que
  todos os processos alcançam (`FileCache` em um único host, um adaptador
  sobre Redis ou Memcached entre hosts). Um store em processo
  conta cada processo separadamente, de modo que um cliente que distribui
  suas requisições entre eles escapa dos limites.
- Nada para os CAPTCHAs de imagem, de prova de trabalho e de quebra-cabeça
  deslizante (eles desenham sem nenhuma biblioteca de imagens); Google
  reCAPTCHA e Cloudflare Turnstile precisam de suas chaves. Consulte
  [Drivers de CAPTCHA](captcha.md).

## Instalar o pacote {#install-the-package}

```sh
npm install shieldon
```

## Criar as tabelas {#create-the-tables}

Os stores SQL usam as tabelas dos stores PDO do pacote
PHP, de modo que uma aplicação PHP e uma aplicação Node podem
compartilhar o mesmo banco de dados. `SqlSchema` cria o que estiver
faltando e não mexe no resto, portanto execute-o a cada deploy:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

O prefixo das tabelas é o segundo argumento de `Database` (`shieldon_`
por padrão).

> **Crie as tabelas antes que o firewall receba requisições.** As regras
> salvas são lidas a cada requisição. Enquanto as tabelas não existirem,
> e sempre que o banco de dados estiver fora do ar, as requisições que
> passam pelo middleware falham com um erro em vez de passar sem
> verificação: o firewall falha fechado.

## Proteger seu servidor {#protect-your-server}

Crie os estágios, os stores e o `Firewall` uma única vez na
inicialização e coloque o middleware à frente da sua aplicação. Um
servidor `node:http` com os stores em SQLite:

<!-- test/plain-node-setup.test.ts runs this wiring. -->

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Uma requisição que o firewall deixa passar chega ao seu listener. Uma
requisição bloqueada recebe uma página 403 (com o CAPTCHA quando é
desafiada) ou uma página de fila 503, ou JSON quando o cliente pede JSON.
O formulário do CAPTCHA é enviado para `/shieldon/challenge`, e um
visitante que o resolve volta à página que havia solicitado.

- Com Express ou connect, use `shieldonMiddleware()` com as mesmas
  opções, antes das suas rotas; consulte [Frameworks](frameworks.md).
- [O middleware](middleware.md) lista todas as opções, como o ID de
  sessão para os filtros de sessão, o idioma das páginas e um nonce de
  Content-Security-Policy.
- Adicione os estágios de que você precisa: o [honeypot](honeypot.md), as
  [sondas de scanner](scanner-probes.md), os rastreadores confiáveis e as
  demais regras e filtros descritos em [Como funciona](how-it-works.md).
  Passe-os para `InspectionPipeline` na ordem em que devem ser executados.
- Execute o firewall primeiro, antes das suas rotas e dos arquivos
  estáticos, e em todas as requisições: as sondas de scanner e o honeypot
  só enxergam o que chega até eles.

## Atrás de um CDN ou de um balanceador de carga {#behind-a-cdn-or-a-load-balancer}

Atrás de um CDN ou de um balanceador de carga, a conexão vem do proxy, e
não do visitante. Até que o Shieldon seja informado disso, todos os
visitantes têm o endereço do proxy: todos compartilham o mesmo conjunto
de contadores, alguns minutos de movimento intenso fazem todos serem
desafiados, e um banimento recai sobre o proxy e, com ele, sobre todos os
visitantes. Configure isto antes de colocar o middleware à frente de
tráfego real:

- **Atrás de uma borda** (Cloudflare, Amazon CloudFront, o balanceador de
  carga do Google, Azure Front Door), crie os visitantes para ela:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  O Shieldon passa então a ler o endereço do cliente no cabeçalho da
  borda, e somente quando a conexão vem das faixas publicadas da borda.
  Consulte
  [O IP real do cliente atrás de uma borda](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Atrás de um balanceador de carga ou proxy reverso próprio**, liste
  seus endereços: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  O Shieldon percorre `X-Forwarded-For` da direita para a esquerda,
  passando por eles. Se também houver uma borda à frente, consulte
  [Executando em vários servidores](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Passe a factory para o middleware como `visitors`. O Shieldon lê o IP do
cliente por conta própria: o `trust proxy` do Express e configurações
semelhantes de frameworks não são lidos.

## Agendar a limpeza {#schedule-the-clean-up}

Execute isto a partir do cron ou de um agendador, em um único servidor,
nunca durante as requisições:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Verificar a configuração {#check-the-setup}

Envie uma requisição fictícia pelo firewall a partir de um script, com a
mesma configuração do servidor, para confirmar que os stores
respondem e ver o que o pipeline decide:

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

Executá-lo conta uma requisição para esse endereço, como uma requisição
real contaria.

## Após atualizar o Shieldon {#after-updating-shieldon}

Após `npm update shieldon`:

1. Execute `new SqlSchema(db).create()` (a cada deploy, como acima) para
   criar novas tabelas e colunas.
2. Leia o [CHANGELOG.md](../../../CHANGELOG.md) para ver o que mudou.

## Veja também {#see-also}

- [Como funciona](how-it-works.md): o que o firewall faz com cada
  requisição.
- [O middleware](middleware.md): todas as opções do middleware.
- [Configuração](configuration.md): as opções de cada estágio.
