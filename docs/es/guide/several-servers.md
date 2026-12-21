# Ejecución en varios servidores

[Toda la documentación](README.md)

Shieldon funciona igual en un proceso que en varios: un clúster, PM2,
varios contenedores o varios servidores detrás de un balanceador de carga,
siempre que compartan el estado descrito a continuación. Esta página
enumera dónde vive cada estado, qué debe compartirse, qué falla cuando no
se comparte, y cómo ejecutar las tareas programadas y confiar en los
proxies entre servidores.

Un solo proceso no necesita nada de esto: los almacenes en memoria y SQLite
funcionan ahí.

## En resumen {#in-short}

Todos los procesos que atienden peticiones deben compartir un mismo
almacén de reglas y un mismo almacén de contadores, y los controladores
CAPTCHA autoalojados necesitan el mismo secreto en cada uno. De lo
contrario, cada proceso cuenta por su cuenta, y un cliente que reparte sus
peticiones entre ellos se cuela por debajo de los límites. Ejecuta la
limpieza, los resúmenes de alertas y la sincronización con la capa
perimetral desde una sola tarea programada, no en la ruta de la petición.

## Dónde vive cada estado {#what-state-lives-where}

| Estado                                                                                                                                                                                                                                                                                                                                           | Dónde                                                                         | Compartido mediante                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Reglas (bloqueos, permitidos, bloqueos temporales y sus intentos de escalado)                                                                                                                                                                                                                                                                    | el `RuleRepository`: `SqlRuleRepository`, tabla `shieldon_rules`              | la base de datos                                                                  |
| Registros                                                                                                                                                                                                                                                                                                                                        | el `LogRepository`: `SqlLogRepository`, tabla `shieldon_logs`                 | la base de datos                                                                  |
| Ajustes en tiempo de ejecución, el orden del pipeline y los interruptores                                                                                                                                                                                                                                                                        | el `SettingsRepository`: `SqlSettingsRepository`, tabla `shieldon_settings`   | la base de datos; tu propia caché de ellos debe refrescarse con `SettingsUpdated` |
| Estado de la sincronización con la capa perimetral (última ejecución, entradas mantenidas)                                                                                                                                                                                                                                                       | el `EdgeStateRepository`: `SqlEdgeStateRepository`                            | la base de datos                                                                  |
| Contadores de los filtros (frecuencia, cookie, referer, multisesión), las sondas contadas antes de un bloqueo, los grupos del límite de sesiones, los tokens de CAPTCHA usados, el límite de fallos del deslizador, el límite del formulario de desafío, los presupuestos de consulta de los rastreadores de confianza, la limitación de alertas | el `CounterStore`: `SqlCounterStore`, o `CacheCounterStore` sobre una `Cache` | la base de datos, o una caché a la que llegan todos los procesos                  |
| Respuestas DNS para las reglas de rastreadores de confianza y rDNS                                                                                                                                                                                                                                                                               | la `Cache` de `CachedResolver`                                                | no hace falta nada: una caché por proceso solo vuelve a consultar                 |
| Tokens de CAPTCHA                                                                                                                                                                                                                                                                                                                                | el formulario del visitante, firmado con el secreto del controlador           | el mismo secreto en todos los procesos                                            |
| Copias escaladas de los fondos del deslizador                                                                                                                                                                                                                                                                                                    | el proceso, y `cacheDirectory` en el disco propio de cada servidor            | no hace falta nada: cada proceso decodifica una imagen una sola vez               |
| Archivo trampa del honeypot                                                                                                                                                                                                                                                                                                                      | la ruta del `TrapFile`                                                        | el despliegue: todos los servidores reciben el mismo archivo                      |

Los CAPTCHA de imagen, de prueba de trabajo y de deslizador no guardan
nada en una sesión: sus tokens se firman para la IP del visitante y se
marcan como usados en el almacén de contadores, de modo que un token
emitido por un proceso solo lo acepta otro cuando ambos tienen el mismo
secreto y el mismo almacén de contadores. El límite de fallos del
deslizador también vive en el almacén de contadores. reCAPTCHA y Turnstile
se verifican con el proveedor.

## Qué debe compartirse {#what-must-be-shared}

