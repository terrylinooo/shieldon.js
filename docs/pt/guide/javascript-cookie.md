# O cookie JavaScript

[Toda a documentação](README.md)

`CookieFilter` desafia clientes que não executam JavaScript. Esta página
aborda como ativá-lo, o script que define o cookie, quais requisições o
carregam (AJAX, aplicações de página única, outros hosts, clientes de API)
e o que o filtro não impede.

## Como ativar {#turning-it-on}

1. Coloque o filtro no pipeline, junto com os outros filtros:

   ```ts
   import { CookieFilter } from 'shieldon';

   const cookieFilter = new CookieFilter(counters, clock); // { name: 'ssjd', value: '1', limit: 5, window: 3600 }

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // ... the other rules and filters
     cookieFilter,
   ]);
   ```

2. Imprima o script dele no `<head>` de toda página que você renderiza,
   antes dos seus próprios scripts:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   Ele é um único script inline, que define o cookie por 30 dias:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

O navegador passa então a enviar o cookie em toda requisição para o mesmo
host, incluindo chamadas `fetch` e XHR feitas pela página, de modo que
elas passam. Uma requisição sem ele é contada por cliente: `limit` delas
(5) dentro de `window` segundos (uma hora) passam, já que uma primeira
visita ainda não tem o cookie; a seguinte é desafiada, e o cliente é
banido como qualquer outro visitante desafiado.

## AJAX e APIs {#ajax-and-apis}

O que importa é se o cliente executou o script, e não se a requisição é
AJAX:

| Requisição                                                                          | Tem o cookie?                                                       |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `fetch` / XHR a partir de uma página que imprimiu o script                          | Sim, no mesmo host.                                                 |
| Uma aplicação de página única cujo HTML o seu servidor não renderiza, no mesmo host | Somente se a aplicação definir o cookie por conta própria (abaixo). |
| Um front-end em outro host (`app.example.com` chamando `api.example.com`)           | Não: o cookie é definido apenas para o host da página.              |
| curl, aplicativos móveis, webhooks, outros servidores, clientes de API              | Não.                                                                |

Clientes sem o cookie são desafiados após `limit` requisições; um que
pede JSON recebe um 403 `{"message", "action": "challenge"}`, que um
cliente de API não consegue resolver. Portanto, mantenha as rotas desses
clientes fora do firewall que executa este filtro: monte o middleware
apenas nas suas páginas, ou dê à sua API um segundo `Firewall` cujo
pipeline deixe o filtro de fora. A opção `skip` do middleware
(`(req) => boolean`) deixa requisições fora de todos os estágios.

## Um front-end que o seu servidor não renderiza {#a-front-end-your-server-does-not-render}

Um front-end que o seu servidor não renderiza (uma aplicação de página
única estática) define o mesmo cookie antes da sua primeira requisição,
com o `name` e o `value` do filtro:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## O que ele não impede {#what-it-does-not-stop}

O cookie não carrega nenhum segredo e não pode ser `HttpOnly`, já que é o
JavaScript que o grava. Um bot que o define manualmente passa: o filtro
apenas elimina clientes que não executam script algum, e o filtro de
frequência continua contando todos.

## Veja também {#see-also}

- [Como funciona](how-it-works.md#filters): os outros filtros.
- [Drivers de CAPTCHA](captcha.md): o que um cliente desafiado vê.
