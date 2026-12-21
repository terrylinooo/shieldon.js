# Cómo funciona

[Toda la documentación](README.md)

Esta página explica qué hace Shieldon con una petición: los términos que
utiliza, las capas en las que defiende, el pipeline de inspección por el
que pasa cada petición, los veredictos a los que puede llegar, las reglas
y filtros que los emiten y los bloqueos resultantes. Las páginas enlazadas
desde aquí cubren cada parte en detalle.

## Términos {#terms}

| Término                          | Significado                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Etapa                            | Un paso del pipeline de inspección: una regla o un filtro.                                                                                                                                                                                                                                                      |
| Regla                            | Una etapa que decide a partir de la apariencia de la petición (su dirección, agente de usuario, cabeceras, ruta).                                                                                                                                                                                               |
| Filtro                           | Una etapa que decide a partir de cómo se comporta el cliente a lo largo del tiempo (sus contadores).                                                                                                                                                                                                            |
| Componente                       | Una etapa construida a partir de datos, sin código; consulta [Componentes de reglas](rule-components.md).                                                                                                                                                                                                       |
| Veredicto                        | Lo que decide una etapa: permitir (allow), denegar (deny), desafiar (challenge) o poner en cola (queue).                                                                                                                                                                                                        |
| Bloqueada                        | Una petición que recibió cualquier veredicto distinto de permitir.                                                                                                                                                                                                                                              |
| Rastreador de confianza          | Un rastreador de buscadores (Google, Bing y otros) verificado mediante DNS.                                                                                                                                                                                                                                     |
| Bloqueo temporal                 | Un bloqueo que comienza cuando una etapa (normalmente un filtro) desafía a un visitante; termina al cabo de un tiempo o cuando el visitante resuelve el CAPTCHA.                                                                                                                                                |
| Bloqueo permanente               | Un bloqueo que nunca termina por sí solo y que un CAPTCHA no puede levantar: un bloqueo escalado, un bloqueo manual sin caducidad o un bloqueo solicitado por una etapa sin caducidad. Estos, junto con los bloqueos manuales con caducidad, pueden enviarse a los [firewalls perimetrales](edge-firewalls.md). |
| Bloqueo manual                   | Un bloqueo creado por un administrador (`BanIp`), con o sin caducidad. Un CAPTCHA no puede levantarlo.                                                                                                                                                                                                          |
| Bloqueo solicitado por una etapa | Un bloqueo que una etapa pide al denegar, como el del honeypot: durante un día por defecto, o sin caducidad.                                                                                                                                                                                                    |

## Capas {#layers}

![Capas de Shieldon: las peticiones pasan por la lista de bloqueo perimetral (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) que descarta a los clientes bloqueados, luego por una capa opcional de servidor con fail2ban, y después por el middleware de firewall y el pipeline de inspección de tu aplicación JavaScript / TypeScript (Node.js), que devuelve allow, deny 403, challenge CAPTCHA o queue 503; los bloqueos que caducan permanecen en la aplicación, mientras que los bloqueos permanentes (por escalado, desactivado por defecto) y los bloqueos manuales se envían al servicio perimetral y se escriben en un registro para fail2ban.](../../images/layers.svg)

Shieldon defiende por capas. De fuera hacia dentro, una petición se
encuentra con:

- **Capa perimetral.** Cloudflare, AWS WAF, Google Cloud Armor o Azure
  WAF, delante del servidor. Los bloqueos permanentes pueden enviarse
  allí, de modo que un cliente bloqueado se descarta antes de consumir
  recursos del servidor. Detrás de un servicio perimetral, Shieldon lee la
  dirección real del cliente desde la cabecera de dicho servicio. Consulta
  [Firewalls perimetrales](edge-firewalls.md).
- **Servidor** (opcional). fail2ban, entre el servicio perimetral y la
  aplicación. Shieldon nunca modifica el firewall propio del servidor,
  pero unas pocas líneas tuyas pueden escribir cada bloqueo permanente en
  un registro que fail2ban lee, para que el firewall del servidor descarte
  al cliente antes de que se ejecute Node.js. Esto es ideal para un único
  servidor al que los visitantes acceden directamente; detrás de un
  servicio perimetral, el servidor solo ve la dirección de dicho servicio.
  Consulta [fail2ban](fail2ban.md).
- **Aplicación.** Shieldon se ejecuta delante de tu código. Sus reglas
  deciden según el aspecto de la petición y sus filtros según el
  comportamiento del cliente; un cliente sospechoso recibe un CAPTCHA y
  un bloqueo temporal, y uno que insiste puede ser bloqueado de forma
  definitiva.

## El pipeline de inspección {#the-inspection-pipeline}

![Cómo avanza una petición por el pipeline de inspección: las etapas se ejecutan en orden, primero la regla de IP y las reglas almacenadas, luego los rastreadores de confianza, el honeypot, las sondas de escáneres y el resto de reglas, y después los filtros; la primera etapa que devuelve un veredicto decide; allow deja pasar la petición a la aplicación, deny responde 403, challenge muestra un CAPTCHA e inicia un bloqueo temporal, queue responde 503; una petición que ninguna etapa decide queda permitida.](../../images/pipeline.svg)

