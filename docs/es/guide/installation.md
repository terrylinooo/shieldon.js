# Instalación

[Toda la documentación](README.md)

Esta guía instala Shieldon en una aplicación Node.js: el paquete, sus
tablas, el firewall y el middleware, la dirección del cliente detrás de un
proxy y la limpieza programada. Termina con una comprobación que conviene
ejecutar y con lo que hay que hacer tras actualizar Shieldon. Para Express,
Fastify, Koa y los demás frameworks, consulta [Frameworks](frameworks.md).

## Requisitos {#requirements}

- Node.js 22.13 o posterior. El paquete es solo ESM, está escrito en
  TypeScript estricto e incluye sus declaraciones de tipos.
- Sin dependencias en tiempo de ejecución: Shieldon usa únicamente los
  módulos integrados `node:` y el `fetch` global.
- Un almacén para las reglas almacenadas, los registros y los ajustes:
  SQLite mediante `node:sqlite` (integrado), o MySQL, MariaDB o PostgreSQL
  mediante unas pocas líneas sobre el driver que ya utilizas. Consulta
  [Almacenamiento](storage.md).
- Un almacén de contadores que compartan todos los procesos, para los
  contadores de los filtros: el almacén SQL, o una caché a la que lleguen
  todos los procesos (`FileCache` en un único host, un adaptador sobre
  Redis o Memcached entre varios hosts). Un almacén dentro del proceso
  cuenta cada proceso por separado, de modo que un cliente que reparte sus
  peticiones entre ellos se cuela por debajo de los límites.
- Nada para los CAPTCHA de imagen, de prueba de trabajo y de deslizador
  (se dibujan sin ninguna biblioteca de imágenes); Google reCAPTCHA y
  Cloudflare Turnstile necesitan sus claves. Consulta
  [Controladores CAPTCHA](captcha.md).

## Instalar el paquete {#install-the-package}

```sh
npm install shieldon
```

## Crear las tablas {#create-the-tables}

Los almacenes SQL usan las tablas de los almacenes PDO del paquete PHP, de
modo que una aplicación PHP y una aplicación Node pueden compartir una
misma base de datos. `SqlSchema` crea lo que falta y deja el resto
intacto, así que ejecútalo en cada despliegue:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

El prefijo de las tablas es el segundo argumento de `Database`
(`shieldon_` por defecto).

> **Crea las tablas antes de que el firewall reciba peticiones.** Las
> reglas almacenadas se leen en cada petición. Mientras las tablas no
> existan, y siempre que la base de datos no esté disponible, las
> peticiones que pasan por el middleware fallan con un error en lugar de
> pasar sin comprobar: el firewall falla de forma segura (fail-closed).

## Proteger tu servidor {#protect-your-server}

Construye las etapas, los almacenes y el `Firewall` una sola vez al
arrancar, y coloca el middleware delante de tu aplicación. Un servidor
`node:http` con los almacenes en SQLite:

<!-- test/plain-node-setup.test.ts runs this wiring. -->

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Una petición que el firewall deja pasar llega a tu listener. Una
bloqueada recibe una página 403 (con el CAPTCHA cuando se le desafía) o
una página de cola 503, o JSON cuando el cliente pide JSON. El formulario
del CAPTCHA se envía a `/shieldon/challenge`, y el visitante que lo
resuelve vuelve a la página que había solicitado.

- Con Express o connect, usa en su lugar `shieldonMiddleware()` con las
  mismas opciones, antes de tus rutas; consulta [Frameworks](frameworks.md).
- [El middleware](middleware.md) enumera todas las opciones, como el id
  de sesión para los filtros de sesión, el idioma de las páginas y un
  nonce de Content-Security-Policy.
- Añade las etapas que necesites: el [honeypot](honeypot.md), las
  [sondas de escáneres](scanner-probes.md), los rastreadores de confianza
  y el resto de reglas y filtros de [Cómo funciona](how-it-works.md).
  Pásalas a `InspectionPipeline` en el orden en que deben ejecutarse.
- Ejecuta el firewall en primer lugar, antes de tus rutas y archivos
  estáticos, y en cada petición: las sondas de escáneres y el honeypot
  solo ven lo que llega hasta ellos.

## Detrás de un CDN o un balanceador de carga {#behind-a-cdn-or-a-load-balancer}

Detrás de un CDN o un balanceador de carga, la conexión proviene del
proxy, no del visitante. Hasta que se lo indiques a Shieldon, todos los
visitantes tienen la dirección del proxy: comparten un mismo conjunto de
contadores, unos pocos minutos de mucho tráfico desafían a todo el mundo,
y un bloqueo recae sobre el proxy y, con él, sobre todos los visitantes.
Configura esto antes de poner el middleware delante de tráfico real:

- **Detrás de un servicio perimetral** (Cloudflare, Amazon CloudFront, el
  balanceador de carga de Google, Azure Front Door), construye los
  visitantes para él:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Shieldon lee entonces la dirección del cliente desde la cabecera del
  servicio perimetral, y solo cuando la conexión procede de los rangos
  publicados por dicho servicio. Consulta
  [La IP real del cliente detrás de un servicio perimetral](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Detrás de un balanceador de carga o un proxy inverso propio**, indica
  sus direcciones: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  Shieldon recorre `X-Forwarded-For` desde la derecha saltándose esas
  direcciones. Si además hay un servicio perimetral delante, consulta
  [Ejecución en varios servidores](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Pasa la factoría al middleware como `visitors`. Shieldon lee la IP del
cliente por sí mismo: no se leen `trust proxy` de Express ni ajustes
similares de los frameworks.

## Programar la limpieza {#schedule-the-clean-up}

Ejecuta esto desde cron o un planificador, en un solo servidor y nunca
durante las peticiones:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Comprobar la configuración {#check-the-setup}

Envía una petición inventada a través del firewall desde un script, con
la misma configuración que el servidor, para ver que los almacenes
responden y qué decide el pipeline:

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

Ejecutarlo cuenta una petición para esa dirección, igual que lo haría una
real.

## Tras actualizar Shieldon {#after-updating-shieldon}

Después de `npm update shieldon`:

1. Ejecuta `new SqlSchema(db).create()` (en cada despliegue, como se
   indica arriba) para crear las tablas y columnas nuevas.
2. Lee [CHANGELOG.md](../../../CHANGELOG.md) para saber qué ha cambiado.

## Consulta también {#see-also}

- [Cómo funciona](how-it-works.md): qué hace el firewall con cada
  petición.
- [El middleware](middleware.md): todas las opciones del middleware.
- [Configuración](configuration.md): las opciones de cada etapa.
