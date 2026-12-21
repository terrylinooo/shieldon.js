# Executando em vários servidores

[Toda a documentação](README.md)

O Shieldon funciona da mesma forma em um processo e em vários: um
cluster, PM2, vários contêineres ou vários servidores atrás de um
balanceador de carga, desde que compartilhem o estado descrito abaixo.
Esta página lista onde fica cada estado, o que precisa ser compartilhado,
o que quebra quando não é, e como executar as tarefas agendadas e confiar
nos proxies entre servidores.

Um único processo não precisa de nada disso: os stores em memória e
SQLite funcionam ali.

## Em resumo {#in-short}

Todo processo que atende requisições precisa compartilhar um único store
de regras e um único store de contadores, e os drivers de CAPTCHA
auto-hospedados precisam do mesmo segredo em cada um. Caso contrário,
cada processo conta por conta própria, e um cliente que distribua suas
requisições entre eles passa abaixo dos limites. Execute a limpeza, os
resumos de alertas e a sincronização de borda a partir de uma única
tarefa agendada, não no caminho das requisições.

## Onde fica cada estado {#what-state-lives-where}

| Estado                                                                                                                                                                                                                                                                                                                  | Onde                                                                         | Compartilhado por                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Regras (banimentos, permissões, banimentos temporários e suas tentativas de escalada)                                                                                                                                                                                                                                   | o `RuleRepository`: `SqlRuleRepository`, tabela `shieldon_rules`             | o banco de dados                                                                        |
| Logs                                                                                                                                                                                                                                                                                                                    | o `LogRepository`: `SqlLogRepository`, tabela `shieldon_logs`                | o banco de dados                                                                        |
| Configurações em tempo de execução, a ordem do pipeline e as chaves liga/desliga                                                                                                                                                                                                                                        | o `SettingsRepository`: `SqlSettingsRepository`, tabela `shieldon_settings`  | o banco de dados; o seu próprio cache delas precisa ser atualizado em `SettingsUpdated` |
| Estado da sincronização de borda (última execução, entradas armazenadas)                                                                                                                                                                                                                                                | o `EdgeStateRepository`: `SqlEdgeStateRepository`                            | o banco de dados                                                                        |
| Contadores de filtro (frequência, cookie, referer, multissessão), as sondas contadas antes de um banimento, pools de limite de sessão, tokens de CAPTCHA usados, o limite de erros do quebra-cabeça deslizante, o limite do formulário de desafio, cotas de consulta dos rastreadores confiáveis, throttling de alertas | o `CounterStore`: `SqlCounterStore`, ou `CacheCounterStore` sobre um `Cache` | o banco de dados, ou um cache que todo processo alcança                                 |
| Respostas DNS para as regras de rastreador confiável e rDNS                                                                                                                                                                                                                                                             | o `Cache` do `CachedResolver`                                                | nada necessário: um cache por processo apenas consulta novamente                        |
| Tokens de CAPTCHA                                                                                                                                                                                                                                                                                                       | o formulário do visitante, assinado com o segredo do driver                  | o mesmo segredo em todo processo                                                        |
| Cópias redimensionadas dos fundos do quebra-cabeça deslizante                                                                                                                                                                                                                                                           | o processo, e `cacheDirectory` no disco de cada servidor                     | nada necessário: cada processo decodifica uma imagem uma vez                            |
| Arquivo de armadilhas do honeypot                                                                                                                                                                                                                                                                                       | o caminho do `TrapFile`                                                      | o deploy: todo servidor recebe o mesmo arquivo                                          |

Os CAPTCHAs de imagem, prova de trabalho e quebra-cabeça deslizante não guardam nada em
sessão: seus tokens são assinados para o IP do visitante e marcados como
usados no store de contadores, de modo que um token emitido por um
processo só é aceito por outro quando ambos têm o mesmo segredo e o mesmo
store de contadores. O limite de erros do quebra-cabeça deslizante também fica no store de
contadores. reCAPTCHA e Turnstile são verificados junto ao provedor.

## O que precisa ser compartilhado {#what-must-be-shared}