- **Un único almacén de reglas** para todos los procesos: los almacenes SQL
  sobre una misma base de datos. Crea las tablas una vez por despliegue
  (`SqlSchema.create()` es idempotente).
- **Un único almacén de contadores** para todos los procesos:
  `SqlCounterStore` sobre la misma base de datos (atómico), o
  `CacheCounterStore` sobre una caché a la que llegan todos los procesos:
  `FileCache` en un directorio compartido por los procesos de un mismo
  host, o un adaptador tuyo sobre Redis o Memcached entre hosts.
- **Los `counters` del middleware.** El límite de tasa del formulario de
  desafío se cuenta en el almacén propio del middleware, que vive dentro
  del proceso salvo que pases el almacén compartido como `counters`.
- **El mismo secreto de CAPTCHA** en todos los procesos (y el mismo
  almacén de contadores, ver arriba).
- **El id de sesión.** Los filtros de sesión (`MultiSessionFilter`,
  `SessionLimitFilter`) cuentan por el id de sesión que da `sessionId` del
  middleware, nunca por lo que contiene la sesión. Todos los procesos deben
  leer el mismo id de la cookie del visitante; necesitan el almacén de
  contadores compartido, no un almacén de sesiones compartido ni sesiones
  persistentes (sticky sessions).

## Qué falla cuando no se comparte {#what-breaks-when-it-is-not}

- **Contadores en la memoria de cada proceso** (`InMemoryCounterStore`,
  `MapCache`). Cada proceso cuenta por su cuenta. Un atacante que reparte
  las peticiones entre N procesos envía N veces el límite antes de que
  salte un filtro; un token de CAPTCHA ya usado en un proceso se acepta de
  nuevo en otro, y cada proceso gasta su propio presupuesto de consultas
  de rastreadores de confianza.
- **Reglas en la memoria de cada proceso** (`InMemoryRuleRepository`). Un
  bloqueo hecho en un proceso es desconocido para los demás.
- **`node:sqlite` compartido por varios procesos.** Sus llamadas son
  síncronas, así que mientras una sentencia espera el bloqueo de otro
  proceso, todo el bucle de eventos espera con ella; consulta
  [Almacenamiento](storage.md). Usa un `timeout` corto y WAL, o MySQL o
  PostgreSQL.
- **Un secreto de CAPTCHA distinto en cada proceso.** Un token firmado en
  un proceso se rechaza en otro.

## Programación {#scheduling}

Ejecuta las tareas que actúan sobre los almacenes compartidos o sobre un
proveedor una sola vez por clúster: desde cron en un servidor, o bajo un
bloqueo propio.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- La sincronización con la capa perimetral (`EdgeSync.run()`,
  [Firewalls perimetrales](edge-firewalls.md)) cada cinco minutos, una
  ejecución a la vez por lista.
- Los rangos de la capa perimetral actualizados (`EdgeRanges.write()`) son archivos
  en el disco local: actualízalos en cada servidor, o guarda el directorio
  en un almacenamiento que compartan.

## Proxies de confianza detrás de un balanceador de carga y una capa perimetral {#trusted-proxies-behind-a-load-balancer-and-an-edge}

La dirección del cliente debe sobrevivir a cada salto:

- **Solo un balanceador de carga.** Enumera sus direcciones o su subred:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Una capa perimetral (Cloudflare, CloudFront, Google, Azure Front Door)
  delante de un balanceador de carga.** Construye los visitantes para la
  capa perimetral y enumera la subred del balanceador de carga como
  `proxies`:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Shieldon confía entonces en los rangos de la capa perimetral y en tu
  balanceador de carga, y recorre `X-Forwarded-For` desde la derecha
  dejando atrás ambos. Consulta
  [Firewalls perimetrales](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Haz que los servidores solo sean accesibles a través del balanceador de
  carga; de lo contrario, un cliente puede conectarse directamente e
  indicar en las cabeceras la dirección que quiera.
- Enumera las direcciones de los servidores, del balanceador de carga y de
  la pasarela NAT en el `neverBlock` de la sincronización y en la
  lista de permitidos de IP, para que nunca se envíen a la capa perimetral ni
  se bloqueen.

## Consulta también {#see-also}

- [Almacenamiento](storage.md).
- [Instalación](installation.md).
