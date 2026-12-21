# Configuração

[Toda a documentação](README.md)

O Shieldon não tem arquivo de configuração: você cria cada estágio,
store e ação com suas opções, em código, uma única vez na
inicialização. Esta página lista as opções de cada estágio, indica quais
configurações podem mudar em tempo de execução e como sobrepô-las à sua
configuração estática, descreve as ações que banem, permitem e
reiniciam, e trata das páginas exibidas aos visitantes e de suas
traduções. As opções do próprio middleware estão em
[O middleware](middleware.md#options).

## Os estágios {#the-stages}

Cada estágio recebe suas opções como um objeto. Toda opção tem um
padrão, então `{}` (ou nada) funciona, exceto pelos stores e
resolvedores de que um estágio precisa.

| Estágio              | Criado com                                               | Opções (padrões)                                                                                                                                                                                             |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: endereços e faixas CIDR (nenhum); `denyAll`: nega todos os que não estiverem permitidos (`false`).                                                                                          |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Uma `Escalation` para ativar a escalada (nenhuma): `attempts` (10), `within` (5), `resetAfter` (1.800).                                                                                                      |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` para sem limite), `rememberVerified` (3.600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86.400; `null` para sempre), `crawlers` (nenhum), `banCrossSite` (`false`). Consulte [Honeypot](honeypot.md).                                                                                  |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86.400; `null` para sempre), `banAfter` (3), `banWindow` (600), `crawlers` (nenhum), `banCrossSite` (`false`), `routes` (nenhuma). Consulte [Sondas de scanner](scanner-probes.md).            |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: fragmentos de user agents (nenhum); `denyEmpty` (`false`).                                                                                                                                           |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: um nome de cabeçalho mapeado para um ou mais fragmentos (nenhum); `require`: cabeçalhos que toda requisição deve enviar (nenhum).                                                                    |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: domínios (nenhum); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                     |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (cada um desativado quando omitido ou `null`); `ipv6Prefix` (64).                                                                                              |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3.600), `ipv6Prefix` (64). Consulte [O cookie JavaScript](javascript-cookie.md).                                                                      |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                           |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                            |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1.000), `period` (300 segundos on-line após a última requisição), `ipv6Prefix` (64).                                                                                                                |

O resolvedor de `TrustedBotRule` e `RdnsRule` é um `HostnameResolver`:
`new CachedResolver(new SystemResolver(), cache)` consulta o DNS por meio
de `node:dns` com um tempo limite e guarda as respostas em qualquer
`Cache`. O `Firewall` recebe `temporaryBans`
(`new TemporaryBans(rules, clock, 3600)`), `requestedBans`
(`new RequestedBans(rules, clock, { counters })`), `events` e `clock`.
Uma opção fora do intervalo lança `InvalidArgumentError` quando o
estágio é criado, de modo que um erro de digitação falha na
inicialização, e não durante uma requisição.

## Configurações em tempo de execução {#run-time-settings}

O painel administrativo do pacote PHP altera algumas opções sem um
deploy. O painel faz parte da integração com Laravel e não foi portado,
mas aquilo que ele chama foi: as configurações, seu esquema e as ações.
Construa sua própria tela de administração, CLI ou API sobre eles.

`Settings.resolve(staticConfig, stored, schema)` sobrepõe as
configurações armazenadas (um `SettingsRepository`) à sua configuração
estática, aninhadas por segmento de chave, e tipa cada chave que o
esquema conhece: uma string de ambiente como `"60"` vira `60`, `"false"`
vira `false`. Um valor que não se encaixa na sua configuração é recusado
com um `InvalidSettingError` que nomeia a configuração (`error.key`), em
vez de ser ignorado, de modo que um store editado à mão nunca
enfraquece o firewall silenciosamente.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` lista as chaves que um administrador pode
  alterar (as listas de IP, os limites dos filtros, os banimentos, os
  banimentos do honeypot e das sondas, o nome do driver de CAPTCHA, as
  páginas, a retenção de logs, os tipos de alerta, a configuração da
  borda e a ordem do pipeline). Tudo o que nomeia uma classe, uma conexão
  ou um arquivo permanece estático de propósito. Adicione as suas;
  consulte [Estendendo o Shieldon](extending.md#your-own-settings).
- `UpdateSettings` verifica o resultado inteiro antes de gravar qualquer
  coisa (um intervalo com tipo errado, janelas de escalada invertidas) e
  o passa para o seu callback `check`, para aquilo que só a sua aplicação
  sabe avaliar. Nada é gravado nem anunciado quando um valor é recusado.
- As configurações alimentam seus estágios: leia-as ao criar os estágios
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`)
  e crie o pipeline novamente quando `SettingsUpdated` indicar que elas
  mudaram.
- **Credenciais.** Os segredos dos provedores de borda
  (`edge.providers.cloudflare.api_token`, ...) podem ser armazenados,
  selados por um `SecretBox` que você fornece a `UpdateSettings` como
  `secrets`; sem ele, são recusados. `await settings.secret(key, box)`
  abre um deles em um `Secret`. Um `SecretBox` consiste em dois métodos,
  `seal()` e `open()`, por exemplo AES-256-GCM com `node:crypto` e uma
  chave vinda do seu gerenciador de segredos; um `open()` que não consegue
  autenticar um valor lança `UnreadableSecretError.sealedElsewhere()`,
  cuja mensagem nomeia a configuração, nunca o valor.

## Ações {#actions}

Cada ação é uma classe com um único método `run()`, que recebe os
stores e, opcionalmente, um `EventDispatcher` que é informado do
que ela fez:

| Ação               | O que faz                                                                                                   | Evento            |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Bane um endereço, por `seconds` ou para sempre. Um CAPTCHA não pode suspendê-lo. Substitui uma permissão.   | `IpBanned`        |
| `UnbanIp`          | Suspende o banimento de um endereço, temporário ou permanente; não mexe em uma permissão.                   | `IpUnbanned`      |
| `AllowIp`          | Permite um endereço, por `seconds` ou para sempre: ele pula todos os estágios posteriores à `RuleListRule`. | `IpAllowed`       |
| `RevokeAllow`      | Retira a permissão de um endereço; não mexe em um banimento.                                                | `AllowRevoked`    |
| `ResetCounters`    | Reinicia as contagens dos filtros de um endereço, como faz um CAPTCHA resolvido.                            | `CountersReset`   |
| `PruneExpired`     | Exclui regras expiradas e logs mais antigos que a retenção. Uma tarefa agendada.                            | `ExpiredPruned`   |
| `ResolveChallenge` | Verifica a resposta de um visitante desafiado (o middleware a chama).                                       | `CaptchaPassed`   |
| `UpdateSettings`   | Armazena configurações em tempo de execução, verificadas contra o esquema.                                  | `SettingsUpdated` |
| `ArrangePipeline`  | Armazena uma nova ordem dos estágios, recusada quando `OrderJudge` encontra um erro.                        | `SettingsUpdated` |
| `KeepOffEdge`      | Adiciona endereços à configuração `edge.never_block`, para que a próxima sincronização da borda os remova.  | `SettingsUpdated` |
| `SyncEdge`         | Envia os banimentos permanentes aos firewalls de borda e registra a execução.                               | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Um endereço é aceito em qualquer grafia e armazenado na forma canônica
(`2001:DB8::1` como `2001:db8::1`); um endereço inválido, ou uma duração
fora do intervalo de um segundo a cem anos, é rejeitado com
`InvalidArgumentError`.

## Páginas e traduções {#pages-and-translations}

As páginas de desafio, rejeição e fila são HTML simples gerado pelo
middleware, em inglês por padrão. Traduza-as com as opções do
middleware:

- `locale`: o idioma das páginas e do CAPTCHA (um valor, ou
  `(req, res) => value` por requisição), colocado em `<html lang>`. Um
  idioma escrito da direita para a esquerda (árabe, hebraico, persa, ...)
  também define `dir="rtl"`.
- `texts`: os textos das páginas, com as chaves de `PAGE_TEXTS`
  (`challenge.heading`, `rejection.message`, `queue.position`, ...); uma
  chave que você omitir mantém seu texto em inglês.
- `captchaTexts`: os textos dos drivers de CAPTCHA (`image.label`,
  `pow.working`, `slider.hint`, ...; consulte `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` adiciona um link para pessoas bloqueadas por engano: uma URL
`http(s)` ou `mailto`, ou um caminho. `showReason: true` adiciona o
código de motivo, como `minutely_limit`, às páginas e ao JSON; consulte
[Veredictos](how-it-works.md#verdicts). Para páginas próprias, chame o
`Firewall` você mesmo e responda ao veredicto; consulte
[O middleware](middleware.md#answering-the-verdict-yourself).

## Veja também {#see-also}

- [Instalação](installation.md).
- [O middleware](middleware.md): as opções do middleware.
- [Estendendo o Shieldon](extending.md#your-own-settings): configurações próprias.