Cada petición se convierte en un `Visitor` (IP, agente de usuario,
cabeceras, sesión, método, ruta), construido por una `VisitorFactory`. El
`Firewall` lo pasa por el `InspectionPipeline`: las etapas que le
proporcionas, en orden. La primera etapa que devuelve un veredicto
decide; un visitante que supera todas las etapas queda permitido.

El orden que incluye Shieldon (`BuiltinStages.CLASSES`, el orden de la
configuración predeterminada del paquete PHP):

| Etapa                | A partir de qué decide                                                              |
| -------------------- | ----------------------------------------------------------------------------------- |
| `IpRule`             | Las listas de IP permitidas y denegadas.                                            |
| `RuleListRule`       | Las autorizaciones y bloqueos guardados en el almacén de reglas.                    |
| `TrustedBotRule`     | Rastreadores de confianza: motores de búsqueda, verificados por DNS.                |
| `HoneypotRule`       | Una petición a una [URL señuelo](honeypot.md).                                      |
| `ProbeRule`          | Una ruta que prueban los [escáneres de vulnerabilidades](scanner-probes.md).        |
| `UserAgentRule`      | El agente de usuario.                                                               |
| `HeaderRule`         | Las cabeceras de la petición.                                                       |
| `RdnsRule`           | El nombre DNS inverso del cliente.                                                  |
| `FrequencyFilter`    | Cuántas peticiones ha enviado el cliente.                                           |
| `CookieFilter`       | Si el cliente ejecutó el script de la [cookie de JavaScript](javascript-cookie.md). |
| `RefererFilter`      | Peticiones sin cabecera `Referer`.                                                  |
| `MultiSessionFilter` | Sesiones por cliente.                                                               |
| `SessionLimitFilter` | Visitantes en línea simultáneos.                                                    |

