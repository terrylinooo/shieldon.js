# Componentes de regras

[Toda a documentação](README.md)

No pacote PHP, a página Componentes de regras do painel de administração
ordena os estágios de inspeção, ativa-os e desativa-os, avalia cada ordem
antes de ela ser salva, cria novos componentes sem código e testa uma
requisição contra o pipeline. O painel não foi portado, mas cada peça por
trás dele foi. Esta página aborda os ids de estágio, a verificação de
ordem, os componentes criados a partir de dados, o teste de uma requisição
e o armazenamento de uma ordem como configuração em tempo de execução.
Para os estágios em si, consulte [Como funciona](how-it-works.md).

## Ids de estágio {#stage-ids}

Todo estágio que se descreve (`static describe()`, consulte
[Estendendo o Shieldon](extending.md#describing-your-stage)) tem um id, um tipo (regra,
filtro ou personalizado), os veredictos que pode dar e o que custa em uma
requisição (verificado em memória, uma consulta ao store, gravações
de contadores ou consultas DNS). Os ids integrados são `ip`, `rule_list`,
`trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`, `rdns`,
`frequency`, `cookie`, `referer`, `multi_session` e `session_limit`; o id
de um componente é `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## A verificação de ordem {#the-order-check}

`OrderJudge` avalia uma ordem e lista o que encontra, cada item um
`OrderFinding` com um `problem`, o `stage` responsável e o `other` estágio
envolvido; `isError()` indica se é um erro ou um aviso. Avalie a ordem do
seu pipeline em um teste ou na inicialização. Um `PipelineLayout` guarda
os estágios em ordem, cada um ativado ou desativado:

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

Algumas regras se aplicam a qualquer estágio, com base no que ele diz que
faz:

| Constatação                                                                                              | Tipo                                                                                           | Por quê                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Um estágio que pode permitir é executado abaixo de um filtro                                             | erro para os estágios do próprio Shieldon, aviso para um componente ou um estágio da aplicação | O visitante que ele deixa passar é contado, e pode ser desafiado, antes. Um componente pode fazer isso de propósito (contar todos e depois deixar uma API passar pela verificação de cookie). |
| Um estágio que nega ou desafia (que não é um filtro e não pode permitir) é executado abaixo de um filtro | aviso                                                                                          | A requisição é contada antes, e o filtro pode desafiá-la ou bani-la em seu lugar.                                                                                                             |
| Uma consulta DNS que não pode permitir é executada antes de um estágio mais barato que nega              | aviso                                                                                          | A requisição que o estágio barato negaria custa uma consulta.                                                                                                                                 |
| Todos os estágios estão desativados                                                                      | aviso                                                                                          | Toda requisição passa.                                                                                                                                                                        |

Outras protegem o que um administrador espera dos estágios do próprio
Shieldon, pelo id:

| Constatação                                                                                                                                                                                        | Tipo                                                                                      | Por quê                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| As regras armazenadas (`rule_list`) são executadas abaixo de um estágio que bloqueia (que não é um filtro), exceto a regra de IP e um estágio que pode permitir (a próxima linha)                  | erro                                                                                      | Um endereço permitido com `AllowIp` ainda pode ser bloqueado.                           |
| Um estágio que pode permitir, exceto a regra de IP, é executado acima das regras armazenadas                                                                                                       | erro para os rastreadores confiáveis, aviso para um componente ou um estágio da aplicação | Quem ele deixa entrar pula os banimentos manuais e temporários.                         |
| A regra de IP (`ip`) é executada abaixo de um estágio que bloqueia, exceto as regras armazenadas                                                                                                   | erro                                                                                      | Sua lista de permissão deixa de prevalecer.                                             |
| As regras armazenadas são executadas acima da regra de IP                                                                                                                                          | aviso                                                                                     | Um banimento prevalece sobre a lista de permissão de IP.                                |
| Um componente ou um estágio da aplicação que pode permitir é executado acima da regra de IP                                                                                                        | aviso                                                                                     | Quem ele deixa entrar pula a lista de negação de IP.                                    |
| Um estágio que bloqueia (que não é um filtro) e não pode permitir, exceto a regra de IP, as regras armazenadas e um estágio que solicita banimentos, é executado acima dos rastreadores confiáveis | aviso                                                                                     | Um mecanismo de busca real que ele reconhece é bloqueado antes de ser verificado.       |
| Um estágio que solicita banimentos (o honeypot, as sondas de scanner) é executado acima de um estágio que pode permitir, exceto a regra de IP e as regras armazenadas                              | aviso                                                                                     | Quem esse estágio deixaria entrar, como um rastreador confiável, é banido em vez disso. |
| O limite de usuários on-line é executado sem o filtro de frequência acima dele                                                                                                                     | aviso                                                                                     | Um bot que descarta seu cookie ocupa uma vaga a cada requisição.                        |
| As regras armazenadas estão desativadas enquanto os banimentos temporários estão ativados                                                                                                          | aviso                                                                                     | Os banimentos são armazenados e nada age sobre eles.                                    |

Portanto, mantenha o [honeypot](honeypot.md#where-it-sits-in-the-order) e
as [sondas de scanner](scanner-probes.md#hits-that-do-not-ban) abaixo da
regra de IP, das regras armazenadas e dos rastreadores confiáveis, como na
ordem com que o Shieldon é distribuído.
`orderProblemNeedsConfirmation(problem)` indica as constatações que
afrouxam o firewall (todos os estágios desativados, as regras armazenadas
desativadas enquanto os banimentos temporários estão ativados, um
componente ou um estágio da aplicação que pode permitir posicionado acima
das regras armazenadas ou da regra de IP), para que uma tela de
administração sua peça a senha novamente antes de salvar uma ordem assim.

## Componentes criados a partir de dados {#components-built-from-data}

Um componente é um estágio criado a partir de dados em vez de código: um
nome, para que serve, de uma a 20 condições e se uma requisição precisa
atender a todas ou a qualquer uma delas, e então permiti-la, negá-la ou
desafiá-la. Uma condição lê o caminho, o método, um cabeçalho (é enviado,
é igual a, contém), o user agent (contém, é igual a) ou o endereço (em um
intervalo IPv4 ou IPv6), e pode ser negada. Guarde-os em um store
seu (o formato é o da tabela `shieldon_components` do pacote PHP) e
execute cada um como um `ComponentStage`:

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

`Component.fromArray()` lança `InvalidComponentError` indicando o campo
com problema (`conditions.2.value`) quando os dados não se encaixam, de
modo que uma linha editada manualmente nunca se torna, silenciosamente,
uma regra mais fraca. Uma requisição que um componente bloqueia recebe o
motivo `custom_rule`, com o nome do componente como detalhe.

### Como um caminho é comparado {#how-a-path-is-matched}

- O caminho de uma requisição é lido de duas formas, ambas decodificadas
  uma única vez: como um roteador o compara (`visitor.routerPath`: a `/`
  final removida, e um `//` inicial, `.`, `..` e uma `/` codificada
  mantidos) e resolvido (`visitor.normalizedPath`, com tudo isso
  colapsado). Assim, `/%61dmin` e `/admin/` são `/admin` de qualquer
  forma, enquanto `/x/../admin`, `//admin` e `/admin%2F` são outras rotas
  para um roteador e `/admin` quando resolvidos. "Começa com" nunca
  considera um segmento vazio como abaixo do caminho, então `/webhooks//x`
  não está sob `/webhooks`.
