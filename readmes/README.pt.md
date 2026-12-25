<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; com `Shieldon.create()`,
a chave `trustedProxies` de "Escolhendo o armazenamento"); caso contrário, todo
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

## Escolhendo o armazenamento

Onde tudo fica guardado é uma escolha da configuração, como no
`config/shieldon.php` do pacote PHP: um único `database` para todas as
tabelas (as regras, os logs, as configurações, o estado da borda e as
contas, a política de autenticação de dois fatores e as sessões do
painel), `counters` para as contagens dos filtros e os limites de taxa, e
`panel.sessions` para os logins no painel. `Shieldon.create()` constrói
cada store a partir dela e os devolve junto com as peças do Firewall e do
middleware que precisam deles; nada é global, a aplicação monta o que
recebe. Construir cada store com o seu construtor, como fazem os exemplos
acima, continua sendo o caminho para tudo o que a configuração não cobre.

Um arquivo SQLite, aberto pelo pacote com `node:sqlite`:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

O firewall executa `shieldon.pipeline`, um `ArrangedPipeline`: os
`stages` configurados, os estágios próprios do Shieldon que eles deixam de
fora (desativados) e os componentes criados no painel, na ordem e com os
interruptores que a página Componentes de regras do painel armazena. Cada
requisição lê as configurações armazenadas (e, enquanto houver um
componente ativado, a tabela de componentes), e os estágios só são
reconstruídos quando eles ou os componentes ativados mudam, de modo que
uma alteração feita no painel, por este processo ou por qualquer outro no
mesmo banco de dados, vale a partir da próxima requisição, sem
reinicialização. Os componentes também ficam no banco de dados (a tabela
`components` que `migrate()` cria, `SqlComponentRepository`); com
`driver: 'memory'`, tudo, inclusive os componentes, pertence só a este
processo. Um estágio desativado nunca é construído. A duração de um
banimento temporário também é a configuração armazenada
`bans.temporary_seconds` (a página Configurações;
`firewall({ banSeconds })` a substitui).
Sem `stages`, a configuração executa a lista padrão do pacote PHP
(`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`, `honeypot`,
`probes`, `user_agent`, `header`, `frequency`).

Um estágio próprio da aplicação entra em `stages` sob o seu id: uma
instância, ou uma factory chamada apenas enquanto o estágio estiver
ativado. Uma classe de estágio com um método estático `describe()` informa
ao painel o seu nome, os seus vereditos e o seu custo sem precisar ser
construída:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

Os mesmos objetos ainda podem ser construídos à mão: um
`InspectionPipeline` com estágios que você instancia, dentro de um
`Firewall` próprio. O painel então apenas descreve esse pipeline
(`panelOptions({ pipeline })`): a ordem e os interruptores da página
Componentes de regras não chegam até ele, e a página Sistema avisa isso.
`panelOptions({ pipeline })` passa ao painel os `components`, `traps` e
`routes` configurados para que ele os liste e faça execuções de teste.

A factory de uma aplicação recebe as configurações e o layout para os
quais é construída; a execução de teste do painel reutiliza os estágios
que o firewall construiu em vez de chamá-la de novo. Uma factory ou
instância sob o id de um dos estágios próprios do Shieldon (`ip`,
`header`...) substitui a forma como esse estágio é construído, e o painel
continua a listá-lo como o estágio do Shieldon com esse id.

