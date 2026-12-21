# Sondas de escáneres

[Toda la documentación](README.md)

Los escáneres de vulnerabilidades prueban las mismas rutas en todos los
sitios: `/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`,
`/backup.sql`, `/vendor/phpunit/.../eval-stdin.php`, el nombre de una web
shell. La etapa `ProbeRule` deniega esas peticiones y bloquea a un cliente
que insiste. Esta página cubre el bloqueo, el catálogo de rutas, cómo
elegir grupos y escribir patrones, por qué tus propias rutas siempre
prevalecen y cómo ve la etapa las peticiones que ninguna ruta responde.

## Qué hace {#what-it-does}

`ProbeRule` deniega una petición a una ruta de sonda, con cualquier
método, con el motivo `scan_probe`, y bloquea al cliente una vez que ha
hecho `banAfter` peticiones de ese tipo en `banWindow` segundos (3 en 10
minutos por defecto) durante `banSeconds` (un día; `null` de forma
permanente, lo que también lo envía a los
[firewalls perimetrales](edge-firewalls.md)). Cada sonda se deniega en
cualquier caso: el recuento solo perdona a una persona que siguió un
enlace obsoleto, mientras que un escáner prueba docenas.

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

- La etapa solicita el bloqueo; el `RequestedBans` del `Firewall` lo
  guarda y cuenta las sondas en el almacén de contadores que le pases. Sin
  `counters`, la primera sonda bloquea; sin `requestedBans`, no se bloquea
  nada.
- El recuento se guarda en el almacén de contadores, así que lo comparten
  tus procesos y servidores cuando el almacén es compartido.
- Cuenta un cliente IPv6 por su red (`ipv6Prefix` de `RequestedBans`, /64
  por defecto), como hace el filtro de frecuencia; cada dirección que
  alcanza el recuento queda bloqueada.
- Se envía una [alerta](alerts.md) del bloqueo como `probe_ban`, que no
  está entre los tipos predeterminados de las alertas, ya que las sondas
  son el ruido de fondo de cualquier sitio público.

## El catálogo {#the-catalogue}

Las rutas vienen en grupos, guardados en `DefaultCatalogue.GROUPS` y
actualizados con el paquete:

| Grupo          | Ejemplos                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, a cualquier profundidad                              |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (no `wp-content/uploads`)                   |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` a cualquier profundidad; `/pma/`, `/adminer/` desde la raíz                                                     |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                                     |
| `cms`          | Rutas de Drupal, Joomla, Magento, TYPO3 y otros CMS                                                                                            |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; `/actuator/` desde la raíz                                            |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                                           |
| `backups`      | `*.sql` y sus archivos comprimidos, `backup.zip`, `site.tar.gz`, `*.php.bak` y otras copias de editores; `/backup/`, `/backups/` desde la raíz |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                               |
| `devices`      | Rutas de routers, pasarelas VPN, Exchange, Tomcat, WebLogic y Solr                                                                             |
| `php_files`    | cualquier URL `.php`, `.asp`, `.aspx` o `.jsp`; desactivado por defecto, para una aplicación que no sirve ninguna                              |

Un patrón que es una palabra corriente (`backups`, `adminer`, `actuator`)
solo coincide desde la raíz, así que `/settings/backups` sigue siendo
tuyo.

## Elegir grupos y patrones {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` devuelve todos los grupos salvo los de
  `DefaultCatalogue.OFF` (`php_files`). Si quieres excluir otros, pasa sus
  nombres en su lugar, como arriba. Parte de él en vez de copiar las
  listas, para que una actualización traiga las rutas que los escáneres
  hayan empezado a probar desde entonces.
- Una aplicación Node.js no sirve archivos `.php`, así que a menudo
  merece la pena activar `php_files`: `DefaultCatalogue.groups([])`
  conserva todos los grupos.
- Añade grupos propios al objeto, antes o después de los del catálogo: se
  prueban en orden, y una coincidencia indica su grupo.
- El segundo argumento de `ProbeCatalogue` enumera las excepciones: rutas
  que nunca son sondas, como las que tu sitio sirve sin pasar por la
  aplicación, o que solía servir (un sitio que dejó WordPress conserva
  enlaces antiguos a `/wp-content/...`).