Incluye solo las etapas que quieras: una etapa que dejas fuera no tiene
ningún coste. Mantén las reglas antes que los filtros: una IP permitida o
un rastreador de confianza se salta todas las etapas posteriores a su
regla. `OrderJudge` comprueba un orden e indica qué falla en él (un
filtro por encima de la lista de permitidos, las reglas almacenadas
omitidas mientras los bloqueos temporales están activos, ...); consulta
[Componentes de reglas](rule-components.md#the-order-check). Una petición
que ninguna etapa decide obtiene `Verdict.undecided()`, que equivale a
permitir: comprueba un veredicto con `isAllowed()` o con su `action`,
nunca comparándolo con `Verdict.allow()`.

## Veredictos {#verdicts}

| Veredicto | Qué recibe el visitante del middleware                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| allow     | Tu aplicación.                                                                                                                                                     |
| deny      | Una página de rechazo 403.                                                                                                                                         |
| challenge | Una página 403 con un [CAPTCHA](captcha.md). Resolverlo levanta el bloqueo temporal del visitante, reinicia sus contadores y lo devuelve a la página que solicitó. |
| queue     | Una página 503 que indica que el sitio está ocupado (el límite de usuarios en línea).                                                                              |

Los clientes que piden JSON (su primer tipo en `Accept` es JSON) reciben
`{"message", "action"}` en su lugar, con `retry_after` y una cabecera
`Retry-After` cuando el bloqueo tiene fin, o una `position` en la cola.
`Retry-After` también se envía con las páginas 403, a propósito: un
bloqueo temporal termina, y es la cabecera que los clientes ya interpretan
como «vuelve más tarde».

Los códigos internos de motivo (como `minutely_limit`) nunca se muestran
salvo que pases `showReason: true` al middleware: útil para soporte, pero
revela a un scraper qué límite alcanzó. El detalle del veredicto nunca se
muestra. Los textos de las páginas pueden traducirse; consulta
[Configuración](configuration.md#pages-and-translations).

## Reglas {#rules}

Las **reglas** deciden a partir de la apariencia de la petición:

- `IpRule`: direcciones IPv4 e IPv6 y rangos CIDR. Prevalece la lista de
  permitidos; `denyAll` deniega a todo el que no esté permitido.
- `RuleListRule`: las autorizaciones y bloqueos del almacén de reglas
  (autorizaciones y bloqueos manuales, bloqueos temporales y los bloqueos
  solicitados por etapas), y el escalado.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook y Twitter,
  además de cualquier rastreador que añadas, verificados mediante DNS
  inverso y directo. Se permite a los rastreadores de confianza; se
  deniega a los impostores que usan su agente de usuario. Cada resultado
  se recuerda por dirección, y las direcciones nuevas se verifican dentro
  de un presupuesto de consultas por cliente y en total
  (`lookupsPerClient`, `lookupsTotal`), de modo que una avalancha de
  rastreadores falsos no pueda mantener ocupado al resolutor.
- `HoneypotRule`: bloquea a un cliente que solicita una URL señuelo;
  consulta [Honeypot](honeypot.md).
- `ProbeRule`: deniega las rutas que prueban los escáneres de
  vulnerabilidades, como `/.env` o `/wp-login.php`, y bloquea al cliente
  que insiste; consulta [Sondas de escáneres](scanner-probes.md).
- `UserAgentRule`: fragmentos de agentes de usuario a denegar y,
  opcionalmente, un agente de usuario vacío.
- `HeaderRule`: valores de cabeceras a denegar y cabeceras que todo
  navegador envía y que una petición debe incluir.
- `RdnsRule`: deniega nombres de host bajo los dominios que indiques y,
  opcionalmente, clientes sin nombre de host o cuyo nombre de host no
  se resuelve de vuelta a su dirección. Realiza una consulta DNS en cada petición (cacheada
  por dirección) sin presupuesto de consultas, así que úsala solo detrás
  de algo que limite ese tráfico, como un CDN o un límite de tasa en el
  proxy.

[Configuración](configuration.md#the-stages) enumera las opciones de cada
etapa.

## Filtros {#filters}

Los **filtros** cuentan lo que hace cada cliente en el `CounterStore` y
desafían a quien supera un límite:

- `FrequencyFilter`: peticiones por segundo, minuto, hora y día; cada
  límite que omitas (o pongas a `null`) queda desactivado. Los valores
  predeterminados del paquete PHP son 5, 60, 1.000 y 5.000.
- `CookieFilter`: una cookie establecida mediante JavaScript; consulta
  [La cookie de JavaScript](javascript-cookie.md).
- `RefererFilter`: peticiones sin cabecera `Referer`.
- `MultiSessionFilter`: sesiones distintas por cliente. Requiere la
  opción `sessionId` del middleware.
- `SessionLimitFilter`: visitantes en línea a la vez. En lugar de un
  desafío, el visitante que supera el límite se pone en cola (un 503). Los
  visitantes se cuentan por sesión, por lo que un bot que descarta su
  cookie de sesión ocupa una plaza nueva en cada petición: mantén el
  filtro de frecuencia delante.

Un cliente es una dirección IPv4 o un bloque IPv6 `/64` (`ipv6Prefix`).
Todos los procesos que atienden peticiones deben compartir el almacén de
contadores; consulta [Ejecución en varios servidores](several-servers.md).

## Bloqueos {#bans}

- **Bloqueos temporales.** Con `TemporaryBans` pasado al `Firewall`, un
  visitante al que una etapa desafía queda bloqueado durante sus
  `seconds` (3.600, una hora) y ve el CAPTCHA en cada petición hasta que
  lo resuelve o termina el bloqueo. Sin él, el desafío dura solo lo que
  dure la ventana que se disparó.
- **Escalado** (desactivado por defecto). `RuleListRule` con un
  `Escalation` bloquea de forma permanente a un visitante bloqueado que
  sigue enviando peticiones en rápida sucesión: `attempts` (10)
  peticiones, cada una como máximo `within` (5) segundos después de la
  anterior; una pausa mayor que `resetAfter` (1.800) segundos reinicia la
  cuenta. Cuesta una escritura en el almacén de reglas por cada petición
  de un visitante bloqueado. Actívalo con precaución: un bloqueo
  permanente nunca caduca, y las personas reales también pueden
  dispararlo (alguien recargando la página del desafío, una aplicación de
  una sola página que lanza varias peticiones por vista, muchos usuarios
  detrás de una misma IP compartida, o rastreadores de redes sociales que
  obtienen un enlace varias veces).
- **Bloqueos manuales**: se crean con `BanIp`; consulta
  [Configuración](configuration.md#actions). Un CAPTCHA no puede
  levantarlos.
- **Bloqueos solicitados por una etapa.** El [honeypot](honeypot.md) y
  las [sondas de escáneres](scanner-probes.md) piden al `Firewall` que
  bloquee al cliente, durante un día por defecto; proporciónale un
  `RequestedBans` para guardarlos. Una
  [etapa propia](extending.md#asking-for-a-ban) también puede pedirlo.

Los bloqueos los lee `RuleListRule`: sin ella, los bloqueos temporales se
guardan pero nada actúa sobre ellos. Los bloqueos permanentes pueden
enviarse a los [firewalls perimetrales](edge-firewalls.md) y a
[fail2ban](fail2ban.md).

## Eventos {#events}

Proporciona al `Firewall` y a las acciones un `EventDispatcher` para
enterarte de lo que hacen: `IpBanned`, `BanEscalated` y `VisitorBlocked`
desde el firewall, `CaptchaPassed` desde `ResolveChallenge`, y los
eventos de las [acciones](configuration.md#actions). Las
[alertas](alerts.md) son listeners de estos eventos, y también lo es el
registro de [fail2ban](fail2ban.md).

## Consulta también {#see-also}

- [Componentes de reglas](rule-components.md): la comprobación del orden
  y las etapas construidas a partir de datos.
- [Configuración](configuration.md): todas las opciones de las reglas,
  filtros y bloqueos.
- [Limitaciones conocidas](known-limitations.md).
