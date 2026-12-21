# Como funciona

[Toda a documentação](README.md)

Esta página explica o que o Shieldon faz com uma requisição: os termos
que utiliza, as camadas em que defende, o pipeline de inspeção pelo qual
toda requisição passa, os veredictos que pode alcançar, as regras e
filtros que chegam a eles e os banimentos que vêm em seguida. As páginas
vinculadas a partir daqui detalham cada parte por completo.

## Termos {#terms}

| Termo                            | Significado                                                                                                                                                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estágio                          | Uma etapa do pipeline de inspeção: uma regra ou um filtro.                                                                                                                                                                                                                                                    |
| Regra                            | Um estágio que decide com base na aparência da requisição (seu endereço, user agent, cabeçalhos, caminho).                                                                                                                                                                                                    |
| Filtro                           | Um estágio que decide com base em como o cliente se comporta ao longo do tempo (suas contagens).                                                                                                                                                                                                              |
| Componente                       | Um estágio criado a partir de dados, sem código; consulte [Componentes de regras](rule-components.md).                                                                                                                                                                                                        |
| Veredicto                        | O que um estágio decide: allow, deny, challenge ou queue.                                                                                                                                                                                                                                                     |
| Bloqueada                        | Uma requisição que recebeu qualquer veredicto diferente de allow.                                                                                                                                                                                                                                             |
| Rastreador confiável             | Um rastreador de mecanismo de busca (Google, Bing e outros) verificado por DNS.                                                                                                                                                                                                                               |
| Banimento temporário             | Um banimento que começa quando um estágio (geralmente um filtro) desafia um visitante; ele termina após algum tempo ou quando o visitante resolve o CAPTCHA.                                                                                                                                                  |
| Banimento permanente             | Um banimento que nunca expira sozinho e que um CAPTCHA não pode suspender: um banimento escalado, um banimento manual sem expiração ou um banimento solicitado por estágio sem expiração. Estes, assim como banimentos manuais com expiração, podem ser enviados aos [firewalls de borda](edge-firewalls.md). |
| Banimento manual                 | Um banimento criado por um administrador (`BanIp`), com ou sem expiração. Um CAPTCHA não pode suspendê-lo.                                                                                                                                                                                                    |
| Banimento solicitado por estágio | Um banimento que um estágio solicita ao negar, como o do honeypot: por um dia por padrão, ou sem expiração.                                                                                                                                                                                                   |

## Camadas {#layers}

![Camadas do Shieldon: as requisições passam pela lista de bloqueio de borda (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), que descarta clientes banidos, depois por uma camada opcional de servidor executando fail2ban, e então pelo middleware de firewall e pipeline de inspeção da sua aplicação JavaScript / TypeScript (Node.js), retornando allow, deny 403, challenge CAPTCHA ou queue 503; banimentos que expiram permanecem na aplicação, enquanto banimentos permanentes (por escalada, desativada por padrão) e banimentos manuais são enviados à borda e gravados em um log para o fail2ban.](../../images/layers.svg)

O Shieldon defende em camadas. De fora para dentro, uma requisição
encontra:

- **Borda.** Cloudflare, AWS WAF, Google Cloud Armor ou Azure WAF, à
  frente do servidor. Banimentos permanentes podem ser enviados para lá,
  de modo que um cliente banido é descartado antes de custar qualquer
  recurso ao servidor. Atrás de uma borda, o Shieldon lê o endereço real
  do cliente no cabeçalho da borda. Consulte
  [Firewalls de borda](edge-firewalls.md).
- **Servidor** (opcional). fail2ban, entre a borda e a aplicação. O
  Shieldon nunca altera o firewall do próprio servidor, mas algumas
  linhas suas podem gravar cada banimento permanente em um log lido pelo
  fail2ban, para que o firewall do servidor descarte o cliente antes que
  o Node.js seja executado. Isso se adequa a um único servidor que os
  visitantes alcançam diretamente; atrás de uma borda, o servidor enxerga
  apenas o endereço da borda. Consulte [fail2ban](fail2ban.md).
- **Aplicação.** O Shieldon é executado antes do seu código. Suas regras
  decidem com base na aparência de uma requisição, seus filtros com base
  no comportamento do cliente; um cliente suspeito recebe um CAPTCHA e um
  banimento temporário, e aquele que insiste pode ser banido em
  definitivo.

## O pipeline de inspeção {#the-inspection-pipeline}

![Como uma requisição percorre o pipeline de inspeção: os estágios são executados em ordem, primeiro a regra de IP e as regras armazenadas, depois os rastreadores confiáveis, o honeypot, as sondas de scanner e as demais regras, e em seguida os filtros; o primeiro estágio que retornar um veredicto decide; allow deixa a requisição passar para a aplicação, deny responde 403, challenge exibe um CAPTCHA e inicia um banimento temporário, queue responde 503; uma requisição que nenhum estágio decide é permitida.](../../images/pipeline.svg)

