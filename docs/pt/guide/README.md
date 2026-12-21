# Documentação do Shieldon for JavaScript

Os guias para instalar, configurar e executar o Shieldon for
JavaScript / TypeScript (Node.js), o port do Core do firewall de aplicação
web Shieldon 3.x. Comece por [Instalação](installation.md) e
[Como funciona](how-it-works.md); o restante pode ser lido em qualquer
ordem. A página principal do projeto é o [README](../../../readmes/README.pt.md).

Os guias abaixo são para quem instala e opera o Shieldon. Um guia com mais
de 400 linhas começa com uma lista das suas seções.

## Primeiros passos {#getting-started}

| Documento                        | O que cobre                                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Instalação](installation.md)    | Requisitos, o pacote, as tabelas, o middleware, o endereço do cliente atrás de um CDN ou de um balanceador de carga, as tarefas agendadas, a atualização do Shieldon. |
| [Como funciona](how-it-works.md) | Os termos, as camadas, o pipeline de inspeção, veredictos, regras, filtros, banimentos e eventos.                                                                     |
| [Configuração](configuration.md) | As opções de cada estágio, as configurações em tempo de execução, as ações que banem e permitem, e as páginas exibidas aos visitantes e suas traduções.               |
| [O middleware](middleware.md)    | `shieldonHandler`, `shieldonMiddleware` e `Shield`: cada opção, o formulário de desafio, as falhas e o veredicto de uma requisição que passou.                        |
| [Frameworks](frameworks.md)      | Express, Fastify, Koa, Hono, NestJS e Next.js.                                                                                                                        |

## Proteção {#protection}

| Documento                                                        | O que cobre                                                                                                             |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [Componentes de regras](rule-components.md)                      | A ordem dos estágios e a verificação de ordem, componentes criados a partir de dados sem código, testar uma requisição. |
| [Honeypot](honeypot.md)                                          | URLs chamariz escondidas no seu JavaScript que banem quem requisitar uma delas.                                         |
| [Sondas de scanner](scanner-probes.md)                           | Negar os caminhos que os scanners de vulnerabilidade tentam, e banir quem insiste.                                      |
| [Banir requisições feitas para outros sites](cross-site-bans.md) | Por que uma requisição que um navegador fez para outro site não é banida por padrão, e a chave que a bane.              |
| [O cookie JavaScript](javascript-cookie.md)                      | Desafiar clientes que não executam JavaScript, mantendo os clientes AJAX e de API funcionando.                          |
| [Drivers de CAPTCHA](captcha.md)                                 | Imagem, prova de trabalho, quebra-cabeça deslizante, reCAPTCHA e Turnstile: o que cada um prova e quanto custa.         |

## Operações {#operations}

| Documento                                             | O que cobre                                                                                                                              |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [Armazenamento](storage.md)                           | SQLite, MySQL, PostgreSQL e caches: os stores, suas tabelas e suas transações.                                                           |
| [Alertas](alerts.md)                                  | Alertas de banimento no Slack, Discord e Telegram, e a proteção contra inundação de mensagens.                                           |
| [Firewalls de borda](edge-firewalls.md)               | Enviar banimentos permanentes para Cloudflare, AWS WAF, Google Cloud Armor ou Azure WAF, e ler o endereço do cliente atrás de uma borda. |
| [Bloqueando no servidor com fail2ban](fail2ban.md)    | Descartar endereços banidos em um único servidor acessado diretamente.                                                                   |
| [Executando em vários servidores](several-servers.md) | Onde fica cada estado e o que todo processo e servidor precisa compartilhar.                                                             |
| [Limitações conhecidas](known-limitations.md)         | Compensações que você deve conhecer.                                                                                                     |

## Além dos estágios integrados {#beyond-the-built-in-stages}

| Documento                             | O que cobre                                                    |
| ------------------------------------- | -------------------------------------------------------------- |
| [Estendendo o Shieldon](extending.md) | Estágios, drivers de CAPTCHA, configurações e stores próprios. |

## Para contribuidores {#for-contributors}

O [PORTING.md](../../../PORTING.md) mapeia cada arquivo PHP para o seu
equivalente em TypeScript e lista cada diferença intencional em relação ao
pacote PHP; o [CHANGELOG.md](../../../CHANGELOG.md) lista as alterações de
cada lançamento.
