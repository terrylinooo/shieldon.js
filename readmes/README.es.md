<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`); de lo contrario, todos
los visitantes parecerán tener la dirección del proxy y el propio proxy
acabará bloqueado; consulta
[Instalación](https://terrylinooo.github.io/shieldon.js/es/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Programa la limpieza (`PruneExpired`, `counters.prune()`) en un solo
servidor.

[Instalación](https://terrylinooo.github.io/shieldon.js/es/guide/installation.html)
cubre cada paso en detalle, y
[Frameworks](https://terrylinooo.github.io/shieldon.js/es/guide/frameworks.html)
muestra Express, Fastify, Koa, Hono, NestJS y Next.js.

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
```

El sitio de documentación está en `docs/`: allí, `npm run docs:dev` lo
sirve y `npm run docs:check -- <code>` comprueba una traducción.

## Autor

Creado por **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Español)](https://terryl.in/es/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Licencia

MIT, consulta [LICENSE](../LICENSE).