MySQL, MariaDB e PostgreSQL rodam sobre a conexão da própria aplicação: o
adaptador `SqlConnection` de
[Armazenamento](https://terrylinooo.github.io/shieldon.js/pt/guide/storage.html#sql-stores)
sobre `mysql2` ou `pg` (`driver: 'pgsql'` para PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Os contadores e as sessões do painel podem ir para um cache
compartilhado por todos os processos, como o Redis, enquanto as regras
ficam no banco de dados (um cache pode descartá-las). Qualquer `Cache`
serve: algumas linhas sobre o cliente que a aplicação usa.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

Atrás de uma rede de borda ou de um balanceador de carga,
`trustedProxies` informa isso uma única vez para o firewall e o painel (o
`shieldon.trusted_proxies` do pacote PHP): `shieldon.visitors`, a
`VisitorFactory` que tanto `middleware()` quanto `panelOptions()`
fornecem, confia nas faixas publicadas do preset
(`VisitorFactory.forEdge()`, ou as atualizadas de `rangesDirectory` quando
ele as contém) e em `proxies`, e lê o endereço do cliente no cabeçalho da
borda. As páginas Borda e a página Sistema do painel mostram esse preset,
então nunca discordam do firewall:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Os firewalls de borda que a página Firewalls de borda do painel configura
(`edge.*` nas configurações estáticas ou armazenadas pelo painel) são
atualizados por `shieldon.runEdgeSync()`: execute-o a partir de uma tarefa
agendada. Ele constrói um `SyncEdge` (`shieldon.syncEdge()`) sobre os
drivers que `edge.drivers` lista, guarda o que cada execução fez para as
páginas Borda, respeita o interruptor "Execução de teste"
(`edge.dry_run`) e mantém fora da borda os rastreadores que o estágio de
rastreadores confiáveis verificou enquanto `edge.skip_trusted_bots`
estiver ativado, como mostra a página Lista de bloqueio na borda. Para
"Sincronizar logo após cada banimento ou desbanimento"
(`edge.sync_on_change`), passe os listeners de
`shieldon.edgeSyncOnChange()` ao `EventDispatcher` para o qual o firewall
e as ações (`BanIp`, `UnbanIp`, ...) despacham eventos: ele executa uma
sincronização alguns segundos após uma rajada de alterações, neste
processo, enquanto o interruptor estiver ativado.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` mantém tudo neste processo, perdido ao
reiniciar e não compartilhado entre processos: apenas para testes e
demonstrações.

Um servidor ou vários:

- `sqlite` é um único host: um arquivo no seu disco local, apenas para os
  processos desse host (não em um compartilhamento de rede).
- `mysql` e `pgsql` são compartilhados por todos os servidores que se
  conectam: as regras, os banimentos, os logs, as contas e, por padrão, os
  contadores e as sessões. Os seus contadores (`SqlCounterStore`) contam
  de forma atômica, então requisições concorrentes em vários servidores
  nunca perdem uma contagem.
- Os contadores e as sessões `cache` são compartilhados por todos os
  processos nesse cache, mas `CacheCounterStore` não é atômico: duas
  requisições no mesmo instante podem ser contadas uma só vez. Em um banco
  MySQL ou PostgreSQL compartilhado, os contadores `database` já são
  compartilhados e exatos; um cache serve para tirar carga do banco de
  dados.
- Os contadores ou sessões `memory` são de cada processo mesmo quando o
  banco de dados é compartilhado: cada processo conta por conta própria, e
  um login só vale no processo que o fez.

As chaves do cache começam com `shieldon.`: duas aplicações no mesmo Redis
precisam de um banco cada uma (`SELECT`) ou dos seus próprios
`CacheCounterStore` e `CacheSessionStore` com um `prefix`, construídos à
mão. `migrate()` cria todas as tabelas, inclusive as tabelas `counters` e
`panel_sessions` quando esses stores estão em um cache (elas ficam
vazias). O `requestedBans` do honeypot não é construído por `firewall()`:
passe-o nas opções dele sobre `shieldon.stores.rules`.

| Chave                                                                                          | Valores                                                | Padrão                                                                     |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                   | o driver da conexão, ou `sqlite` com um `path`; obrigatório caso contrário |
| `database.path`                                                                                | o arquivo SQLite                                       | obrigatório para `sqlite` (ou uma `connection`)                            |
| `database.connection`                                                                          | a `SqlConnection` da aplicação                         | obrigatório para `mysql` e `pgsql`                                         |
| `database.prefix`                                                                              | o prefixo das tabelas                                  | `shieldon_`                                                                |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                          | `database` (`memory` com um banco em memória)                              |
| `counters.cache`                                                                               | o `Cache` da aplicação                                 | obrigatório para `cache`                                                   |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | as opções do painel                                    | como em `PanelOptions`; sem `secretKey` não há painel                      |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                          | como `counters.driver`                                                     |
| `panel.sessions.cache`                                                                         | o `Cache` da aplicação                                 | obrigatório para `cache`                                                   |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (ou `gcp`), `azure`      | nenhum: o endereço da conexão é o do cliente                               |
| `trustedProxies.proxies`                                                                       | endereços e faixas CIDR                                | nenhum                                                                     |
| `trustedProxies.rangesDirectory`                                                               | onde `EdgeRanges.write()` guarda as faixas atualizadas | as faixas que acompanham o Shieldon                                        |

Os drivers que não precisam de nenhum objeto da aplicação também podem vir
do ambiente: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`,
`SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`,
`SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`,
`SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES` e
`SHIELDON_TRUSTED_PROXY_PRESET`. Uma chave definida pela configuração
prevalece sobre a sua variável, e a variável sobre o padrão: o código diz
o que precisa, o deploy preenche o resto. A localização do banco de dados
conta como uma única chave: quando a configuração indica um driver, um
caminho ou uma conexão, `SHIELDON_DB_DRIVER` não é lida, e
`SHIELDON_DB_PATH` só fornece o arquivo de um driver `sqlite` que a
configuração indica sem caminho. Uma variável vazia, ou um
`panel.secretKey` vazio, conta como não definida. Uma configuração
recusada nomeia a sua chave, e a variável quando a culpa é dela
(`database.connection is required for driver mysql: ...`); ela nunca
mostra um valor que possa conter um segredo. `console.log(shieldon)` não
mostra nenhuma chave secreta: a configuração verificada é privada, e
`shieldon.drivers` diz quais drivers foram escolhidos.

A linha de comando lê a mesma configuração: um arquivo JSON com as mesmas
chaves (`--config shieldon.json`), ou apenas as variáveis. Ela lê somente
o banco de dados e `panel.sessions` (com as variáveis `SHIELDON_DB_*` e
`SHIELDON_PANEL_SESSIONS_DRIVER`): a chave secreta do painel e os
contadores são do servidor, então um `shieldon.json` compartilhado
funciona em um shell que não os tem. Sessões em um cache que não é
passado ao comando ficam de fora; uma nova senha ainda assim as encerra,
pois cada sessão guarda uma impressão digital da senha com que fez login.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Um arquivo JSON não pode conter uma conexão, então, para MySQL e
PostgreSQL, a aplicação executa o comando a partir de um script próprio,
que lhe fornece a conexão:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Painel de administração (prévia)

O pacote traz o painel de administração do Shieldon 3.x: o mesmo frontend
em React do pacote PHP, compilado e distribuído no pacote (nenhuma
ferramenta Node precisa ser executada para ele), servido por este pacote
sob um caminho do seu site, `/shieldon` por padrão. Esta prévia serve a
página de login, as páginas do painel e os seus arquivos compilados, o
login (uma senha e depois um código de um aplicativo autenticador ou um
código de recuperação), a página Conta (senha, autenticação de dois
fatores, códigos de recuperação) e as páginas somente leitura: as páginas
Painel, Regras, Logs, Log de auditoria, Usuários, Configurações e Sistema,
as páginas Firewalls de borda (a configuração de cada provedor, um teste
de conexão, os endereços que ele contém ou que aguardam, e as faixas das
redes de borda) e a página Componentes de regras (o pipeline com o que há
de errado na sua ordem, uma execução de teste de uma requisição e as
sondas de scanner com um testador de caminhos). As verificações de saúde
da página Sistema são as do `shieldon:doctor` do pacote PHP que se aplicam
aqui: cada store responde a uma leitura (as contas, as sessões, a
política de dois fatores, as regras, os logs, o log de auditoria e o
estado de sincronização da borda), o store de contadores conta, as
credenciais armazenadas abrem com a chave secreta, o pipeline do firewall
é construído e a sua ordem passa na verificação de ordem, além de avisos
quando ainda não há nenhum Owner (execute `npx shieldon admin create`),
quando os contadores são a memória de um único processo ou um único
arquivo SQLite, quando `edge.dry_run` está ativado e quando um firewall de
borda listado ainda não sincronizou. Alterar regras, configurações,
contas, componentes e a borda pelo painel virá nas próximas versões.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Com Express ou connect: `app.use(shieldonPanelMiddleware(panel))`, que
repassa toda requisição fora do caminho do painel. Dê ao painel os
`visitors` do firewall (uma `VisitorFactory` com os seus proxies
confiáveis) para que ambos vejam o mesmo endereço de cliente; a página
Borda mostra o preset de uma factory construída por
`VisitorFactory.forEdge()` (`Shieldon.panelOptions()` fornece a
configurada).

A página Componentes de regras mostra e organiza o pipeline do próprio
firewall: dê ao painel, como `pipeline`, o `ArrangedPipeline` que o
firewall executa (é o que `Shieldon.panelOptions()` faz), e a ordem e os
interruptores que ela armazena valem a partir da próxima requisição. Os
seus estágios, componentes (`ComponentRepository`:
`SqlComponentRepository` em um banco de dados,
`InMemoryComponentRepository` em memória), as `traps` do honeypot e as
`routes` são os do pipeline, que a execução de teste e o testador de
sondas também usam; o painel então lê as configurações do pipeline,
portanto deixe de fora os seus `settings` e `staticSettings`. Um
`InspectionPipeline` construído à mão é apenas descrito ali: a sua ordem e
os seus interruptores não chegam até ele, e a página Sistema avisa isso;
dê ao painel os `components`, `traps` e `routes` desse pipeline para que
ele os liste e a execução de teste os execute.

O painel tem as suas próprias contas. O primeiro Owner é criado somente
pela linha de comando, nunca pela web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

A senha é pedida duas vezes sem eco (`--password-stdin` a lê da entrada
padrão, para scripts). O comando também lê a configuração de "Escolhendo
o armazenamento" (`--config shieldon.json`, as variáveis `SHIELDON_DB_*`,
ou o script próprio da aplicação com `shieldonCli()` para MySQL e
PostgreSQL), ou um módulo cujo export padrão são as opções do painel, ou
uma função que resolve para elas: o comando então usa os seus `accounts`
(e `sessions`, `hasher`). `npx shieldon admin --help` lista todas as
tarefas e opções. As senhas usam PBKDF2-HMAC-SHA256 com 600 000 iterações.
Uma nova senha encerra todas as sessões abertas com a antiga, seja qual
for o store em que o servidor mantém as suas sessões (inclusive a sua
própria memória): cada sessão guarda uma impressão digital do hash da
senha com que fez login, e o painel a verifica em cada requisição.

O login segue o contrato do painel: senhas erradas são limitadas por nome
de usuário e endereço (5 por minuto) e por endereço (20), códigos errados
por conta (5 por minuto a partir de um endereço, 15 em 15 minutos a partir
de todos); uma nova senha exige a atual na mesma requisição; ativar ou
desativar a autenticação de dois fatores e gerar novos códigos de
recuperação exigem a senha (ou um código) informada nos últimos 15
minutos. Cada login e cada evento de conta vai para o log de auditoria,
que a página Log de auditoria lista, assim como cada alteração que
`shieldon admin` faz (create, password, reset-2fa), registrada como da
linha de comando: `SqlAuditStore` o guarda na tabela `panel_audit` (que
`PanelSqlSchema` cria), `InMemoryAuditStore` na memória deste processo,
com as 10 000 entradas mais recentes. A opção `audit` e os seus tipos são
experimentais até que o log de auditoria do painel esteja completo: eles
podem mudar em uma versão minor. Com `Shieldon.create()`, `panelOptions()`
fornece cada um desses stores a partir da configuração, junto com o
`ArrangedPipeline` do firewall e os seus `visitors`, para que a página
Borda mostre o preset de `trustedProxies`.
As páginas falam deste pacote nos 15 idiomas (as configurações estáticas
e o pipeline da aplicação, os comandos `npx shieldon`, Node.js), e não do
`config/shieldon.php`, do `.env` ou do `php artisan` do pacote PHP, com
três exceções que o frontend escreve nos seus componentes em vez de nas
suas mensagens, e que o contrato resolve em uma etapa posterior: enquanto
o primeiro Owner não existir, a dica de configuração da página de login
mostra `php artisan shieldon:admin create` (execute
`npx shieldon admin create` em vez disso, acima); e o caminho de
configuração de reserva da página Sistema e o comando de instalação do
MCP da página de chaves de API (páginas ou estados que este port ainda
não serve) citam `config/shieldon.php` e `composer require laravel/mcp`.
[PANEL.md](../PANEL.md) os lista.
[PANEL.md](../PANEL.md) explica como o frontend é copiado do repositório
PHP e compilado, e onde este servidor difere do servidor PHP.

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

O site da documentação fica em `docs/`: lá, `npm run docs:dev` o serve
localmente, e `npm run docs:check -- <code>` verifica uma tradução.

## Autor

Criado por **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Português)](https://terryl.in/pt/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licença

MIT, veja [LICENSE](../LICENSE).