Para ver qué dice el catálogo de una ruta, pregúntale:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Escribir un patrón {#writing-a-pattern}

Un patrón se escribe igual que los del catálogo, sin expresiones
regulares:

| Patrón          | Coincide con                                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | Esa ruta, desde la raíz.                                                                                         |
| `/wp-admin/`    | Una `/` final: la ruta y todo lo que está por debajo.                                                            |
| `/*.sql`        | `*` representa cualquier secuencia de caracteres dentro de un segmento.                                          |
| `**/.env`       | Un primer segmento `**` coincide a cualquier profundidad: `/.env`, `/api/.env` y `/laravel/core/.env` por igual. |

No se distingue entre mayúsculas y minúsculas. Un patrón necesita al menos
3 caracteres además de `*` y `/`, y como máximo 8 asteriscos, de modo que
ninguno pueda abarcar todas las rutas. Un patrón no puede terminar un
segmento con un punto, ya que ninguna ruta comparada lo conserva. Un
patrón que no cumple estas reglas lanza `InvalidProbePatternError` al
construir el catálogo.

Las rutas se comparan decodificadas y resueltas, con `\` leída como `/`,
cada segmento cortado en un byte NUL y sin puntos ni espacios finales, así
que `/%2eenv`, `//.env`, `/x/../.env`, `/.ENV` y `/.env.` son todas
`/.env`.

## Una ruta de tu aplicación siempre prevalece {#a-route-of-your-app-always-wins}

Una ruta que sirve tu aplicación nunca es una sonda, digan lo que digan
los patrones: una aplicación que sirve `/info.php` la conserva. Indica a la
etapa qué rutas son tuyas con `routes`, un `AppRoutes`: un único método,
`answering(visitor)`, que indica qué parte de la aplicación responde a la
ruta del visitante, o devuelve `null`.

- `StaticAppRoutes` recibe la lista de rutas que sirve tu aplicación,
  escritas como patrones (`'/info.php'`, `'/admin/'`, `'**/status.json'`).
- Sobre un router propio, implementa `answering()` a partir de la
  comparación de rutas del router. Debe responder de inmediato (la etapa
  decide en memoria) y nunca lanzar excepciones: una ruta que no sabe
  ubicar no es de la aplicación.
- Una ruta comodín (el fallback de una aplicación de una sola página,
  `app.get('*')`) responde a todas las rutas, así que no debe contar:
  devuelve `null` para ella, o una ruta comodín dejaría pasar todas las
  sondas.

## Cómo llegan las sondas que ninguna ruta responde {#reaching-the-probes-no-route-answers}

![Cómo llega una sonda de escáner al firewall: el middleware se ejecuta antes que tu router en cada petición, así que una ruta a la que no responde ninguna ruta de la aplicación, una que captura una ruta comodín y una que sirve una ruta tuya llegan todas a la etapa de sondas de escáneres; una sonda se deniega con un 403 registrado como scan_probe y el cliente se bloquea en la tercera sonda en 10 minutos, mientras que una ruta que sirve tu aplicación (AppRoutes) va a tu manejador.](../../images/probes.svg)

La mayoría de las sondas no coinciden con ninguna ruta de tu aplicación.
El middleware de Shieldon se ejecuta antes que tu router, en cada
petición, así que las ve de todos modos: colócalo en primer lugar, antes
de las rutas, los archivos estáticos y el manejador de 404. Una petición
que el firewall nunca ve no puede denegarse: una página cacheada delante
de la aplicación (un CDN, un archivo estático que sirve el servidor web)
nunca llega a Node.js, y tampoco una sonda que el propio servidor web
responde.

## Peticiones que no bloquean {#hits-that-do-not-ban}

El resto funciona igual que en el
[honeypot](honeypot.md#hits-that-do-not-ban):

- Una dirección interna se deniega pero nunca se bloquea.
- Un bloqueo manual se mantiene tal cual.
- Un cliente que afirma tener el agente de usuario de un rastreador de
  confianza sin estar verificado se bloquea durante 10 minutos como
  máximo, cuando pasas `crawlers`.
- Una petición de navegador hecha para otro sitio (un `<img>` en la página
  de alguien apuntando a `/.env`) se deniega pero no se bloquea salvo que
  pases `banCrossSite: true`; consulta
  [Bloquear peticiones hechas para otros sitios](cross-site-bans.md) para
  ver qué detecta esa opción y qué no.

Mantén la etapa debajo de la regla de IP, las reglas almacenadas y los
rastreadores de confianza; permite el paso de tus propios escáneres de
seguridad antes de dirigirlos al sitio.

## Consulta también {#see-also}

- [Honeypot](honeypot.md).
- [Bloquear peticiones hechas para otros sitios](cross-site-bans.md).
- [Componentes de reglas](rule-components.md): la comprobación del orden.
