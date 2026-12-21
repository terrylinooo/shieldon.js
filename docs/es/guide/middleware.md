# El middleware

[Toda la documentación](README.md)

Shieldon no necesita nada más que Node.js. Construyes tú mismo las
etapas, los almacenes y el `Firewall` ([Instalación](installation.md)) y
los colocas delante de tu servidor con el middleware. Esta página trata
las tres formas del middleware, todas sus opciones, qué hace con una
petición bloqueada y con el formulario de desafío, qué ocurre cuando falla
un almacén y cómo responder tú mismo al veredicto. Para Express, Fastify,
Koa y los demás, consulta [Frameworks](frameworks.md).

## Tres formas {#three-forms}

- `shieldonHandler(options, listener)` envuelve un listener de peticiones
  de `node:http`.
- `shieldonMiddleware(options)` es lo mismo como middleware de connect /
  Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` es lo que llaman ambos, para
  cualquier framework que te dé los `req` y `res` de Node. Se resuelve a
  `true` cuando ha respondido a la petición, y a `false` cuando la
  petición continúa hacia tu aplicación.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## Opciones {#options}

| Opción           | Valor predeterminado            | Qué hace                                                                                                                                                                                                                            |
| ---------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (obligatoria)                   | El `Firewall` que inspecciona cada petición.                                                                                                                                                                                        |
| `visitors`       | `new VisitorFactory()`          | Construye el `Visitor`: los proxies de confianza, o `VisitorFactory.forEdge()`.                                                                                                                                                     |
| `captcha`        | ninguno                         | El CAPTCHA que resuelve un visitante desafiado. Indícalo junto con `resolve`, o ninguno de los dos (uno solo lanza un error): sin ellos, un visitante desafiado recibe la página de rechazo hasta que termina el bloqueo.           |
| `resolve`        | ninguno                         | Un `ResolveChallenge`: comprueba la respuesta, levanta el bloqueo temporal y reinicia los contadores.                                                                                                                               |
| `challengePath`  | `'/shieldon/challenge'`         | A dónde se envía el formulario de desafío. El middleware responde él mismo a un POST en esa ruta.                                                                                                                                   |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Cuántos envíos de desafío puede hacer un cliente (una dirección IPv4, o un bloque IPv6 /64; `ipv6Prefix` fija los bits) por ventana, como el `throttle:10,1` del paquete PHP; por encima, 429 con Retry-After. `null` lo desactiva. |
| `counters`       | un almacén dentro del proceso   | El `CounterStore` en el que se cuenta el límite de desafíos. Pasa tu almacén compartido (`SqlCounterStore`, ...) cuando la aplicación se ejecuta en varios procesos.                                                                |
| `clock`          | `new SystemClock()`             | El reloj del límite de desafíos.                                                                                                                                                                                                    |
| `sessionId`      | ninguno                         | `(req) => string \| null`: la sesión del visitante, para los filtros de sesión.                                                                                                                                                     |
| `locale`         | `'en'`                          | El idioma de las páginas y del CAPTCHA (un valor o `(req, res) => value`), que también establece `dir="rtl"` para árabe, hebreo, persa, ...                                                                                         |
| `nonce`          | ninguno                         | El nonce de Content-Security-Policy de la página (un valor o una función), que se coloca en el `<style>` de la página y en los scripts del CAPTCHA.                                                                                 |
| `texts`          | inglés                          | Textos de las páginas traducidos, con las claves de `PAGE_TEXTS` (un valor o una función).                                                                                                                                          |
| `captchaTexts`   | inglés                          | Textos del CAPTCHA traducidos (`image.label`, `pow.working`, ...; consulta `FormOptions`).                                                                                                                                          |
| `contactUrl`     | ninguno                         | Un enlace para el visitante que crea que el bloqueo es un error: una URL http(s) o mailto, o una ruta; cualquier otra cosa lanza un error.                                                                                          |
| `showReason`     | `false`                         | Muestra el código de motivo (`minutely_limit`, ...) en las páginas y en el JSON.                                                                                                                                                    |
| `maxBodyBytes`   | `65536`                         | El tamaño máximo del formulario de desafío que se lee; uno mayor recibe 413.                                                                                                                                                        |
| `skip`           | ninguno                         | `(req) => boolean`: peticiones que el firewall deja en paz, como un health check.                                                                                                                                                   |
| `onError`        | un 500 sin más                  | Solo `shieldonHandler`: qué hacer cuando falla el firewall o un almacén. `shieldonMiddleware` llama a `next(error)` en su lugar.                                                                                                    |

## Qué hace el middleware {#what-the-middleware-does}

- **El firewall falla de forma segura (fail-closed).** Cuando falla un almacén, la
  petición no se deja pasar sin comprobar: `shieldonHandler` responde 500
  (y escribe el nombre y el mensaje del error, nunca un secreto, en la
  salida de error estándar), el middleware de connect pasa el error a
  `next(error)`, y `Shield.handle()` se rechaza antes de haber enviado
  nada.
- **El formulario de desafío** se envía a `challengePath`, con un campo
  oculto `return` que contiene la página solicitada. Cualquier cosa que
  pueda salir del sitio (`//host`, un esquema, una barra invertida) se
  sustituye por `/`, de modo que el formulario no es una redirección
  abierta. Un CAPTCHA resuelto responde 303 hacia esa página (o
  `{"passed": true, "redirect": ...}` a los clientes JSON), uno incorrecto
  vuelve a mostrar la página con 422 y un CAPTCHA nuevo, y un visitante
  bloqueado de forma permanente recibe la página de rechazo sin que se
  compruebe el CAPTCHA. El formulario se lee de la petición
  (`application/x-www-form-urlencoded`), o de `req.body` si antes se ha
  ejecutado un body parser.
