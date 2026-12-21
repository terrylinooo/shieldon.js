# Configuración

[Toda la documentación](README.md)

Shieldon no tiene archivo de configuración: construyes cada etapa,
almacén y acción con sus opciones, en código, una sola vez al arrancar.
Esta página enumera las opciones de cada etapa, indica qué ajustes pueden
cambiar en tiempo de ejecución y cómo superponerlos a tu configuración
estática, describe las acciones que bloquean, permiten y reinician, y
trata las páginas que ven los visitantes y sus traducciones. Las opciones
propias del middleware están en [El middleware](middleware.md#options).

## Las etapas {#the-stages}

Cada etapa recibe sus opciones como un objeto. Todas las opciones tienen
un valor predeterminado, así que `{}` (o nada) funciona, salvo por los
almacenes y resolutores que necesita la etapa.

| Etapa                | Se construye con                                         | Opciones (valores predeterminados)                                                                                                                                                                                  |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: direcciones y rangos CIDR (ninguno); `denyAll`: denegar a todo el que no esté permitido (`false`).                                                                                                 |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Un `Escalation` para activar el escalado (ninguno): `attempts` (10), `within` (5), `resetAfter` (1.800).                                                                                                            |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` para no tener límite), `rememberVerified` (3.600), `rememberImpostors` (300), `ipv6Prefix` (64).   |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86.400; `null` para un bloqueo permanente), `crawlers` (ninguno), `banCrossSite` (`false`). Consulta [Honeypot](honeypot.md).                                                                         |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86.400; `null` para un bloqueo permanente), `banAfter` (3), `banWindow` (600), `crawlers` (ninguno), `banCrossSite` (`false`), `routes` (ninguna). Consulta [Sondas de escáneres](scanner-probes.md). |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: fragmentos de agentes de usuario (ninguno); `denyEmpty` (`false`).                                                                                                                                          |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: un nombre de cabecera asociado a uno o varios fragmentos (ninguno); `require`: cabeceras que toda petición debe enviar (ninguna).                                                                           |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: dominios (ninguno); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                           |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (cada uno desactivado si se omite o es `null`); `ipv6Prefix` (64).                                                                                                    |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3.600), `ipv6Prefix` (64). Consulta [La cookie de JavaScript](javascript-cookie.md).                                                                         |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                                  |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                                   |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1.000), `period` (300 segundos en línea tras la última petición), `ipv6Prefix` (64).                                                                                                                       |

El resolutor de `TrustedBotRule` y `RdnsRule` es un `HostnameResolver`:
`new CachedResolver(new SystemResolver(), cache)` consulta el DNS mediante
`node:dns` con un tiempo de espera y guarda las respuestas en cualquier
`Cache`. El `Firewall` recibe `temporaryBans`
(`new TemporaryBans(rules, clock, 3600)`), `requestedBans`
(`new RequestedBans(rules, clock, { counters })`), `events` y `clock`. Una
opción fuera de rango lanza `InvalidArgumentError` al construir la etapa,
de modo que una errata falla al arrancar y no durante una petición.

## Ajustes en tiempo de ejecución {#run-time-settings}

El panel de administración del paquete PHP cambia algunas opciones sin
necesidad de desplegar. El panel forma parte de la integración con
Laravel y no se ha portado, pero lo que invoca sí: los ajustes, su esquema
y las acciones. Construye sobre ellos tu propia pantalla de
administración, CLI o API.

`Settings.resolve(staticConfig, stored, schema)` superpone los ajustes
almacenados (un `SettingsRepository`) a tu configuración estática,
anidados por segmento de clave, y asigna el tipo a cada clave que conoce
el esquema: una cadena de entorno como `"60"` pasa a ser `60`, y `"false"`
pasa a ser `false`. Un valor que no encaja en su ajuste se rechaza con un
`InvalidSettingError` que nombra el ajuste (`error.key`), en lugar de
omitirse, de modo que un almacén editado a mano nunca debilita el
firewall sin que nadie se entere.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` enumera las claves que un administrador
  puede cambiar (las listas de IP, los límites de los filtros, los
  bloqueos, los bloqueos del honeypot y de las sondas, el nombre del
  controlador CAPTCHA, las páginas, la retención de registros, los tipos de
  alertas, la configuración perimetral y el orden del pipeline). Todo lo
  que nombra una clase, una conexión o un archivo permanece estático a
  propósito. Añade tus propias claves; consulta
  [Extensión](extending.md#your-own-settings).
- `UpdateSettings` comprueba el resultado completo antes de escribir nada
  (un rango con un tipo incorrecto, ventanas de escalado al revés) y lo
  pasa a tu callback `check` para lo que solo tu aplicación puede saber.
  No se escribe ni se anuncia nada cuando se rechaza un valor.
- Los ajustes alimentan tus etapas: léelos al construir las etapas
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`),
  y vuelve a construir el pipeline cuando `SettingsUpdated` indique que
  han cambiado.
- **Credenciales.** Los secretos de los proveedores perimetrales
  (`edge.providers.cloudflare.api_token`, ...) pueden almacenarse,
  sellados por un `SecretBox` que pasas a `UpdateSettings` como
  `secrets`; sin él, se rechazan. `await settings.secret(key, box)` abre
  uno en un `Secret`. Un `SecretBox` consta de dos métodos, `seal()` y
  `open()`, por ejemplo AES-256-GCM con `node:crypto` y una clave de tu
  gestor de secretos; un `open()` que no puede autenticar un valor lanza
  `UnreadableSecretError.sealedElsewhere()`, cuyo mensaje nombra el
  ajuste, nunca el valor.

## Acciones {#actions}

Cada acción es una clase con un único método `run()`, que recibe los
almacenes y, opcionalmente, un `EventDispatcher` que se entera de lo que
ha hecho:

| Acción             | Qué hace                                                                                                                    | Evento            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Bloquea una dirección, durante `seconds` o de forma permanente. Un CAPTCHA no puede levantarlo. Sustituye una autorización. | `IpBanned`        |
| `UnbanIp`          | Levanta el bloqueo de una dirección, temporal o permanente; no toca una autorización.                                       | `IpUnbanned`      |
| `AllowIp`          | Permite una dirección, durante `seconds` o de forma permanente: se salta todas las etapas posteriores a `RuleListRule`.     | `IpAllowed`       |
| `RevokeAllow`      | Retira la autorización de una dirección; no toca un bloqueo.                                                                | `AllowRevoked`    |
| `ResetCounters`    | Reinicia los contadores de los filtros de una dirección, como hace un CAPTCHA resuelto.                                     | `CountersReset`   |
| `PruneExpired`     | Elimina las reglas caducadas y los registros más antiguos que la retención. Una tarea programada.                           | `ExpiredPruned`   |
| `ResolveChallenge` | Comprueba la respuesta de un visitante desafiado (la llama el middleware).                                                  | `CaptchaPassed`   |
| `UpdateSettings`   | Guarda los ajustes en tiempo de ejecución, comprobados contra el esquema.                                                   | `SettingsUpdated` |
| `ArrangePipeline`  | Guarda un nuevo orden de las etapas; se rechaza cuando `OrderJudge` encuentra un error.                                     | `SettingsUpdated` |
| `KeepOffEdge`      | Añade direcciones al ajuste `edge.never_block`, para que la siguiente sincronización perimetral las elimine.                | `SettingsUpdated` |
| `SyncEdge`         | Envía los bloqueos permanentes a los firewalls perimetrales y registra la ejecución.                                        | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Una dirección se acepta escrita de cualquier forma y se guarda en forma
canónica (`2001:DB8::1` como `2001:db8::1`); una dirección no válida, o
una duración fuera del intervalo de un segundo a cien años, se rechaza con
`InvalidArgumentError`.

## Páginas y traducciones {#pages-and-translations}

Las páginas de desafío, rechazo y cola son HTML sencillo generado por el
middleware, en inglés por defecto. Tradúcelas con las opciones del
middleware:

- `locale`: el idioma de las páginas y del CAPTCHA (un valor, o
  `(req, res) => value` por petición), que se coloca en `<html lang>`. Un
  idioma que se escribe de derecha a izquierda (árabe, hebreo, persa, ...)
  también establece `dir="rtl"`.
- `texts`: los textos de las páginas, con las claves de `PAGE_TEXTS`
  (`challenge.heading`, `rejection.message`, `queue.position`, ...); una
  clave que omitas conserva su texto en inglés.
- `captchaTexts`: los textos de los controladores CAPTCHA (`image.label`,
  `pow.working`, `slider.hint`, ...; consulta `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` añade un enlace para las personas bloqueadas por error: una
URL `http(s)` o `mailto`, o una ruta. `showReason: true` añade el código
de motivo, como `minutely_limit`, a las páginas y al JSON; consulta
[Veredictos](how-it-works.md#verdicts). Para usar páginas propias, llama
tú mismo al `Firewall` y responde a su veredicto; consulta
[El middleware](middleware.md#answering-the-verdict-yourself).

## Consulta también {#see-also}

- [Instalación](installation.md).
- [El middleware](middleware.md): las opciones del middleware.
- [Extensión](extending.md#your-own-settings): ajustes propios.
