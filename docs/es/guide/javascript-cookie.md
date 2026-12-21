# La cookie de JavaScript

[Toda la documentación](README.md)

`CookieFilter` desafía a los clientes que no ejecutan JavaScript. Esta
página cubre cómo activarlo, el script que establece la cookie, qué
peticiones la llevan (AJAX, aplicaciones de una sola página, otros hosts,
clientes de API) y qué no detiene el filtro.

## Cómo activarlo {#turning-it-on}

1. Coloca el filtro en el pipeline, junto con los demás filtros:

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

2. Imprime su script en el `<head>` de cada página que renderices, antes
   de tus propios scripts:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   Es un único script en línea, que establece la cookie durante 30 días:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

A partir de entonces, el navegador envía la cookie en cada petición al
mismo host, incluidas las llamadas `fetch` y XHR desde la página, así que
estas pasan. Una petición sin ella se cuenta por cliente: `limit` de ellas
(5) en `window` segundos (una hora) pasan, ya que una primera visita aún
no tiene la cookie; la siguiente recibe un desafío, y el cliente queda
bloqueado como cualquier otro visitante desafiado.

## AJAX y API {#ajax-and-apis}

Lo que importa es si el cliente ejecutó el script, no si la petición es
AJAX:

| Petición                                                                               | ¿Lleva la cookie?                                             |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `fetch` / XHR desde una página que imprimió el script                                  | Sí, en el mismo host.                                         |
| Una aplicación de una sola página cuyo HTML no renderiza tu servidor, en el mismo host | Solo si la propia aplicación establece la cookie (más abajo). |
| Un front-end en otro host (`app.example.com` llamando a `api.example.com`)             | No: la cookie se establece solo para el host de la página.    |
| curl, aplicaciones móviles, webhooks, otros servidores, clientes de API                | No.                                                           |

Los clientes sin la cookie reciben un desafío después de `limit`
peticiones; uno que pide JSON recibe un 403
`{"message", "action": "challenge"}`, que un cliente de API no puede
resolver. Así que mantén las rutas de esos clientes fuera del firewall que
ejecuta este filtro: monta el middleware solo en tus páginas, o da a tu
API un segundo `Firewall` cuyo pipeline no incluya el filtro. La opción
`skip` del middleware (`(req) => boolean`) excluye peticiones de todas las
etapas.

## Un front-end que tu servidor no renderiza {#a-front-end-your-server-does-not-render}

Un front-end que tu servidor no renderiza (una aplicación estática de una
sola página) establece la misma cookie antes de su primera petición, con
el `name` y el `value` del filtro:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## Qué no detiene {#what-it-does-not-stop}

La cookie no contiene ningún secreto y no puede ser `HttpOnly`, ya que la
escribe JavaScript. Un bot que la establece a mano pasa: el filtro solo
descarta a los clientes que no ejecutan ningún script, y el filtro de
frecuencia sigue contando a todos.

## Consulta también {#see-also}

- [Cómo funciona](how-it-works.md#filters): los demás filtros.
- [Controladores CAPTCHA](captcha.md): lo que ve un cliente desafiado.