Cada requisição torna-se um `Visitor` (IP, user agent, cabeçalhos,
sessão, método, caminho), criado por uma `VisitorFactory`. O `Firewall`
o executa pelo `InspectionPipeline`: os estágios que você fornece, em
ordem. O primeiro estágio que retornar um veredicto decide; um visitante
que passa por todos os estágios é permitido.

A ordem que o Shieldon traz (`BuiltinStages.CLASSES`, a ordem da
configuração padrão do pacote PHP):

| Estágio              | A partir do que decide                                                          |
| -------------------- | ------------------------------------------------------------------------------- |
| `IpRule`             | As listas de permissão e de negação de IP.                                      |
| `RuleListRule`       | As permissões e banimentos armazenados no store de regras.                      |
| `TrustedBotRule`     | Rastreadores confiáveis: mecanismos de busca, verificados por DNS.              |
| `HoneypotRule`       | Uma requisição para uma [URL chamariz](honeypot.md).                            |
| `ProbeRule`          | Um caminho que [scanners de vulnerabilidade](scanner-probes.md) tentam acessar. |
| `UserAgentRule`      | O user agent.                                                                   |
| `HeaderRule`         | Os cabeçalhos da requisição.                                                    |
| `RdnsRule`           | O nome de DNS reverso do cliente.                                               |
| `FrequencyFilter`    | Quantas requisições o cliente enviou.                                           |
| `CookieFilter`       | Se o cliente executou o script do [cookie JavaScript](javascript-cookie.md).    |
| `RefererFilter`      | Requisições sem `Referer`.                                                      |
| `MultiSessionFilter` | Sessões por cliente.                                                            |
| `SessionLimitFilter` | Visitantes on-line simultaneamente.                                             |

