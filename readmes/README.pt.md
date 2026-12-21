<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <strong>Português</strong> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

Um firewall de aplicação web para JavaScript / TypeScript (Node.js): o
port do Core do [Shieldon](https://github.com/terrylinooo/shieldon) 3.x.

O Shieldon analisa cada requisição antes da sua aplicação. Ele nega
endereços e rastreadores indesejados, verifica mecanismos de busca via DNS,
mede a velocidade e os padrões anômalos de navegação de cada cliente e
exibe um CAPTCHA para aqueles que se comportam como scripts. Um visitante
que resolve o desafio continua navegando; um script que continua
sobrecarregando o servidor pode ser banido de forma permanente, e os
banimentos permanentes podem ser enviados ao seu firewall de borda.

Ele roda em Node.js puro: um listener de requisições para `node:http` e um
middleware connect / Express, com receitas para Fastify, Koa, Hono, NestJS
e Next.js. Não tem dependências de runtime (apenas os módulos nativos
`node:`), é escrito em TypeScript estrito com as declarações de tipos
incluídas, e mantém a detecção, os padrões, os formatos de dados e o
esquema de banco de dados do pacote PHP, de modo que uma aplicação PHP e
uma aplicação Node.js podem compartilhar o mesmo banco de dados.

## Como ele defende

![Camadas do Shieldon: as requisições passam pela lista de bloqueio na borda (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), que descarta os clientes banidos, depois por uma camada opcional no servidor executando o fail2ban, e então pelo middleware de firewall e pelo pipeline de inspeção da sua aplicação JavaScript / TypeScript (Node.js), que retornam allow, deny 403, challenge CAPTCHA ou queue 503; os banimentos que expiram ficam na aplicação, enquanto os banimentos permanentes (por escalada, desativada por padrão) e os banimentos manuais são enviados à borda e gravados em um log para o fail2ban.](../docs/images/layers.svg)

Cada requisição passa por um pipeline de estágios na sua aplicação. As
regras decidem pela aparência da requisição; os filtros, pelo
comportamento do cliente. Um cliente suspeito recebe um CAPTCHA e um
banimento temporário; um que insiste pode ser banido de forma permanente,
e os banimentos permanentes podem ser enviados ao seu firewall de borda,
para que o cliente seja descartado antes de chegar ao servidor. Em um
único servidor sem borda à frente, o
[fail2ban](https://terrylinooo.github.io/shieldon.js/pt/guide/fail2ban.html)
pode descartá-los no próprio firewall do servidor. Veja
[Como funciona](https://terrylinooo.github.io/shieldon.js/pt/guide/how-it-works.html).

## Recursos

- **[Regras](https://terrylinooo.github.io/shieldon.js/pt/guide/how-it-works.html#rules)**:
  listas de permissão e de negação de IP, banimentos armazenados, user
  agents, cabeçalhos e DNS reverso.
- **[Rastreadores confiáveis](https://terrylinooo.github.io/shieldon.js/pt/guide/how-it-works.html#rules)**:
  Google, Bing e outros verificados via DNS; os impostores são negados.
- **[Filtros comportamentais](https://terrylinooo.github.io/shieldon.js/pt/guide/how-it-works.html#filters)**:
  taxas de requisições, um cookie JavaScript, o referer, sessões por
  cliente e visitantes on-line.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/pt/guide/captcha.html)**:
  uma imagem, prova de trabalho ou um quebra-cabeça deslizante sem
  terceiros, ou reCAPTCHA e Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/pt/guide/honeypot.html)**:
  URLs chamariz escondidas no seu JavaScript banem os scanners que as
  requisitam.
- **[Sondas de scanner](https://terrylinooo.github.io/shieldon.js/pt/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` e os outros caminhos que os scanners tentam são
  negados, e um scanner que insiste é banido.
- **[Componentes de regras](https://terrylinooo.github.io/shieldon.js/pt/guide/rule-components.html)**:
  uma verificação da ordem do seu pipeline e estágios criados a partir de
  dados, sem código.
- **[Firewalls de borda](https://terrylinooo.github.io/shieldon.js/pt/guide/edge-firewalls.html)**:
  banimentos permanentes enviados para Cloudflare, AWS WAF, Google Cloud
  Armor ou Azure WAF.
- **[Alertas](https://terrylinooo.github.io/shieldon.js/pt/guide/alerts.html)**:
  Slack, Discord e Telegram, com proteção contra inundação de mensagens.
- **[Configurações em tempo de execução e ações](https://terrylinooo.github.io/shieldon.js/pt/guide/configuration.html#run-time-settings)**:
  banir, permitir e desbanir endereços, e alterar os limites sem um novo
  deploy.
- **[Armazenamento](https://terrylinooo.github.io/shieldon.js/pt/guide/storage.html)**:
  SQLite integrado, MySQL e PostgreSQL com poucas linhas sobre o seu
  driver, ou qualquer cache para os contadores.
- **[Vários servidores](https://terrylinooo.github.io/shieldon.js/pt/guide/several-servers.html)**:
  stores compartilhados, uma única sincronização agendada, nenhum estado
  por processo.

## Requisitos

- Node.js 22.13 ou superior (somente ESM).
- Nenhuma dependência de runtime.
- Um store para as regras: SQLite via `node:sqlite`, ou MySQL, MariaDB
  ou PostgreSQL via o seu driver; um store de contadores compartilhado
  por todos os processos.

A página de
[Instalação](https://terrylinooo.github.io/shieldon.js/pt/guide/installation.html#requirements)
traz os detalhes.

## Início rápido

Instale o pacote:

```sh
npm install shieldon
```

Coloque o firewall à frente de um servidor `node:http`. Os stores aqui
usam SQLite via `node:sqlite`; veja
[Armazenamento](https://terrylinooo.github.io/shieldon.js/pt/guide/storage.html)
para MySQL, PostgreSQL e caches.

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
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Uma requisição que o firewall deixa passar chega ao seu listener. Uma
requisição bloqueada recebe uma página 403 (com o CAPTCHA, quando há
desafio) ou uma página de fila 503, ou JSON quando o cliente pede JSON.
Um visitante que resolve o CAPTCHA volta à página que havia pedido.

Com Express ou connect, use o middleware, antes das suas rotas:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Atrás de um CDN ou de um balanceador de carga, informe o firewall
primeiro (`visitors: new VisitorFactory({ trustedProxies: [...] })`, ou
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`); caso contrário, todo
visitante parece ter o endereço do proxy e o próprio proxy acaba banido;
veja
[Instalação](https://terrylinooo.github.io/shieldon.js/pt/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Agende a limpeza (`PruneExpired`, `counters.prune()`) em um único
servidor.

A página de
[Instalação](https://terrylinooo.github.io/shieldon.js/pt/guide/installation.html)
cobre cada etapa em detalhes, e
[Frameworks](https://terrylinooo.github.io/shieldon.js/pt/guide/frameworks.html)
mostra Express, Fastify, Koa, Hono, NestJS e Next.js.

## Documentação

O [índice da documentação](https://terrylinooo.github.io/shieldon.js/pt/guide/)
descreve cada documento.

- **Primeiros passos:** [Instalação](https://terrylinooo.github.io/shieldon.js/pt/guide/installation.html),
  [Como funciona](https://terrylinooo.github.io/shieldon.js/pt/guide/how-it-works.html),
  [Configuração](https://terrylinooo.github.io/shieldon.js/pt/guide/configuration.html),
  [O middleware](https://terrylinooo.github.io/shieldon.js/pt/guide/middleware.html),
  [Frameworks](https://terrylinooo.github.io/shieldon.js/pt/guide/frameworks.html).
- **Proteção:** [Componentes de regras](https://terrylinooo.github.io/shieldon.js/pt/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/pt/guide/honeypot.html),
  [Sondas de scanner](https://terrylinooo.github.io/shieldon.js/pt/guide/scanner-probes.html),
  [Banir requisições feitas para outros sites](https://terrylinooo.github.io/shieldon.js/pt/guide/cross-site-bans.html),
  [O cookie JavaScript](https://terrylinooo.github.io/shieldon.js/pt/guide/javascript-cookie.html),
  [Drivers de CAPTCHA](https://terrylinooo.github.io/shieldon.js/pt/guide/captcha.html).
- **Operações:** [Armazenamento](https://terrylinooo.github.io/shieldon.js/pt/guide/storage.html),
  [Alertas](https://terrylinooo.github.io/shieldon.js/pt/guide/alerts.html),
  [Firewalls de borda](https://terrylinooo.github.io/shieldon.js/pt/guide/edge-firewalls.html),
  [Bloqueando no servidor com fail2ban](https://terrylinooo.github.io/shieldon.js/pt/guide/fail2ban.html),
  [Executando em vários servidores](https://terrylinooo.github.io/shieldon.js/pt/guide/several-servers.html),
  [Limitações conhecidas](https://terrylinooo.github.io/shieldon.js/pt/guide/known-limitations.html).
- **Além dos estágios integrados:** [Estendendo o Shieldon](https://terrylinooo.github.io/shieldon.js/pt/guide/extending.html).

O [PORTING.md](../PORTING.md) mapeia cada arquivo PHP para o seu
equivalente em TypeScript e lista cada diferença intencional em relação
ao PHP. O [CHANGELOG.md](../CHANGELOG.md) lista as alterações de cada
lançamento.

## Também disponível para

- [PHP](https://github.com/terrylinooo/shieldon), o original, com
  integração de primeira classe para Laravel e um painel administrativo
  ([documentação](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Desenvolvimento

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

O site da documentação fica em `docs/`: lá, `npm run docs:dev` o serve
localmente, e `npm run docs:check -- <code>` verifica uma tradução.

## Autor

Criado por **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Português)](https://terryl.in/pt/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licença

MIT, veja [LICENSE](../LICENSE).