- **El formulario de desafío tiene límite de tasa.** Cada POST a
  `challengePath` se descuenta del `challengeLimit` del cliente (10 por
  minuto por defecto, como el `throttle:10,1` del paquete PHP), sea cual
  sea el controlador CAPTCHA. Sin él, un script que resuelve CAPTCHA
  podría resolverlo, volver a entrar con sus contadores reiniciados y
  repetir, y los controladores de reCAPTCHA y Turnstile llamarían a Google o a Cloudflare
  una vez por envío. Por encima del límite, el cliente recibe 429 con
  Retry-After y su envío no se comprueba. Mantén el límite activado; con
  varios procesos, pasa los `counters` compartidos para que cuenten
  juntos.
- **Las páginas nunca se cachean** (`Cache-Control: no-store, private`) y
  solo muestran `Verdict.visibleContext()`: cuánto dura el bloqueo y una
  posición en la cola.
- **Una vez por petición.** Una petición pasa por el firewall una sola
  vez, aunque dos capas usen el middleware.
- **Estilos del CAPTCHA.** Si un controlador tiene estilos (el puzle
  deslizante), se colocan automáticamente en el `<style>` de la página.
- **Ejecútalo en primer lugar**, antes de tus rutas y archivos estáticos,
  y en cada petición: las sondas de escáneres y el honeypot solo ven lo
  que llega hasta ellos.

## Leer el veredicto {#reading-the-verdict}

`verdictOf(req)` devuelve el veredicto de una petición que el firewall ha
dejado pasar, por ejemplo para registrarlo o para ahorrar trabajo con los
rastreadores de confianza; es `undefined` para una petición que el
firewall no ha inspeccionado:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Responder tú mismo al veredicto {#answering-the-verdict-yourself}

Para usar páginas propias, prescinde del middleware: construye el
`Visitor` con una `VisitorFactory`, consulta al `Firewall` y responde al
veredicto:

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

Un visitante desafiado necesita un formulario: `captcha.form(visitor, options)`
devuelve sus campos, y `resolve.run(visitor, captcha, input)` comprueba la
respuesta enviada, levanta el bloqueo temporal y reinicia los contadores.
Aplica tú mismo un límite de tasa a esa ruta; el middleware hace todo
esto por ti.

## Consulta también {#see-also}

- [Frameworks](frameworks.md).
- [Cómo funciona](how-it-works.md): las etapas y los veredictos.
- [Configuración](configuration.md#pages-and-translations): las
  traducciones de las páginas.
