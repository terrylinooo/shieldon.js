# Sondas de scanner

[Toda a documentação](README.md)

Scanners de vulnerabilidade tentam os mesmos caminhos em todo site:
`/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, o nome de uma web shell. O estágio
`ProbeRule` nega essas requisições e bane o cliente que continua tentando.
Esta página aborda o banimento, o catálogo de caminhos, como escolher
grupos e escrever padrões, por que suas próprias rotas sempre vencem e
como o estágio enxerga requisições que nenhuma rota responde.

## O que faz {#what-it-does}

`ProbeRule` nega uma requisição para um caminho de sonda, com qualquer
método, com o motivo `scan_probe`, e bane o cliente assim que ele tiver
feito `banAfter` requisições desse tipo dentro de `banWindow` segundos
(3 em 10 minutos por padrão) por `banSeconds` (um dia; `null` em
definitivo, o que também o envia aos
[firewalls de borda](edge-firewalls.md)). Cada sonda é negada de qualquer
forma: a contagem apenas poupa uma pessoa que seguiu um único link
antigo, enquanto um scanner tenta dezenas.

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- O estágio solicita o banimento; o `RequestedBans` do `Firewall` o
  armazena e conta as sondas no store de contadores que você
  fornecer. Sem `counters`, a primeira sonda já bane; sem `requestedBans`,
  nada é banido.
- A contagem é mantida no store de contadores, portanto é
  compartilhada pelos seus processos e servidores quando o store
  também for.
- Ele conta um cliente IPv6 pela sua rede (`ipv6Prefix` de
  `RequestedBans`, /64 por padrão), como faz o filtro de frequência; cada
  endereço capturado pela contagem é banido.
- O banimento é [alertado](alerts.md) como `probe_ban`, que não está entre
  os tipos padrão dos alertas, pois sondas são o ruído de fundo de
  qualquer site público.

## O catálogo {#the-catalogue}

Os caminhos vêm em grupos, mantidos em `DefaultCatalogue.GROUPS` e
atualizados com o pacote:

| Grupo          | Exemplos                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, em qualquer profundidade                                |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (não `wp-content/uploads`)                     |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` em qualquer profundidade; `/pma/`, `/adminer/` a partir da raiz                                                    |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                                        |
| `cms`          | caminhos de Drupal, Joomla, Magento, TYPO3 e outros CMS                                                                                           |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; `/actuator/` a partir da raiz                                            |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                                              |
| `backups`      | `*.sql` e seus arquivos compactados, `backup.zip`, `site.tar.gz`, `*.php.bak` e outras cópias de editor; `/backup/`, `/backups/` a partir da raiz |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                                  |
| `devices`      | caminhos de roteadores, gateways VPN, Exchange, Tomcat, WebLogic e Solr                                                                           |
| `php_files`    | qualquer URL `.php`, `.asp`, `.aspx` ou `.jsp`; desativado por padrão, para uma aplicação que não serve nenhuma delas                             |

Um padrão que é uma palavra comum (`backups`, `adminer`, `actuator`)
corresponde apenas a partir da raiz, então `/settings/backups` continua
sendo seu.

## Escolhendo grupos e padrões {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` é todo grupo, exceto os de
  `DefaultCatalogue.OFF` (`php_files`). Passe os nomes a deixar de fora
  em vez disso, como acima. Construa a partir dele em vez de copiar as
  listas, para que uma atualização traga os caminhos que os scanners
  adotaram desde então.
- Uma aplicação Node.js não serve arquivos `.php`, então muitas vezes vale
  a pena ativar `php_files`: `DefaultCatalogue.groups([])` mantém todos os
  grupos.
- Adicione grupos próprios ao objeto, antes ou depois dos do catálogo:
  eles são testados em ordem, e uma correspondência indica seu grupo.
- O segundo argumento de `ProbeCatalogue` lista as exceções: caminhos que
  nunca são sondas, como os que o seu site serve sem a aplicação, ou que
  costumava servir (um site que saiu do WordPress mantém links antigos
  para `/wp-content/...`).