- Um componente que nega ou desafia corresponde quando suas condições são
  atendidas em qualquer uma das leituras, então `/x/../admin` continua
  bloqueado por uma negação em `/admin`; um que permite corresponde apenas
  quando elas são atendidas em ambas, então `/x/../webhooks` ou
  `/webhooks/../admin` não podem aproveitar uma permissão escrita para
  `/webhooks`. Uma condição de caminho negada segue a mesma regra: uma
  negação em "POST e não `/api`" bloqueia `POST /login/../api`.
- O caminho de uma condição é escrito resolvido (escapes `%`, `//`, `.`,
  `..` e uma `/` final são recusados).
- "É igual a" compara o caminho inteiro; "começa com" para em um
  segmento, então `/webhooks` corresponde a `/webhooks` e a
  `/webhooks/github`, mas não a `/webhooksevil`; o `*` de um padrão
  representa qualquer sequência de caracteres, incluindo `/`.
- Um método `GET` também corresponde a `HEAD`.

Não há expressões regulares, então uma condição não pode ser tornada
lenta; um padrão contém no máximo 8 `*`. Componentes não conseguem ler a
query string nem o corpo (um `Visitor` não guarda nenhum dos dois). Para
qualquer coisa que uma condição não consiga expressar, escreva um
[estágio próprio](extending.md#your-own-stage).

## Testar uma requisição {#try-a-request}

`PipelineTrial` executa uma requisição de exemplo por um layout e informa
qual estágio a decidiria e por quê. Apenas os estágios verificados em
memória são executados (as regras de IP, de user agent e de cabeçalho, os
componentes e um estágio da aplicação que declare isso): as regras
armazenadas, os rastreadores confiáveis, a regra de DNS reverso, o
honeypot, as sondas e os filtros são pulados, então um teste não conta,
não armazena e não consulta nada. Você fornece uma função que cria o
estágio de uma entrada:

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

`result.steps` lista cada estágio com seu resultado: `passed`, `decided`,
`skipped`, `off` ou `not_reached`.

## Armazenando uma ordem {#storing-an-order}

Para permitir que um administrador altere a ordem sem um deploy,
armazene-a como configurações em tempo de execução sobre a ordem
configurada. `ArrangePipeline` avalia a nova ordem e recusa uma que tenha
erro (`PipelineRefusedError`, com as constatações); caso contrário,
armazena apenas o que difere da configuração (`pipeline.order`,
`pipeline.enabled`, `pipeline.disabled`) por meio de `UpdateSettings`:

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

Em cada servidor, crie o layout com as configurações armazenadas como
quarto argumento (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) e crie o pipeline a partir de
`layout.enabled()`, novamente sempre que `SettingsUpdated` indicar que
elas mudaram. Um estágio desativado nunca é instanciado, portanto seu
construtor não custa nada.

## Veja também {#see-also}

- [Como funciona](how-it-works.md): os estágios e seus veredictos.
- [Estendendo o Shieldon](extending.md): estágios próprios, que se descrevem para a
  verificação de ordem.
- [Configuração](configuration.md#run-time-settings): as configurações em
  que a ordem é armazenada.