Inclua apenas os estágios que você quer: um estágio deixado de fora não
custa nada. Mantenha as regras antes dos filtros: um IP permitido ou um
rastreador confiável pula todos os estágios posteriores à sua regra.
`OrderJudge` verifica uma ordem e diz o que há de errado nela (um filtro
acima da lista de permissão, as regras armazenadas deixadas de fora
enquanto os banimentos temporários estão ativos, ...); consulte
[Componentes de regras](rule-components.md#the-order-check). Uma
requisição que nenhum estágio decide recebe `Verdict.undecided()`, uma
permissão: teste um veredicto com `isAllowed()` ou com seu `action`,
nunca comparando-o com `Verdict.allow()`.

## Veredictos {#verdicts}

| Veredicto | O que o visitante recebe do middleware                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| allow     | Sua aplicação.                                                                                                                                                                  |
| deny      | Uma página de rejeição 403.                                                                                                                                                     |
| challenge | Uma página 403 com um [CAPTCHA](captcha.md). Resolvê-lo suspende o banimento temporário do visitante, reinicia suas contagens e o envia de volta à página que havia solicitado. |
| queue     | Uma página 503 informando que o site está ocupado (o limite de usuários on-line).                                                                                               |

Clientes que pedem JSON (o primeiro tipo do seu `Accept` é JSON) recebem
`{"message", "action"}` em vez disso, com `retry_after` e um cabeçalho
`Retry-After` quando o bloqueio termina, ou uma `position` na fila.
`Retry-After` também é enviado com as páginas 403, propositalmente: um
banimento temporário termina, e esse é o cabeçalho que os clientes já
leem para "volte mais tarde".

Códigos internos de motivo (como `minutely_limit`) nunca são exibidos, a
menos que você passe `showReason: true` para o middleware: útil para
suporte, mas informa a um scraper qual limite ele atingiu. O detalhe do
veredicto nunca é exibido. Os textos das páginas podem ser traduzidos;
consulte [Configuração](configuration.md#pages-and-translations).

## Regras {#rules}

**Regras** decidem com base na aparência da requisição:

- `IpRule`: endereços IPv4 e IPv6 e faixas CIDR. A lista de permissão
  vence; `denyAll` nega todos os que não estiverem permitidos.
- `RuleListRule`: as permissões e banimentos no store de regras
  (permissões e banimentos manuais, banimentos temporários, banimentos
  solicitados pelos estágios) e a escalada.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook e Twitter, além
  de qualquer rastreador que você adicionar, verificados por DNS reverso
  e direto. Um rastreador confiável é permitido; impostores que usam seu
  user agent são negados. Cada resultado é lembrado por endereço, e novos
  endereços são verificados dentro de um orçamento de consultas por
  cliente e no total (`lookupsPerClient`, `lookupsTotal`), de modo que uma
  enxurrada de rastreadores falsos não consiga manter o resolvedor
  ocupado.
- `HoneypotRule`: bane um cliente que requisita uma URL chamariz;
  consulte [Honeypot](honeypot.md).
- `ProbeRule`: nega os caminhos que scanners de vulnerabilidade tentam
  acessar, como `/.env` ou `/wp-login.php`, e bane um cliente que
  insiste; consulte [Sondas de scanner](scanner-probes.md).
- `UserAgentRule`: fragmentos de user agents a negar e, opcionalmente,
  um user agent vazio.
- `HeaderRule`: valores de cabeçalho a negar e cabeçalhos que todo
  navegador envia e que uma requisição precisa ter.
- `RdnsRule`: nega nomes de host sob os domínios que você listar e,
  opcionalmente, clientes sem nome de host ou cujo nome de host não
  resolve de volta para o mesmo endereço. Ele consulta o DNS a cada
  requisição (com cache por endereço) sem orçamento de consultas,
  portanto use-o apenas atrás de algo que limite isso, como um CDN ou um
  limite de taxa em um proxy.

[Configuração](configuration.md#the-stages) lista as opções de cada
estágio.

## Filtros {#filters}

**Filtros** contam o que cada cliente faz no `CounterStore` e desafiam
um cliente que ultrapassa um limite:

- `FrequencyFilter`: requisições por segundo, minuto, hora e dia; cada
  limite que você deixa de fora (ou define como `null`) fica desativado.
  Os padrões do pacote PHP são 5, 60, 1.000 e 5.000.
- `CookieFilter`: um cookie definido por JavaScript; consulte
  [O cookie JavaScript](javascript-cookie.md).
- `RefererFilter`: requisições sem `Referer`.
- `MultiSessionFilter`: sessões distintas por cliente. Ele precisa da
  opção `sessionId` do middleware.
- `SessionLimitFilter`: visitantes on-line simultaneamente. Em vez de um
  desafio, um visitante acima do limite é colocado na fila (um 503). Os
  visitantes são contados por sessão, então um bot que descarta seu
  cookie de sessão ocupa uma nova vaga a cada requisição: mantenha o
  filtro de frequência antes dele.

Um cliente é um endereço IPv4 ou um `/64` IPv6 (`ipv6Prefix`). Todos os
processos que atendem requisições devem compartilhar o store de
contadores; consulte
[Executando em vários servidores](several-servers.md).

## Banimentos {#bans}

- **Banimentos temporários.** Com `TemporaryBans` fornecido ao
  `Firewall`, um visitante desafiado por um estágio é banido pelos seus
  `seconds` (3.600, uma hora) e vê o CAPTCHA a cada requisição até
  resolvê-lo ou até o banimento terminar. Sem ele, o desafio dura apenas
  enquanto durar a janela que foi acionada.
- **Escalada** (desativada por padrão). `RuleListRule` com uma
  `Escalation` bane em definitivo um visitante banido que continua
  enviando requisições em rápida sucessão: `attempts` (10) requisições,
  cada uma no máximo `within` (5) segundos após a anterior; uma pausa
  maior que `resetAfter` (1.800) segundos reinicia a contagem. Isso custa
  uma escrita no store de regras por requisição de um visitante
  banido. Ative com cuidado: um banimento permanente nunca expira, e
  pessoas também o acionam (alguém recarregando a página de desafio, uma
  aplicação de página única que dispara várias requisições por tela,
  muitos usuários atrás de um mesmo IP compartilhado, rastreadores de
  redes sociais que buscam um link várias vezes).
- **Banimentos manuais** são feitos com `BanIp`; consulte
  [Configuração](configuration.md#actions). Um CAPTCHA não pode
  suspendê-los.
- **Banimentos solicitados por um estágio.** O [honeypot](honeypot.md) e
  as [sondas de scanner](scanner-probes.md) pedem ao `Firewall` que bana
  o cliente, por um dia por padrão; forneça a ele um `RequestedBans` para
  armazená-los. Um [estágio próprio](extending.md#asking-for-a-ban)
  também pode pedir.

Os banimentos são lidos pela `RuleListRule`: sem ela, os banimentos
temporários são armazenados, mas nada age sobre eles. Banimentos
permanentes podem ser enviados aos
[firewalls de borda](edge-firewalls.md) e ao [fail2ban](fail2ban.md).

## Eventos {#events}

Forneça ao `Firewall` e às ações um `EventDispatcher` para saber o que
eles fazem: `IpBanned`, `BanEscalated` e `VisitorBlocked` vindos do
firewall, `CaptchaPassed` vindo de `ResolveChallenge` e os eventos das
[ações](configuration.md#actions). Os [alertas](alerts.md) são
listeners desses eventos, assim como o log do [fail2ban](fail2ban.md).

## Veja também {#see-also}

- [Componentes de regras](rule-components.md): a verificação de ordem e
  os estágios criados a partir de dados.
- [Configuração](configuration.md): todas as opções das regras, filtros
  e banimentos.
- [Limitações conhecidas](known-limitations.md).