Para ver o que o catálogo diz de um caminho, pergunte a ele:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Escrevendo um padrão {#writing-a-pattern}

Um padrão é escrito da mesma forma que os do catálogo, sem expressões
regulares:

| Padrão          | Corresponde a                                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | Esse caminho, a partir da raiz.                                                                                         |
| `/wp-admin/`    | Uma `/` final: o caminho e tudo abaixo dele.                                                                            |
| `/*.sql`        | `*` representa quaisquer caracteres dentro de um segmento.                                                              |
| `**/.env`       | Um primeiro segmento `**` corresponde em qualquer profundidade: `/.env`, `/api/.env` e `/laravel/core/.env` igualmente. |

Maiúsculas e minúsculas são ignoradas. Um padrão precisa de pelo menos 3
caracteres além de `*` e `/`, e de no máximo 8 asteriscos, para que nenhum
possa capturar todos os caminhos. Um padrão não pode terminar um segmento
com um ponto, que nenhum caminho comparado mantém. Um padrão que não se
encaixa lança `InvalidProbePatternError` quando o catálogo é criado.

Os caminhos são comparados decodificados e resolvidos, com `\` lida como
`/`, cada segmento cortado em um byte NUL e sem pontos e espaços finais,
então `/%2eenv`, `//.env`, `/x/../.env`, `/.ENV` e `/.env.` são todos
`/.env`.

## Uma rota da sua aplicação sempre vence {#a-route-of-your-app-always-wins}

Um caminho que a sua aplicação serve nunca é uma sonda, digam o que
disserem os padrões: uma aplicação que serve `/info.php` o mantém. Informe
ao estágio quais caminhos são seus com `routes`, um `AppRoutes`: um único
método, `answering(visitor)`, que indica o que da aplicação responde ao
caminho do visitante, ou retorna `null`.

- `StaticAppRoutes` recebe a lista de caminhos que a sua aplicação serve,
  escritos como padrões (`'/info.php'`, `'/admin/'`, `'**/status.json'`).
- Sobre um roteador próprio, implemente `answering()` a partir da
  correspondência do roteador. Ele precisa responder imediatamente (o
  estágio decide em memória) e nunca lançar exceção: um caminho que ele
  não consegue situar não é da aplicação.
- Uma rota curinga (o fallback de uma aplicação de página única,
  `app.get('*')`) responde a todos os caminhos, então ela não deve contar:
  retorne `null` para ela, ou uma rota curinga deixaria todas as sondas
  passarem.

## Alcançando as sondas que nenhuma rota responde {#reaching-the-probes-no-route-answers}

![Como uma sonda de scanner chega ao firewall: o middleware é executado antes do seu roteador em toda requisição, então um caminho que nenhuma rota responde, um que uma rota curinga captura e um que uma rota sua serve chegam todos ao estágio de sondas de scanner; uma sonda é negada com um 403 registrado como scan_probe e o cliente é banido na terceira sonda em 10 minutos, enquanto um caminho que a sua aplicação serve (AppRoutes) vai para o seu handler.](../../images/probes.svg)

A maioria das sondas não corresponde a nenhuma rota da sua aplicação. O
middleware do Shieldon é executado antes do seu roteador, em toda requisição,
então ele as vê mesmo assim: coloque-o em primeiro lugar, antes das rotas,
dos arquivos estáticos e do handler de 404. Uma requisição que o firewall
nunca vê não pode ser negada: uma página em cache na frente da aplicação
(um CDN, um arquivo estático que o servidor web serve) nunca chega ao
Node.js, nem uma sonda que o próprio servidor web responde.

## Acertos que não banem {#hits-that-do-not-ban}

O restante funciona como no
[honeypot](honeypot.md#hits-that-do-not-ban):

- Um endereço interno é negado, mas nunca banido.
- Um banimento manual permanece como está.
- Um cliente que alega o user agent de um rastreador confiável sem ser
  verificado é banido por no máximo 10 minutos, quando você passa
  `crawlers`.
- A requisição de um navegador feita para outro site (um `<img>` na
  página de alguém apontando para `/.env`) é negada, mas não banida, a
  menos que você passe `banCrossSite: true`; consulte
  [Banir requisições feitas para outros sites](cross-site-bans.md) para
  saber o que a opção captura e o que não captura.

Mantenha o estágio abaixo da regra de IP, das regras armazenadas e dos
rastreadores confiáveis; permita os seus próprios scanners de segurança
antes de apontá-los para o site.

## Veja também {#see-also}

- [Honeypot](honeypot.md).
- [Banir requisições feitas para outros sites](cross-site-bans.md).
- [Componentes de regras](rule-components.md): a verificação de ordem.
