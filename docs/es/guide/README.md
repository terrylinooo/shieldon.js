# Documentación de Shieldon for JavaScript

Las guías para instalar, configurar y ejecutar Shieldon for JavaScript /
TypeScript (Node.js), el port del firewall de aplicaciones web Shieldon
3.x Core. Empieza por [Instalación](installation.md) y
[Cómo funciona](how-it-works.md); el resto puede leerse en cualquier orden.
La portada del proyecto es el [README](../../../readmes/README.es.md).

Las guías siguientes están dirigidas a quienes instalan y ejecutan
Shieldon. Una guía de más de 400 líneas empieza con una lista de sus
secciones.

## Primeros pasos {#getting-started}

| Documento                         | Qué cubre                                                                                                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Instalación](installation.md)    | Requisitos, el paquete, las tablas, el middleware, la dirección del cliente detrás de un CDN o un balanceador de carga, las tareas programadas, actualizar Shieldon. |
| [Cómo funciona](how-it-works.md)  | Los términos, las capas, el pipeline de inspección, los veredictos, las reglas, los filtros, los bloqueos y los eventos.                                             |
| [Configuración](configuration.md) | Las opciones de cada etapa, los ajustes en tiempo de ejecución, las acciones que bloquean y permiten, y las páginas que ven los visitantes y sus traducciones.       |
| [El middleware](middleware.md)    | `shieldonHandler`, `shieldonMiddleware` y `Shield`: cada opción, el formulario de desafío, los fallos y el veredicto de una petición que se deja pasar.              |
| [Frameworks](frameworks.md)       | Express, Fastify, Koa, Hono, NestJS y Next.js.                                                                                                                       |

## Protección {#protection}

| Documento                                                          | Qué cubre                                                                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| [Componentes de reglas](rule-components.md)                        | El orden de las etapas y la comprobación del orden, componentes construidos a partir de datos sin código, probar una petición. |
| [Honeypot](honeypot.md)                                            | URL señuelo ocultas en tu JavaScript que bloquean a quien solicite una.                                                        |
| [Sondas de escáneres](scanner-probes.md)                           | Denegar las rutas que prueban los escáneres de vulnerabilidades y bloquear a quienes siguen intentándolo.                      |
| [Bloquear peticiones hechas para otros sitios](cross-site-bans.md) | Por qué una petición que un navegador hizo para otro sitio no se bloquea por defecto, y el interruptor que la bloquea.         |
| [La cookie de JavaScript](javascript-cookie.md)                    | Desafiar a los clientes que no ejecutan JavaScript y mantener funcionando los clientes AJAX y de API.                          |
| [Controladores CAPTCHA](captcha.md)                                | Imagen, prueba de trabajo, rompecabezas deslizante, reCAPTCHA y Turnstile: qué demuestra y qué cuesta cada uno.                |

## Operaciones {#operations}

| Documento                                            | Qué cubre                                                                                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Almacenamiento](storage.md)                         | SQLite, MySQL, PostgreSQL y cachés: los almacenes, sus tablas y sus transacciones.                                                                    |
| [Alertas](alerts.md)                                 | Alertas de bloqueo en Slack, Discord y Telegram, y la protección contra inundaciones.                                                                 |
| [Firewalls perimetrales](edge-firewalls.md)          | Enviar los bloqueos permanentes a Cloudflare, AWS WAF, Google Cloud Armor o Azure WAF, y leer la dirección del cliente detrás de una capa perimetral. |
| [Bloqueo en el servidor con fail2ban](fail2ban.md)   | Descartar las direcciones bloqueadas en un único servidor al que se accede directamente.                                                              |
| [Ejecución en varios servidores](several-servers.md) | Qué estado se guarda dónde y qué deben compartir todos los procesos y servidores.                                                                     |
| [Limitaciones conocidas](known-limitations.md)       | Compromisos que conviene conocer.                                                                                                                     |

## Más allá de las etapas integradas {#beyond-the-built-in-stages}

| Documento                 | Qué cubre                                                       |
| ------------------------- | --------------------------------------------------------------- |
| [Extensión](extending.md) | Tus propias etapas, controladores CAPTCHA, ajustes y almacenes. |

## Para colaboradores {#for-contributors}

[PORTING.md](../../../PORTING.md) relaciona cada archivo PHP con su
equivalente en TypeScript y enumera cada diferencia intencionada respecto
al paquete PHP; [CHANGELOG.md](../../../CHANGELOG.md) enumera los cambios
por versión.