- **Um único store de regras** para todo processo: os stores SQL em um
  único banco de dados. Crie as tabelas uma vez por deploy
  (`SqlSchema.create()` é idempotente).
- **Um único store de contadores** para todo processo: `SqlCounterStore`
  no mesmo banco de dados (atômico), ou `CacheCounterStore` sobre um cache
  que todo processo alcança: `FileCache` em um diretório compartilhado
  pelos processos de um mesmo host, ou um adaptador seu sobre Redis ou
  Memcached entre hosts.
- **Os `counters` do middleware.** O limite de taxa do formulário de
  desafio é contado no store do próprio middleware, que é um store em
  processo, a menos que você passe o store compartilhado como `counters`.
- **O mesmo segredo de CAPTCHA** em todo processo (e o mesmo store de
  contadores, acima).
- **O id da sessão.** Os filtros de sessão (`MultiSessionFilter`,
  `SessionLimitFilter`) contam pelo id de sessão que o `sessionId` do
  middleware fornece, nunca pelo que a sessão guarda. Todo processo
  precisa ler o mesmo id a partir do cookie do visitante; eles precisam
  do store de contadores compartilhado, não de um store de sessões
  compartilhado nem de sticky sessions.

## O que quebra quando não é {#what-breaks-when-it-is-not}

- **Contadores na memória de cada processo** (`InMemoryCounterStore`,
  `MapCache`). Cada processo conta por conta própria. Um atacante que
  distribui requisições entre N processos envia N vezes o limite antes
  que um filtro dispare; um token de CAPTCHA já usado em um processo é
  aceito novamente em outro, e cada processo gasta a sua própria cota de
  consultas dos rastreadores confiáveis.
- **Regras na memória de cada processo** (`InMemoryRuleRepository`). Um
  banimento feito em um processo é desconhecido pelos outros.
- **`node:sqlite` compartilhado por vários processos.** Suas chamadas são
  síncronas, então, enquanto uma instrução espera pelo lock de outro
  processo, todo o event loop espera com ela; veja
  [Armazenamento](storage.md). Use um `timeout` curto e WAL, ou MySQL ou
  PostgreSQL.
- **Um segredo de CAPTCHA diferente em cada processo.** Um token assinado
  em um processo é recusado em outro.

## Agendamento {#scheduling}

Execute as tarefas que atuam sobre os stores compartilhados ou sobre um
provedor uma vez por cluster: pelo cron em um único servidor, ou sob um
lock seu.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- A sincronização de borda (`EdgeSync.run()`,
  [Firewalls de borda](edge-firewalls.md)) a cada cinco minutos, uma
  execução por vez para cada lista.
- As faixas de borda atualizadas (`EdgeRanges.write()`) são arquivos no
  disco local: atualize-as em todo servidor, ou mantenha o diretório em
  um armazenamento que eles compartilhem.

## Proxies confiáveis atrás de um balanceador de carga e de uma borda {#trusted-proxies-behind-a-load-balancer-and-an-edge}

O endereço do cliente precisa sobreviver a cada salto:

- **Apenas um balanceador de carga.** Liste seus endereços ou sua sub-rede:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Uma borda (Cloudflare, CloudFront, Google, Azure Front Door) à frente
  de um balanceador de carga.** Crie os visitantes para a borda e liste a
  sub-rede do balanceador de carga como `proxies`:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  O Shieldon então confia nas faixas da borda e no seu balanceador de
  carga, e percorre o `X-Forwarded-For` a partir da direita, passando por
  ambos. Veja
  [Firewalls de borda](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Torne os servidores acessíveis apenas pelo balanceador de carga; caso
  contrário, um cliente pode se conectar diretamente e informar nos
  cabeçalhos qualquer endereço que quiser.
- Liste os endereços dos servidores, do balanceador de carga e do gateway
  NAT no `neverBlock` da sincronização de borda e na lista de permissão de
  IP, para que nunca sejam enviados à borda nem banidos.

## Veja também {#see-also}

- [Armazenamento](storage.md).
- [Instalação](installation.md).
