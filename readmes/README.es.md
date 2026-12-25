<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <strong>Español</strong> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

Un firewall de aplicaciones web para JavaScript / TypeScript (Node.js): el
port de [Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core.

Shieldon inspecciona cada petición antes de que llegue a tu aplicación.
Deniega las direcciones y rastreadores que no deseas, verifica los motores
de búsqueda mediante DNS, cuenta qué tan rápido y de qué forma anómala
navega cada cliente, y muestra un CAPTCHA a aquellos que parecen scripts.
Un visitante que lo resuelve continúa navegando; un script que insiste
puede quedar bloqueado de forma permanente, y los bloqueos permanentes
pueden enviarse a tu firewall perimetral.

Se ejecuta en Node.js puro: un listener de peticiones para `node:http` y
un middleware de connect / Express, con recetas para Fastify, Koa, Hono,
NestJS y Next.js. No tiene dependencias en tiempo de ejecución (solo los
módulos integrados `node:`), está escrito en TypeScript estricto e incluye
sus declaraciones, y conserva la detección, los valores predeterminados,
los formatos de datos y el esquema de base de datos del paquete PHP, de
modo que una aplicación PHP y una de Node.js pueden compartir una misma
base de datos.

## Cómo defiende

![Capas de Shieldon: las peticiones pasan por la lista de bloqueo perimetral (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), que descarta a los clientes bloqueados, luego por una capa opcional de servidor con fail2ban y después por el middleware de firewall y el pipeline de inspección de tu aplicación JavaScript / TypeScript (Node.js), que devuelve permitir, denegar 403, desafío CAPTCHA o cola 503; los bloqueos que caducan permanecen en la aplicación, mientras que los bloqueos permanentes (por escalado, desactivado por defecto) y los bloqueos manuales se envían al borde y se escriben en un registro para fail2ban.](../docs/images/layers.svg)

Cada petición atraviesa un pipeline de etapas dentro de tu aplicación.
Las reglas deciden según el aspecto de la petición y los filtros según el
comportamiento del cliente. Un cliente sospechoso recibe un CAPTCHA y un
bloqueo temporal; uno que insiste puede quedar bloqueado de forma
permanente, y los bloqueos permanentes pueden enviarse a tu firewall
perimetral, de modo que el cliente es descartado antes de alcanzar el
servidor. En un único servidor sin capa perimetral delante,
[fail2ban](https://terrylinooo.github.io/shieldon.js/es/guide/fail2ban.html)
puede descartarlos directamente en el firewall del propio servidor.
Consulta
[Cómo funciona](https://terrylinooo.github.io/shieldon.js/es/guide/how-it-works.html).

## Características

- **[Reglas](https://terrylinooo.github.io/shieldon.js/es/guide/how-it-works.html#rules)**:
  listas de IP permitidas y denegadas, bloqueos almacenados, agentes de
  usuario, cabeceras y DNS inverso.
- **[Rastreadores de confianza](https://terrylinooo.github.io/shieldon.js/es/guide/how-it-works.html#rules)**:
  Google, Bing y otros verificados por DNS; los impostores son denegados.
- **[Filtros de comportamiento](https://terrylinooo.github.io/shieldon.js/es/guide/how-it-works.html#filters)**:
  tasas de peticiones, una cookie de JavaScript, el referer, sesiones por
  cliente y visitantes en línea.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/es/guide/captcha.html)**:
  una imagen, prueba de trabajo o un rompecabezas deslizante sin terceros,
  o bien reCAPTCHA y Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/es/guide/honeypot.html)**:
  URL señuelo ocultas en tu JavaScript bloquean a los escáneres que las
  solicitan.
- **[Sondas de escáneres](https://terrylinooo.github.io/shieldon.js/es/guide/scanner-probes.html)**:
  se deniegan `/.env`, `/wp-login.php` y las demás rutas que prueban los
  escáneres, y si un escáner sigue intentándolo, queda bloqueado.
- **[Componentes de reglas](https://terrylinooo.github.io/shieldon.js/es/guide/rule-components.html)**:
  una comprobación del orden de tu pipeline y etapas construidas a partir de
  datos, sin código.
- **[Firewalls perimetrales](https://terrylinooo.github.io/shieldon.js/es/guide/edge-firewalls.html)**:
  bloqueos permanentes enviados a Cloudflare, AWS WAF, Google Cloud Armor o
  Azure WAF.
- **[Alertas](https://terrylinooo.github.io/shieldon.js/es/guide/alerts.html)**:
  Slack, Discord y Telegram, con protección contra inundaciones.
- **[Ajustes en tiempo de ejecución y acciones](https://terrylinooo.github.io/shieldon.js/es/guide/configuration.html#run-time-settings)**:
  bloquea, permite y desbloquea direcciones, y cambia los límites sin
  necesidad de desplegar.
- **[Almacenamiento](https://terrylinooo.github.io/shieldon.js/es/guide/storage.html)**:
  SQLite integrado, MySQL y PostgreSQL con unas pocas líneas sobre tu
  driver, o cualquier caché para los contadores.
- **[Varios servidores](https://terrylinooo.github.io/shieldon.js/es/guide/several-servers.html)**:
  almacenes compartidos, una sola sincronización programada, sin estado por
  proceso.

## Requisitos

- Node.js 22.13 o superior (solo ESM).
- Sin dependencias en tiempo de ejecución.
- Un almacén para las reglas: SQLite mediante `node:sqlite`, o MySQL,
  MariaDB o PostgreSQL mediante tu driver; y un almacén de contadores que
  compartan todos los procesos.

[Instalación](https://terrylinooo.github.io/shieldon.js/es/guide/installation.html#requirements)
contiene todos los detalles.

## Inicio rápido

Instala el paquete:

```sh
npm install shieldon
```

Coloca el firewall delante de un servidor `node:http`. Aquí los almacenes
usan SQLite mediante `node:sqlite`; consulta
[Almacenamiento](https://terrylinooo.github.io/shieldon.js/es/guide/storage.html)
para MySQL, PostgreSQL y cachés.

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
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Una petición que el firewall deja pasar llega a tu listener. Una
petición bloqueada recibe una página 403 (con el CAPTCHA cuando se le
plantea un desafío) o una página de cola 503, o JSON cuando el cliente
pide JSON.
Un visitante que resuelve el CAPTCHA vuelve a la página que había
solicitado.

Con Express o connect, usa en su lugar el middleware, antes de tus rutas:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Detrás de un CDN o un balanceador de carga, indícaselo primero al firewall
(`visitors: new VisitorFactory({ trustedProxies: [...] })`, o
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; con `Shieldon.create()`,
la clave `trustedProxies` de «Elegir el almacenamiento»); de lo contrario, todos
los visitantes parecerán tener la dirección del proxy y el propio proxy
acabará bloqueado; consulta
[Instalación](https://terrylinooo.github.io/shieldon.js/es/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Programa la limpieza (`PruneExpired`, `counters.prune()`) en un solo
servidor.

[Instalación](https://terrylinooo.github.io/shieldon.js/es/guide/installation.html)
cubre cada paso en detalle, y
[Frameworks](https://terrylinooo.github.io/shieldon.js/es/guide/frameworks.html)
muestra Express, Fastify, Koa, Hono, NestJS y Next.js.

## Elegir el almacenamiento

Dónde se guarda todo es una decisión de la configuración, como en el
`config/shieldon.php` del paquete PHP: una única `database` para todas las
tablas (las reglas, los registros, los ajustes, el estado perimetral y las
cuentas, la política de autenticación de dos factores y las sesiones del
panel), `counters` para los recuentos de los filtros y los límites de
frecuencia, y `panel.sessions` para los inicios de sesión del panel.
`Shieldon.create()` construye cada almacén a partir de ella y te los
devuelve junto con las piezas del Firewall y del middleware que los
necesitan; nada es global, la aplicación monta lo que recibe. Construir
cada almacén con su constructor, como hacen los ejemplos anteriores, sigue
siendo el camino para todo lo que la configuración no cubre.

Un archivo SQLite, que el paquete abre con `node:sqlite`:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

El firewall ejecuta `shieldon.pipeline`, un `ArrangedPipeline`: las
`stages` configuradas, las etapas propias de Shieldon que estas omiten
(desactivadas) y los componentes creados en el panel, en el orden y con
los interruptores que guarda la página Componentes de reglas del panel.
Cada petición lee los ajustes guardados (y, mientras haya un componente
activado, la tabla de componentes), y las etapas solo se vuelven a
construir cuando ellas o los componentes activados han cambiado, de modo
que un cambio hecho en el panel, por este proceso o por cualquier otro
sobre la misma base de datos, rige desde la siguiente petición, sin
reiniciar. Los componentes también se guardan en la base de datos (la
tabla `components` que crea `migrate()`, `SqlComponentRepository`); con
`driver: 'memory'` todo, componentes incluidos, pertenece solo a este
proceso. Una etapa desactivada nunca se construye. La duración de un
bloqueo temporal también es el ajuste guardado `bans.temporary_seconds`
(la página Ajustes; `firewall({ banSeconds })` lo sustituye).
Sin `stages`, la configuración ejecuta la lista predeterminada del paquete
PHP (`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`,
`honeypot`, `probes`, `user_agent`, `header`, `frequency`).

Una etapa propia de la aplicación va en `stages` bajo su identificador: una
instancia, o una fábrica a la que solo se llama mientras la etapa está
activada. Una clase de etapa con un método estático `describe()` le indica
al panel su nombre, sus veredictos y su coste sin necesidad de
construirla:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

Los mismos objetos se pueden seguir construyendo a mano: un
`InspectionPipeline` con etapas que tú creas, dentro de un `Firewall`
propio. En ese caso el panel solo describe ese pipeline
(`panelOptions({ pipeline })`): el orden y los interruptores de la página
Componentes de reglas no le llegan, y la página Sistema lo advierte.
`panelOptions({ pipeline })` le pasa al panel los `components`, `traps` y
`routes` configurados para que los liste y los ejecute en modo de prueba.

La fábrica de una aplicación recibe los ajustes y la disposición para los
que se construye; la ejecución de prueba del panel reutiliza las etapas
que construyó el firewall en lugar de volver a llamarla. Una fábrica o una
instancia bajo el identificador de una de las etapas propias de Shieldon
(`ip`, `header`...) sustituye la forma en que se construye esa etapa, y el
panel la sigue mostrando como la etapa de Shieldon con ese identificador.

MySQL, MariaDB y PostgreSQL funcionan sobre la conexión de la propia
aplicación: el adaptador `SqlConnection` de
[Almacenamiento](https://terrylinooo.github.io/shieldon.js/es/guide/storage.html#sql-stores)
sobre `mysql2` o `pg` (`driver: 'pgsql'` para PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Los contadores y las sesiones del panel pueden ir a una caché que
compartan todos los procesos, como Redis, mientras las reglas se quedan en
la base de datos (una caché puede desalojarlas). Sirve cualquier `Cache`:
unas pocas líneas sobre el cliente que usa la aplicación.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

Detrás de una red perimetral o de un balanceador de carga,
`trustedProxies` lo indica una sola vez para el firewall y el panel (el
`shieldon.trusted_proxies` del paquete PHP): `shieldon.visitors`, la
`VisitorFactory` que devuelven tanto `middleware()` como `panelOptions()`,
confía en los rangos publicados del preset (`VisitorFactory.forEdge()`, o
los actualizados de `rangesDirectory` cuando los contiene) y en `proxies`,
y lee la dirección del cliente de la cabecera del perímetro. Las páginas
Perímetro y la página Sistema del panel muestran ese preset, así que nunca
contradicen al firewall:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Los firewalls perimetrales que configura la página Firewalls perimetrales
del panel (`edge.*` en los ajustes estáticos o guardados desde el panel)
se actualizan con `shieldon.runEdgeSync()`: ejecútalo desde una tarea
programada. Construye un `SyncEdge` (`shieldon.syncEdge()`) sobre los
drivers que enumera `edge.drivers`, guarda lo que hizo cada ejecución para
las páginas Perímetro, respeta el interruptor «Ejecución de prueba»
(`edge.dry_run`) y mantiene fuera del perímetro a los rastreadores que
verificó la etapa de rastreadores de confianza mientras
`edge.skip_trusted_bots` está activado, como muestra la página Lista de
bloqueo perimetral. Para «Sincronizar poco después de cada bloqueo o
desbloqueo» (`edge.sync_on_change`), pasa los listeners de
`shieldon.edgeSyncOnChange()` al `EventDispatcher` al que envían sus
eventos el firewall y las acciones (`BanIp`, `UnbanIp`, ...): ejecuta una
sincronización unos segundos después de una ráfaga de cambios, en este
proceso, mientras el interruptor está activado.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` lo guarda todo en este proceso; se pierde al
reiniciar y no se comparte entre procesos: solo para pruebas y demos.

Uno o varios servidores:

- `sqlite` es un solo host: un archivo en su disco local, solo para los
  procesos de ese host (no en un recurso compartido de red).
- `mysql` y `pgsql` los comparten todos los servidores que se conectan: las
  reglas, los bloqueos, los registros, las cuentas y, por defecto, los
  contadores y las sesiones. Sus contadores (`SqlCounterStore`) cuentan de
  forma atómica, así que las peticiones simultáneas en varios servidores
  nunca pierden un recuento.
- Los contadores y las sesiones `cache` los comparten todos los procesos
  de esa caché, pero `CacheCounterStore` no es atómico: dos peticiones en
  el mismo instante pueden contarse una sola vez. Sobre una base de datos
  MySQL o PostgreSQL compartida, los contadores `database` ya están
  compartidos y son exactos; una caché sirve para quitarle carga a la base
  de datos.
- Los contadores o sesiones `memory` son de cada proceso incluso cuando la
  base de datos está compartida: cada proceso cuenta por su cuenta, y un
  inicio de sesión solo vale en el proceso que lo creó.

Las claves de la caché empiezan por `shieldon.`: dos aplicaciones sobre un
mismo Redis necesitan una base de datos cada una (`SELECT`) o sus propios
`CacheCounterStore` y `CacheSessionStore` con un `prefix`, construidos a
mano. `migrate()` crea todas las tablas, incluidas `counters` y
`panel_sessions` cuando esos almacenes están en una caché (se quedan
vacías). `firewall()` no construye el `requestedBans` del honeypot: pásalo
en sus opciones sobre `shieldon.stores.rules`.

| Clave                                                                                          | Valores                                                   | Predeterminado                                                               |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                      | el driver de la conexión, o `sqlite` con un `path`; obligatorio en otro caso |
| `database.path`                                                                                | el archivo SQLite                                         | obligatorio para `sqlite` (o una `connection`)                               |
| `database.connection`                                                                          | la `SqlConnection` de la aplicación                       | obligatorio para `mysql` y `pgsql`                                           |
| `database.prefix`                                                                              | el prefijo de las tablas                                  | `shieldon_`                                                                  |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                             | `database` (`memory` con una base de datos en memoria)                       |
| `counters.cache`                                                                               | la `Cache` de la aplicación                               | obligatorio para `cache`                                                     |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | las opciones del panel                                    | como en `PanelOptions`; sin `secretKey` no hay panel                         |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                             | como `counters.driver`                                                       |
| `panel.sessions.cache`                                                                         | la `Cache` de la aplicación                               | obligatorio para `cache`                                                     |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (o `gcp`), `azure`          | ninguno: la dirección de la conexión es la del cliente                       |
| `trustedProxies.proxies`                                                                       | direcciones y rangos CIDR                                 | ninguno                                                                      |
| `trustedProxies.rangesDirectory`                                                               | dónde guarda `EdgeRanges.write()` los rangos actualizados | los rangos que incluye Shieldon                                              |

Los drivers que no necesitan ningún objeto de la aplicación también pueden
venir del entorno: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`,
`SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`,
`SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`,
`SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES` y
`SHIELDON_TRUSTED_PROXY_PRESET`. Una clave que fija la configuración
prevalece sobre su variable, y la variable sobre el valor predeterminado:
el código dice lo que debe y el despliegue completa el resto. La ubicación
de la base de datos cuenta como una sola clave: cuando la configuración
indica un driver, una ruta o una conexión, `SHIELDON_DB_DRIVER` no se lee,
y `SHIELDON_DB_PATH` solo aporta el archivo de un driver `sqlite` que la
configuración indica sin ruta. Una variable vacía, o un `panel.secretKey`
vacío, cuenta como no definida. Una configuración rechazada nombra su
clave, y la variable cuando la culpa es de ella
(`database.connection is required for driver mysql: ...`); nunca muestra
un valor que pueda contener un secreto. `console.log(shieldon)` no muestra
ninguna clave secreta: la configuración comprobada es privada, y
`shieldon.drivers` indica qué drivers se eligieron.

La línea de comandos lee la misma configuración: un archivo JSON con las
mismas claves (`--config shieldon.json`), o solo las variables. Únicamente
lee la base de datos y `panel.sessions` (con las variables `SHIELDON_DB_*`
y `SHIELDON_PANEL_SESSIONS_DRIVER`): la clave secreta del panel y los
contadores son cosa del servidor, así que un `shieldon.json` compartido
funciona en una shell que no los tiene. Las sesiones en una caché que no
se le pasa al comando quedan fuera; aun así, una contraseña nueva las
termina, porque cada sesión guarda una huella de la contraseña con la que
inició sesión.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Un archivo JSON no puede contener una conexión, así que para MySQL y
PostgreSQL la aplicación ejecuta el comando desde un script propio, que le
proporciona la conexión:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Panel de administración (vista previa)

El paquete incluye el panel de administración de Shieldon 3.x: el mismo
frontend en React que el paquete PHP, compilado e incluido en el paquete
(no hay que ejecutar ninguna herramienta de Node para él), servido por
este paquete bajo una ruta de tu sitio, `/shieldon` por defecto. Esta vista
previa sirve la página de inicio de sesión, las páginas del panel y sus
archivos compilados, el inicio de sesión (una contraseña y después un
código de una aplicación de autenticación o un código de recuperación), la
página Cuenta (contraseña, autenticación de dos factores, códigos de
recuperación) y las páginas de solo lectura: Panel principal, Reglas,
Registros, Registro de auditoría, Usuarios, Ajustes y Sistema, las páginas
Firewalls perimetrales (la configuración de cada proveedor, una prueba de
conexión, las direcciones que tiene o que esperan, y los rangos de las
redes perimetrales) y la página Componentes de reglas (el pipeline con lo
que falla en su orden, una ejecución de prueba de una petición y las
sondas de escáneres con un comprobador de rutas). Las comprobaciones de
estado de la página Sistema son las del `shieldon:doctor` del paquete PHP
que aplican aquí: cada almacén responde a una lectura (las cuentas, las
sesiones, la política de dos factores, las reglas, los registros, el
registro de auditoría y el estado de sincronización perimetral), el
almacén de contadores cuenta, las credenciales guardadas se abren con la
clave secreta, el pipeline del firewall se construye y su orden supera la
comprobación de orden, además de avisos cuando todavía no hay ningún Owner
(ejecuta `npx shieldon admin create`), cuando los contadores son la memoria
de un solo proceso o un solo archivo SQLite, cuando `edge.dry_run` está
activado y cuando un firewall perimetral de la lista aún no se ha
sincronizado. Modificar reglas, ajustes, cuentas, componentes y el
perímetro desde el panel llegará en las próximas versiones.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Con Express o connect: `app.use(shieldonPanelMiddleware(panel))`, que deja
pasar toda petición fuera de la ruta del panel. Dale al panel los
`visitors` del firewall (una `VisitorFactory` con tus proxies de
confianza) para que ambos vean la misma dirección de cliente; la página
Perímetro muestra el preset de una fábrica construida con
`VisitorFactory.forEdge()` (`Shieldon.panelOptions()` devuelve la
configurada).

La página Componentes de reglas muestra y organiza el pipeline del propio
firewall: dale al panel como `pipeline` el `ArrangedPipeline` que ejecuta
el firewall (es lo que hace `Shieldon.panelOptions()`), y el orden y los
interruptores que guarda rigen desde la siguiente petición. Sus etapas, sus
componentes (`ComponentRepository`: `SqlComponentRepository` sobre una base
de datos, `InMemoryComponentRepository` en memoria), las `traps` del
honeypot y las `routes` son las del pipeline, que también usan su
ejecución de prueba y su comprobador de sondas; el panel lee entonces los
ajustes del pipeline, así que omite sus `settings` y `staticSettings`. Un
`InspectionPipeline` construido a mano solo se describe ahí: su orden y
sus interruptores no le llegan, y la página Sistema lo advierte; dale al
panel los `components`, `traps` y `routes` de ese pipeline para que los
liste y su ejecución de prueba los ejecute.

El panel tiene sus propias cuentas. El primer Owner se crea solo desde la
línea de comandos, nunca desde la web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

La contraseña se pide dos veces sin eco (`--password-stdin` la lee en su
lugar de la entrada estándar, para scripts). El comando también lee la
configuración de «Elegir el almacenamiento» (`--config shieldon.json`, las
variables `SHIELDON_DB_*`, o el script propio de la aplicación con
`shieldonCli()` para MySQL y PostgreSQL), o un módulo cuya exportación
por defecto son las opciones del panel, o una función que se resuelve en
ellas: el comando usa entonces sus `accounts` (y `sessions`, `hasher`).
`npx shieldon admin --help` enumera todas las tareas y opciones. Las
contraseñas usan PBKDF2-HMAC-SHA256 con 600 000 iteraciones. Una
contraseña nueva termina todas las sesiones iniciadas con la anterior, sea
cual sea el almacén donde el servidor guarda sus sesiones (incluida su
propia memoria): cada sesión guarda una huella del hash de la contraseña
con la que inició sesión, y el panel la comprueba en cada petición.

El inicio de sesión sigue el contrato del panel: las contraseñas
incorrectas se limitan por nombre de usuario y dirección (5 por minuto) y
por dirección (20), y los códigos incorrectos por cuenta (5 por minuto
desde una dirección, 15 en 15 minutos desde todas); una contraseña nueva
exige la actual en la misma petición; activar o desactivar la
autenticación de dos factores y generar nuevos códigos de recuperación
exigen la contraseña (o un código) introducida en los últimos 15 minutos.
Cada inicio de sesión y cada evento de cuenta va al registro de auditoría,
que lista la página Registro de auditoría, igual que cada cambio que hace
`shieldon admin` (create, password, reset-2fa), atribuido a la línea de
comandos: `SqlAuditStore` lo guarda en la tabla `panel_audit` (que crea
`PanelSqlSchema`), `InMemoryAuditStore` en la memoria de este proceso, con
las 10 000 entradas más recientes. La opción `audit` y sus tipos son
experimentales hasta que el registro de auditoría del panel esté completo:
pueden cambiar en una versión menor. Con `Shieldon.create()`,
`panelOptions()` devuelve cada uno de estos almacenes a partir de la
configuración, junto con el `ArrangedPipeline` del firewall y sus
`visitors`, para que la página Perímetro muestre el preset de
`trustedProxies`.
Las páginas hablan de este paquete en los 15 idiomas (los ajustes
estáticos y el pipeline de la aplicación, los comandos `npx shieldon`,
Node.js), no del `config/shieldon.php`, el `.env` o el `php artisan` del
paquete PHP, con tres excepciones que el frontend escribe en sus
componentes en lugar de en sus mensajes y que el contrato resolverá en una
etapa posterior: mientras no exista el primer Owner, la indicación de
configuración de la página de inicio de sesión dice
`php artisan shieldon:admin create` (ejecuta en su lugar
`npx shieldon admin create`, ver arriba); y la ruta de configuración de
respaldo de la página Sistema y el comando de instalación de MCP de la
página de claves de API (páginas o estados que este port todavía no
sirve) mencionan `config/shieldon.php` y `composer require laravel/mcp`.
[PANEL.md](../PANEL.md) los enumera.
[PANEL.md](../PANEL.md) explica cómo se copia el frontend desde el
repositorio PHP y cómo se compila, y en qué se diferencia este servidor
del de PHP.

## Documentación

El [índice de documentación](https://terrylinooo.github.io/shieldon.js/es/guide/)
describe cada documento.

- **Primeros pasos:** [Instalación](https://terrylinooo.github.io/shieldon.js/es/guide/installation.html),
  [Cómo funciona](https://terrylinooo.github.io/shieldon.js/es/guide/how-it-works.html),
  [Configuración](https://terrylinooo.github.io/shieldon.js/es/guide/configuration.html),
  [El middleware](https://terrylinooo.github.io/shieldon.js/es/guide/middleware.html),
  [Frameworks](https://terrylinooo.github.io/shieldon.js/es/guide/frameworks.html).
- **Protección:** [Componentes de reglas](https://terrylinooo.github.io/shieldon.js/es/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/es/guide/honeypot.html),
  [Sondas de escáneres](https://terrylinooo.github.io/shieldon.js/es/guide/scanner-probes.html),
  [Bloquear peticiones hechas para otros sitios](https://terrylinooo.github.io/shieldon.js/es/guide/cross-site-bans.html),
  [La cookie de JavaScript](https://terrylinooo.github.io/shieldon.js/es/guide/javascript-cookie.html),
  [Controladores CAPTCHA](https://terrylinooo.github.io/shieldon.js/es/guide/captcha.html).
- **Operaciones:** [Almacenamiento](https://terrylinooo.github.io/shieldon.js/es/guide/storage.html),
  [Alertas](https://terrylinooo.github.io/shieldon.js/es/guide/alerts.html),
  [Firewalls perimetrales](https://terrylinooo.github.io/shieldon.js/es/guide/edge-firewalls.html),
  [Bloqueo en el servidor con fail2ban](https://terrylinooo.github.io/shieldon.js/es/guide/fail2ban.html),
  [Ejecución en varios servidores](https://terrylinooo.github.io/shieldon.js/es/guide/several-servers.html),
  [Limitaciones conocidas](https://terrylinooo.github.io/shieldon.js/es/guide/known-limitations.html).
- **Más allá de las etapas integradas:** [Extensión](https://terrylinooo.github.io/shieldon.js/es/guide/extending.html).

[PORTING.md](../PORTING.md) relaciona cada archivo PHP con su equivalente
en TypeScript y enumera cada diferencia intencionada respecto a PHP.
[CHANGELOG.md](../CHANGELOG.md) enumera los cambios por versión.

## También disponible para

- [PHP](https://github.com/terrylinooo/shieldon), el original, con
  integración de primer nivel para Laravel y un panel de administración
  ([documentación](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Desarrollo

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

El sitio de documentación está en `docs/`: allí, `npm run docs:dev` lo
sirve y `npm run docs:check -- <code>` comprueba una traducción.

## Autor

Creado por **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Español)](https://terryl.in/es/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licencia

MIT, consulta [LICENSE](../LICENSE).
