# Honeypot

[Toda la documentación](README.md)

Los escáneres extraen endpoints de API de los scripts de un sitio y los
prueban. El honeypot les da algunos para encontrar: URLs señuelo que
parecen endpoints de pagos, pedidos y cuentas, ocultas en tu JavaScript
compilado, que ninguna persona solicita jamás. Esta página cubre qué
ocurre cuando se solicita una, las peticiones que se deniegan sin bloqueo,
cómo configurar las trampas y cómo mantenerlas funcionando.

![El honeypot: TrapGenerator escribe rutas señuelo en shieldon-honeypot.json; tu proceso de compilación coloca código señuelo que las nombra en el JavaScript compilado; un escáner que solicita un señuelo es denegado y bloqueado, mientras que una petición entre sitios de un navegador es denegada pero no bloqueada por defecto.](../../images/honeypot.svg)

## Qué hace una trampa {#what-a-trap-does}

Una petición a una trampa, con cualquier método, es denegada y la
dirección queda bloqueada durante `banSeconds` (86.400, un día; `null` de
forma permanente, lo que también la envía a los
[firewalls perimetrales](edge-firewalls.md); un bloqueo que caduca
permanece en la aplicación). El motivo del veredicto es `honeypot`, y se
envía una [alerta](alerts.md) del bloqueo como `honeypot_ban`.

La etapa solo solicita el bloqueo: pasa al `Firewall` un `RequestedBans`
para que lo guarde. Sin él, cada petición a una trampa se deniega y nada
más.

## Peticiones que no bloquean {#hits-that-do-not-ban}

Algunas peticiones se deniegan sin bloqueo, para que nadie pueda volver el
honeypot en contra de tus propios visitantes:

- Una petición de navegador que no sea un fetch del propio script del
  sitio: solo se bloquean las que tienen `Sec-Fetch-Site`
  `same-origin` (o `none`), `Sec-Fetch-Dest` `empty`, `Sec-Fetch-Mode`
  `cors` (o `same-origin`) y sin `Sec-Purpose`. Un `<img>` en otro sitio
  apuntando a una trampa, un enlace hacia una, y un `<a ping>` o
  `<link rel=prefetch>` en HTML que publiquen tus usuarios no bloquean a
  nadie. Una petición sin ninguna de estas cabeceras (escáneres, scripts,
  clientes de línea de comandos) sí se bloquea, salvo que envíe
  `Sec-Purpose` (una precarga o un prerenderizado).

  Las cabeceras las declara el propio cliente: un escáner que envíe
  `Sec-Fetch-Site: cross-site` en cada petición evita el bloqueo. Cada una
  de sus peticiones a una trampa sigue siendo denegada, pero su dirección
  no se bloquea para el resto del sitio. Para bloquearlo de todas formas,
  pasa `banCrossSite: true`: una petición que indique
  `Sec-Fetch-Site: cross-site` o `same-site` provoca entonces el bloqueo,
  digan lo que digan sus otras cabeceras. El precio es el ataque que
  evita el comportamiento predeterminado: cualquier página que abran tus
  visitantes puede entonces poner una trampa en un `<img>` y conseguir que
  queden bloqueados. Una trampa está oculta en tus scripts, por lo que una
  página tendría que leer tu paquete para encontrar una; consulta
  [Bloquear peticiones hechas para otros sitios](cross-site-bans.md).

- Una dirección interna (loopback, privada, CGNAT). Detrás de un proxy en
  el que `VisitorFactory` no confía, cada cliente se ve como el proxy;
  bloquearlo bloquearía a todo el mundo. Configura primero tus proxies de
  confianza (consulta
  [Instalación](installation.md#behind-a-cdn-or-a-load-balancer)).

## Configuración {#setting-it-up}

1. Crea el archivo de trampas una sola vez y mantenlo junto a la
   aplicación (súbelo al repositorio, o escríbelo en el servidor y
   consérvalo entre despliegues):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Esto escribe rutas como `/api/v2/orders/8507519/refund` o
   `/api/internal/invoices/9447806/pdf`, en el mismo formato que el
   `shieldon-honeypot.json` del paquete de PHP. Pasa
   `allowed: (path) => boolean` a `generate()` para descartar las rutas que
   ya atiende alguna ruta de tu aplicación.

2. Coloca `HoneypotRule` en el pipeline, debajo de la regla de IP y de las
   reglas almacenadas, y pasa al `Firewall` un `RequestedBans`:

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

3. Coloca las trampas en tus scripts compilados, donde los escáneres
   buscan endpoints. `(await traps.load())?.traps` las enumera (`null`
   cuando el archivo falta o no se puede usar); cada `Trap` tiene un
   `path` y un `name` que parece el de un endpoint (`ordersRefund`).
   Escríbelas en un módulo que tu front-end importe por sus efectos
   secundarios, para que el bundler lo conserve:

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

   El código nunca se invoca: no ejecuta nada ni hace peticiones.

4. Despliega y haz pasar cada petición por el firewall, con cualquier
   método: una trampa no coincide con ninguna ruta tuya, así que el
   middleware debe ejecutarse antes del 404 de tu router.

## Gestionar las trampas {#managing-the-traps}

`await traps.problem()` indica por qué no se puede usar un archivo de
trampas, o `null`; `await traps.exists()`, si existe. Para rotar las
trampas, escribe un archivo nuevo, recompila el front-end y despliega ambos
juntos. La etapa lee un archivo de trampas nuevo o editado en la siguiente
petición (un `stat()` por petición, y un análisis cuando el archivo ha
cambiado). Sin un archivo de trampas, la etapa deja pasar a todo el mundo.

El archivo es JSON plano, por lo que también puedes editar las rutas a
mano; una ruta debe tener de dos a doce segmentos de letras, dígitos, `.`,
`_`, `~` y `-`. Las peticiones se comparan en minúsculas, así que
`/API/V2/...` es la trampa `/api/v2/...`.

## Dónde se ubica en el orden {#where-it-sits-in-the-order}

Mantén `HoneypotRule` debajo de la regla de IP, las reglas almacenadas y
los rastreadores de confianza (la
[comprobación del orden](rule-components.md#the-order-check) advierte en
caso contrario): una dirección permitida y un rastreador de confianza, que
renderiza scripts y podría seguir una URL que encuentre, se la saltan.

Un cliente que afirma tener el agente de usuario de un rastreador que la
etapa de rastreadores de confianza no pudo verificar (se agotó su
presupuesto de consultas o falló el DNS) se bloquea durante 10 minutos
como máximo cuando pasas `crawlers`; sin ellos, o sin una etapa de
rastreadores de confianza encima que deniegue a los impostores, nada
comprueba esa afirmación y se le bloquea como a cualquier otro. Un
visitante que ya está bajo un bloqueo temporal recibe la página de desafío
en una trampa, como en cualquier página: el bloqueo viene después del
bloqueo temporal. Permite el paso de tus propios monitores y escáneres de
seguridad antes de dirigirlos al sitio.

## Consulta también {#see-also}

- [Sondas de escáneres](scanner-probes.md): la otra etapa que bloquea por
  una URL que ningún visitante solicita.
- [Bloquear peticiones hechas para otros sitios](cross-site-bans.md).
