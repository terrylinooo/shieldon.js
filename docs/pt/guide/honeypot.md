# Honeypot

[Toda a documentação](README.md)

Scanners extraem endpoints de API dos scripts de um site e os testam. O
honeypot dá a eles alguns para encontrar: URLs chamariz que parecem
endpoints de pagamento, pedido e conta, ocultas no seu JavaScript
compilado, que nenhuma pessoa jamais requisita. Esta página aborda o que
acontece quando uma delas é requisitada, as requisições que são negadas
sem banimento, como configurar as armadilhas e como mantê-las
funcionando.

![O honeypot: TrapGenerator grava caminhos chamariz em shieldon-honeypot.json; o seu build coloca código chamariz que os nomeia no JavaScript compilado; um scanner que requisita um chamariz é negado e banido, enquanto uma requisição cross-site de navegador é negada, mas não banida por padrão.](../../images/honeypot.svg)

## O que uma armadilha faz {#what-a-trap-does}

Uma requisição para uma armadilha, com qualquer método, é negada e o
endereço é banido por `banSeconds` (86.400, um dia; `null` em definitivo,
o que também o envia aos [firewalls de borda](edge-firewalls.md); um
banimento que expira permanece na aplicação). O motivo do veredicto é
`honeypot`, e o banimento é [alertado](alerts.md) como `honeypot_ban`.

O estágio apenas solicita o banimento: forneça ao `Firewall` um
`RequestedBans` para armazená-lo. Sem ele, cada requisição a uma armadilha
é negada e nada mais.

## Acertos que não banem {#hits-that-do-not-ban}

Alguns acertos são negados sem banimento, para que ninguém possa voltar o
honeypot contra os seus próprios visitantes:

- A requisição de um navegador que não é o próprio script do site fazendo
  fetch: somente `Sec-Fetch-Site` `same-origin` (ou `none`),
  `Sec-Fetch-Dest` `empty`, `Sec-Fetch-Mode` `cors` (ou `same-origin`) e
  ausência de `Sec-Purpose` são banidos. Um `<img>` em outro site
  apontando para uma armadilha, um link para uma delas e um `<a ping>` ou
  `<link rel=prefetch>` em HTML publicado pelos seus usuários não banem
  ninguém. Uma requisição sem nenhum desses cabeçalhos (scanners, scripts,
  clientes de linha de comando) é banida, a menos que envie `Sec-Purpose`
  (um prefetch ou prerender).

  Os cabeçalhos são a palavra do cliente: um scanner que envia
  `Sec-Fetch-Site: cross-site` em toda requisição escapa do banimento.
  Cada requisição dele a uma armadilha continua sendo negada, mas seu
  endereço não é banido para o restante do site. Para bani-lo mesmo
  assim, passe `banCrossSite: true`: uma requisição que informa
  `Sec-Fetch-Site: cross-site` ou `same-site` passa então a banir
  independentemente do que digam seus outros cabeçalhos. O preço é o
  ataque que o padrão evita: qualquer página que seus visitantes abrirem
  pode então colocar uma armadilha em um `<img>` e fazer com que sejam
  banidos. Uma armadilha fica oculta nos seus scripts, então uma página
  precisa ler o seu bundle para encontrar uma; consulte
  [Banir requisições feitas para outros sites](cross-site-bans.md).

- Um endereço interno (loopback, privado, CGNAT). Atrás de um proxy no
  qual o `VisitorFactory` não confia, todo cliente se parece com o proxy;
  bani-lo baniria todo mundo. Confie primeiro nos seus proxies (consulte
  [Instalação](installation.md#behind-a-cdn-or-a-load-balancer)).

## Configurando {#setting-it-up}

1. Crie o arquivo de armadilhas uma única vez e mantenha-o junto com a
   aplicação (faça commit dele, ou grave-o no servidor e preserve-o entre
   deploys):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Isso grava caminhos como `/api/v2/orders/8507519/refund` ou
   `/api/internal/invoices/9447806/pdf`, no mesmo formato do
   `shieldon-honeypot.json` do pacote PHP. Passe
   `allowed: (path) => boolean` para `generate()` para recusar caminhos
   que uma rota da sua aplicação responde.

2. Coloque `HoneypotRule` no pipeline, abaixo da regra de IP e das regras
   armazenadas, e forneça ao `Firewall` um `RequestedBans`:

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. Coloque as armadilhas nos seus scripts compilados, onde os scanners
   procuram endpoints. `(await traps.load())?.traps` as lista (`null`
   quando o arquivo está ausente ou inutilizável); cada `Trap` tem um
   `path` e um `name` que parece o de um endpoint (`ordersRefund`).
   Grave-as em um módulo que o seu front-end importa pelos efeitos
   colaterais, para que o bundler o mantenha:

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   O código nunca é chamado: não executa nada e não requisita nada.

4. Faça o deploy e envie toda requisição pelo firewall, com qualquer
   método: uma armadilha não corresponde a nenhuma rota sua, então o
   middleware precisa rodar antes do 404 do seu roteador.

## Gerenciando as armadilhas {#managing-the-traps}

`await traps.problem()` informa por que um arquivo de armadilhas não pode
ser usado, ou `null`; `await traps.exists()`, se ele existe. Para fazer o
rodízio das armadilhas, grave um novo arquivo, recompile o front-end e
faça o deploy de ambos juntos. O estágio lê um arquivo de armadilhas novo
ou editado na requisição seguinte (um `stat()` por requisição e um parse
quando o arquivo mudou). Sem um arquivo de armadilhas, o estágio deixa
todos passarem.

O arquivo é JSON simples, então você também pode editar os caminhos
manualmente; um caminho deve ter de dois a doze segmentos de letras,
dígitos, `.`, `_`, `~` e `-`. As requisições são comparadas em
minúsculas, então `/API/V2/...` é a armadilha `/api/v2/...`.

## Onde ele fica na ordem {#where-it-sits-in-the-order}

Mantenha `HoneypotRule` abaixo da regra de IP, das regras armazenadas e
dos rastreadores confiáveis (a
[verificação de ordem](rule-components.md#the-order-check) avisa caso
contrário): um endereço permitido e um rastreador confiável, que
renderiza scripts e pode seguir uma URL que encontra, passam por ele sem
serem verificados.

Um cliente que alega o user agent de um rastreador que o estágio de
rastreadores confiáveis não conseguiu verificar (seu orçamento de
consultas esgotado, ou o DNS falhando) é banido por no máximo 10 minutos
quando você passa `crawlers`; sem eles, ou sem um estágio de rastreadores
confiáveis acima que negue impostores, nada verifica a alegação, e ele é
banido como qualquer outro. Um visitante que já está sob um banimento
temporário recebe a página de desafio em uma armadilha, como em qualquer
página: o banimento vem depois do banimento temporário. Permita os seus
próprios monitores e scanners de segurança antes de apontá-los para o
site.

## Veja também {#see-also}

- [Sondas de scanner](scanner-probes.md): o outro estágio que bane por
  uma URL que nenhum visitante pede.
- [Banir requisições feitas para outros sites](cross-site-bans.md).
