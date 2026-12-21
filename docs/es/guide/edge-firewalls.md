# Firewalls perimetrales

[Toda la documentación](README.md)

Shieldon decide quién queda bloqueado; un firewall perimetral
(Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) puede descartar a esos
clientes antes de que lleguen al servidor. Esta página explica qué se envía
y qué nunca se envía, cómo configurar la sincronización, la configuración y
los límites de cada proveedor, y cómo leer la dirección real del cliente
detrás de un servicio perimetral.

- [Qué se envía](#what-is-pushed)
- [Qué nunca se envía](#what-is-never-pushed)
- [Cómo funciona la sincronización](#how-the-sync-works)
- [Configuración](#setting-it-up)
- [Proveedores](#providers)
- [La IP real del cliente detrás de un servicio perimetral](#the-real-client-ip-behind-an-edge)

## Qué se envía {#what-is-pushed}

- **Bloqueos permanentes y bloqueos manuales**: todo bloqueo manual (con o
  sin caducidad), los bloqueos temporales escalados a permanentes y los
  bloqueos definitivos solicitados por una etapa (los del
  [honeypot](honeypot.md) o los de las
  [sondas de escáneres](scanner-probes.md)). Un bloqueo solicitado por una
  etapa con caducidad no se envía: provocaría una rotación constante en la
  lista de la capa perimetral y podría empujar los bloqueos manuales más
  allá del límite.
- **Los bloqueos temporales se quedan en la aplicación.** El firewall
  desafía a esos visitantes, y resolver el CAPTCHA levanta el bloqueo, algo
  que un cliente descartado en la capa perimetral nunca podría hacer.
- **Primero los bloqueos manuales y después los más recientes, hasta un
  límite** (`maxEntries`, 1.000), para que los bloqueos automáticos nunca
  ocupen el lugar de un bloqueo manual. Los bloqueos más antiguos que
  superen el límite permanecen en el firewall, que sigue rechazándolos.
  Mantén el límite dentro del máximo del proveedor (consulta cada
  [proveedor](#providers)).

`DesiredBlocklist.pushes(rule)` es esa comprobación, para una regla
almacenada.

## Qué nunca se envía {#what-is-never-pushed}

Una entrada nunca se envía cuando comparte alguna dirección con:

- un rango de uso especial: espacio privado, de loopback, link-local,
  CGNAT, de documentación, de benchmarking, multicast y reservado;
- `neverBlock`: las direcciones y rangos que enumeres, como las direcciones
  del propio servidor, sus balanceadores de carga y la oficina;
- `allowed`: la lista de permitidos de IP que usa tu `IpRule`;
- un rastreador verificado por `TrustedBotRule`, cuando pasas
  `isTrustedBot`.

## Cómo funciona la sincronización {#how-the-sync-works}

Cada ejecución lee la lista del proveedor, la compara con los bloqueos que
deberían estar en ella y aplica la diferencia, de modo que los bloqueos
levantados y caducados salen de la lista, y una ejecución fallida, una
caída del proveedor o una edición manual se corrigen en la siguiente
ejecución. Shieldon elimina todo lo que no haya puesto allí, así que
**da a Shieldon una lista propia**, bloqueada por una única regla WAF. Un
proveedor caído nunca ralentiza una petición: nada de esto se ejecuta en
la ruta de la petición. No se necesita ningún SDK de la nube: los
controladores llaman a las API REST de los proveedores a través del
`fetch` global.

## Configuración {#setting-it-up}

Ejecuta la sincronización desde cron, por ejemplo cada cinco minutos, con
la misma configuración y el mismo almacén de reglas que tu servidor:

<!-- test/plain-node-edge.test.ts runs this example. -->

```ts
import { DesiredBlocklist, EdgeProviders, EdgeSafety, EdgeSync, FetchEdgeHttp } from 'shieldon';

const http = new FetchEdgeHttp({ timeout: 10_000 });

const sync = new EdgeSync(
  new DesiredBlocklist(rules, {
    // Never pushed: your own servers and load balancers, and the list IpRule allows.
    safety: new EdgeSafety({ neverBlock: ['198.51.100.10', '2001:db8::10'], allowed: config.ipAllow }),
    maxEntries: 5000, // the most recent bans first; keep it within your plan's list limit
  }),
  await EdgeProviders.fromSettings(http, {
    cloudflare_api_token: process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] ?? null,
    cloudflare_account_id: process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] ?? null,
    cloudflare_list_id: process.env['SHIELDON_CLOUDFLARE_LIST_ID'] ?? null,
  }),
);

// node shieldon-edge.js --dry-run shows the difference and changes nothing.
for (const result of (await sync.run(process.argv.includes('--dry-run'))).values()) {
  console.log(result.summary());
}
```

- Las claves de ajustes de los demás proveedores siguen el mismo patrón,
  `aws_*`, `google_*` y `azure_*`, y se enumeran en
  [Proveedores](#providers). Un proveedor cuyos ajustes estén todos vacíos
  se omite en silencio; uno que esté definido pero mal formado o incompleto
  se omite y se notifica (en la salida de error estándar, o al tercer
  argumento de `fromSettings()`, un callback `report`), indicando el ajuste
  culpable, y los demás siguen sincronizándose.
- Ejecútala primero con `--dry-run`: comprueba las credenciales y los
  permisos, y muestra lo que cambiaría una sincronización, sin cambiar
  nada.
- `run()` nunca se rechaza: el resultado de cada proveedor indica qué
  cambió y, en caso de fallo, por qué, con las credenciales ocultas.
- Ejecuta una sola sincronización a la vez por lista: desde un único
  servidor, o bajo un bloqueo propio.
- `SyncEdge` ejecuta la sincronización y guarda lo que hizo cada ejecución
  en un `EdgeStateRepository` (`SqlEdgeStateRepository`), para un panel
  propio. `KeepOffEdge` añade direcciones al ajuste en tiempo de ejecución
  `edge.never_block`, de modo que la siguiente sincronización las elimina.
- Pasa `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` a
  `EdgeSafety` para mantener también fuera de la lista a los rastreadores
  que tu `TrustedBotRule` haya verificado.

## Proveedores {#providers}

Los nombres de los proveedores son `cloudflare`, `aws`, `google` y `azure`.
Cada sección indica la configuración con los permisos mínimos, los ajustes
y los límites dentro de los cuales mantener `maxEntries`.

### Cloudflare {#cloudflare}

Una **lista de IP** a nivel de cuenta, utilizada por una **regla
personalizada WAF** en cada zona que deba descartar a los clientes.

1. Crea una lista personalizada de tipo IP en la cuenta (Manage Account >
   Configurations > Lists), por ejemplo `shieldon_bans`. No la uses para
   nada más: la sincronización elimina todo lo que no haya puesto allí.
2. Añade una regla personalizada WAF a la zona, expresión
   `ip.src in $shieldon_bans`, acción Block
   ([usar listas en expresiones](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Crea un token de API con el único permiso **Account Filter Lists Edit**
   para esa cuenta
   ([permisos de los endpoints de elementos](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Configura `cloudflare_api_token`, `cloudflare_account_id` y
   `cloudflare_list_id` (32 caracteres hexadecimales cada uno para los
   identificadores; el id de la lista está en la URL de la lista en el
   panel, o en `GET /accounts/{account_id}/rules/lists`).

Límites ([listas personalizadas](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[disponibilidad](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- Una lista de IP acepta direcciones IPv4 y rangos de /8 a /32, y
  direcciones IPv6 y rangos de /12 a /128; los más amplios se rechazan.
- Elementos de lista en todas las listas personalizadas: 10.000 en Free,
  Pro y Business, 500.000 en Enterprise; una lista personalizada en Free.
  Fija `maxEntries` por debajo del límite de tu plan menos lo que contengan
  otras listas.
- Como máximo 1.000.000 de cambios de elementos, y como máximo 30.000
  peticiones de API que modifiquen elementos, en 12 horas. Cada lote es
  una petición, así que mantén grande el tamaño de lote: con el valor por
  defecto de 1000 y una ejecución cada cinco minutos ninguno de los límites
  queda cerca.
- Cloudflare no documenta ningún máximo de elementos por petición; el
  tamaño de lote (`batchSize` de `CloudflareIpList`, 1000 por defecto, como
  máximo 10.000) es una elección del propio controlador.

### AWS WAF {#aws-waf}

Dos **IP sets**, uno `IPV4` y otro `IPV6` (un IP set almacena una sola
versión de dirección), cada uno referenciado por una instrucción de
referencia a IP set en una regla Block de la web ACL. Un único controlador
mantiene ambos; dale solo un conjunto y los bloqueos de la otra versión se
excluyen como no compatibles.

1. Crea los IP sets en la región de la web ACL (para CloudFront, ámbito
   `CLOUDFRONT` en `us-east-1`), por ejemplo `shieldon-v4` (IPv4) y
   `shieldon-v6` (IPv6), vacíos. No los uses para nada más.
2. Añade una regla a la web ACL: coincidencia «IP set» sobre cada
   conjunto, acción Block (o una regla con una instrucción OR sobre ambos).
3. Crea una identidad de IAM para la sincronización con únicamente esta
   política (los dos ARN están en la página de cada IP set):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["wafv2:GetIPSet", "wafv2:UpdateIPSet"],
         "Resource": [
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v4/a1b2c3d4-...",
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v6/a1b2c3d4-..."
         ]
       }
     ]
   }
   ```

   Con `aws_scope` `CLOUDFRONT` los conjuntos son globales, por lo que sus
   ARN dicen
   `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([acciones, recursos y claves de condición para AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Configura `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` con `aws_ipv4_set_id`, `aws_ipv6_set_name` con
   `aws_ipv6_set_id` y `aws_scope` (`REGIONAL`, por defecto, o
   `CLOUDFRONT`). Con credenciales temporales, también
   `aws_session_token`; caducan, así que lo que ejecute la sincronización
   debe renovarlas.

Se admiten las regiones comerciales y GovCloud (`us-gov-*`)
([endpoints de AWS WAF](https://docs.aws.amazon.com/general/latest/gr/waf.html));
las regiones de China (`cn-*`) y aisladas (`*-iso*-*`) se rechazan como
error del ajuste `aws_region`. Las direcciones salen en notación CIDR
(`192.0.2.44/32`).

Límites ([cuotas de AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10.000 direcciones en notación CIDR por IP set (fijo; el controlador
rechaza escribir más, así que mantén `maxEntries` dentro de 10.000 por
versión); 100 IP sets por cuenta y región por defecto; una llamada por
segundo a una acción Update y cinco por segundo a una acción Get, por
cuenta y región, límites dentro de los cuales el tamaño de lote de 10.000
(el valor por defecto y el máximo) mantiene holgadamente cada ejecución.

### Google Cloud Armor {#google-cloud-armor}

Una regla de política de seguridad de Cloud Armor solo admite diez rangos
([cuotas](https://docs.cloud.google.com/armor/quotas)), por lo que los
bloqueos van a **grupos de direcciones** de Network Security referenciados
por una regla de denegación. Un grupo es IPv4 o IPv6, fijado al crearlo,
igual que su capacidad
([resumen](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
por lo que el controlador mantiene dos, uno por versión (cualquiera de los
dos puede omitirse). Los grupos de direcciones requieren **Cloud Armor
Enterprise** y funcionan únicamente con políticas de seguridad de backend
globales. El controlador inicia sesión con la clave de la cuenta de
servicio mediante `node:crypto`.

Configuración ([configurar grupos de direcciones](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Habilita la API de Network Security (`networksecurity.googleapis.com`).
2. Crea los grupos, por ejemplo:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Añade una regla de denegación a la política de seguridad de backend,
   expresión
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Crea una cuenta de servicio y una clave JSON para ella, y concédele, en
   el proyecto, un rol personalizado únicamente con
   `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update` y
   `networksecurity.operations.get` (los permisos que citan las
   referencias de
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   y [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems),
   además de leer las operaciones que inician). El rol predefinido Compute
   Network Admin también funciona, pero concede mucho más.
5. Configura `google_credentials` (la propia clave JSON, o la ruta del
   archivo que la contiene, legible solo por la sincronización),
   `google_ipv4_group` y/o `google_ipv6_group`, y opcionalmente
   `google_project_id` (por defecto, el `project_id` de la clave) y
   `google_location` (`global`).

Límites ([cuotas](https://docs.cloud.google.com/armor/quotas)): un grupo
admite hasta la capacidad fijada al crearlo, como máximo 150.000 rangos
IPv4 o 50.000 IPv6; una llamada modifica como máximo 50.000 rangos IPv4 o
20.000 IPv6, por lo que el tamaño de lote (1000 por defecto) es como máximo
20.000. La capacidad de todos los grupos de ámbito de proyecto también
cuenta frente a una cuota por proyecto y por organización, en la que un
rango IPv6 cuenta por tres. Mantén `maxEntries` dentro de la capacidad de
los grupos; por encima de ella Google rechaza el cambio y el resultado así
lo indica.

### Azure WAF {#azure-waf}

Reglas personalizadas con una condición `IPMatch` en una política WAF de
**Front Door** o de **Application Gateway**. El controlador gestiona las
reglas llamadas `{prefix}1`, `{prefix}2`, ... (`ShieldonBans1`, ... por
defecto) con las prioridades desde `azure_first_priority` en adelante (de
90 a 99 por defecto), y deja cualquier otra regla y ajuste de la política
tal como los lee. Una regla admite como máximo 600 rangos, por lo que los
bloqueos se reparten en tantas reglas como necesiten, hasta
`azure_max_rules` (10 por defecto).

1. Crea (o elige) la política WAF asociada al endpoint de Front Door o al
   Application Gateway. Mantén libres las prioridades de
   `azure_first_priority` a `azure_first_priority + azure_max_rules - 1`:
   la sincronización se niega a ejecutarse mientras otra regla ocupe una.
2. Registra una aplicación en Entra ID, crea un secreto de cliente para
   ella y concede a su entidad de servicio, únicamente sobre la política,
   un rol personalizado con:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     y `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     y `/write`
     ([permisos de red](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Configura `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, por defecto, o
   `application_gateway`), y opcionalmente `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable` y `azure_ipv6` (más abajo).

La dirección que compara una regla:

- Front Door tiene `SocketAddr`, la dirección que se conectó a Front Door,
  y `RemoteAddr`, la dirección original del cliente, normalmente procedente
  de `X-Forwarded-For`, que el cliente puede escribir
  ([reglas de restricción de IP](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  El controlador usa `SocketAddr` por defecto, una dirección que un
  cliente bloqueado no puede cambiar. `azure_match_variable` debe
  coincidir con la cabecera de la que Shieldon lee la IP del cliente: con
  `SocketAddr`, lee `X-Azure-SocketIP`, nunca `X-Azure-ClientIP`, o de lo
  contrario Shieldon bloqueará una dirección escrita por el cliente y la
  regla perimetral comparará otra. `TrustedEdge.Azure` lee
  `X-Azure-SocketIP`. Establece `RemoteAddr` solo cuando haya un proxy de
  confianza delante de Front Door y Shieldon lea la dirección que este
  reenvía.
- Las reglas de Application Gateway comparan `RemoteAddr`, la dirección de
  la conexión, y su `IPMatch` solo admite IPv4
  ([reglas personalizadas](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  los bloqueos IPv6 se excluyen como no compatibles.
- La documentación de Front Door no indica si `IPMatch` admite IPv6, por lo
  que allí también se excluyen los bloqueos IPv6 salvo que se active
  `azure_ipv6`; pruébalo en tu política antes de activarlo, ya que una
  escritura rechazada también detiene los bloqueos IPv4.

Límites ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 reglas personalizadas por política en ambos, compartidas con tus
propias reglas; 600 rangos IP por regla personalizada (Front Door clásico)
o por condición de coincidencia (Front Door Standard y Premium); 540 rangos
IP por condición de coincidencia en Application Gateway, 600 con CRS 3.2 o
DRS. `azure_values_per_rule` es 600 en Front Door y 540 en Application
Gateway por defecto (como máximo 600), y las prioridades de Application
Gateway van de 1 a 100. El controlador rechaza escribir más de
`azure_max_rules × azure_values_per_rule` entradas (6.000 o 5.400 por
defecto); mantén `maxEntries` dentro de ese límite.

## La IP real del cliente detrás de un servicio perimetral {#the-real-client-ip-behind-an-edge}

Detrás de un servicio perimetral, la conexión procede de ese servicio:
cada bloqueo recaería sobre su dirección. Construye los visitantes con
`VisitorFactory.forEdge(edge, { proxies: [...] })` y pásalo al middleware
como `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Shieldon lee entonces la dirección del cliente desde la cabecera del
servicio perimetral, únicamente cuando la conexión procede de los rangos
que ese servicio publica (o de los `proxies` que enumeres), recorriendo
`X-Forwarded-For` desde la derecha. Un solo servicio perimetral a la vez:
cada uno envía cabeceras distintas.

| Servicio perimetral      | Cabecera                                                              | Rangos de confianza                                                            | Fuentes                                                                                                                                                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                                    | Los rangos IP de Cloudflare                                                    | [Cabeceras HTTP](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [API de lista de IP](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                                       |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                                     | Los servidores orientados al origen de CloudFront (`CLOUDFRONT_ORIGIN_FACING`) | [Comportamiento de origen personalizado](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [sintaxis de ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                             |
| `TrustedEdge.Google`     | `X-Forwarded-For`, menos la dirección propia del balanceador de carga | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`                        | [Balanceador de carga de aplicaciones externo](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                                 |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                                    | La etiqueta de servicio `AzureFrontDoor.Backend`                               | [Cabeceras de Front Door](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [seguridad del origen](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [descarga de etiquetas de servicio](https://www.microsoft.com/download/details.aspx?id=56519) |

- El balanceador de carga de Google añade `client, load-balancer` a
  `X-Forwarded-For`, de modo que la factoría salta una entrada tras cada
  salto procedente de los rangos de Google, y solo entonces; un proxy
  inverso propio delante de Node.js no desplaza al cliente.
- `X-Azure-SocketIP` es la dirección que comparan las reglas `SocketAddr`
  de Front Door; `X-Azure-ClientIP`, modificable por el cliente, nunca se
  lee.
- Un Application Load Balancer de AWS no tiene rangos publicados: añade
  sus subredes a `proxies`. Detrás de CloudFront y un ALB, la factoría
  confía en ambos.
- Los rangos se distribuyen con Shieldon, junto con su fecha de
  publicación. Google documenta sus rangos solo en texto, por lo que
  cambian con una nueva versión de Shieldon; los de Cloudflare y AWS
  pueden actualizarse (más abajo).

Para usar rangos más recientes que los incluidos, obtén la lista del
proveedor desde una tarea programada, semanalmente, en cada servidor (o en
un directorio que compartan), y cárgala cuando arranque el servidor:

```ts
import { EdgeRanges, TrustedEdge, VisitorFactory } from 'shieldon';

const directory = '/var/lib/myapp/edge-ranges';

// Weekly, from a scheduled job:
const source = EdgeRanges.SOURCES[TrustedEdge.Cloudflare] ?? '';
const ranges = EdgeRanges.parse(TrustedEdge.Cloudflare, await (await fetch(source)).text());
await EdgeRanges.write(TrustedEdge.Cloudflare, ranges, new Date().toISOString().slice(0, 10), source, directory);

// At start-up: the refreshed file when it can be read, the shipped ranges otherwise.
const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare, {
  ranges: await EdgeRanges.load(TrustedEdge.Cloudflare, directory),
});
```

El archivo de Azure cambia de ubicación cada semana, así que descárgalo a
mano desde `EdgeRanges.AZURE_DOWNLOAD` y pasa su contenido a `parse()`.
`EdgeRanges.toArray()` y `fromArray()` guardan los rangos en un almacén
propio en lugar de en archivos.

Esto cubre únicamente el `Visitor` propio de Shieldon: `trust proxy` y
`req.ip` de Express no se modifican, así que configúralos también para el
resto de la aplicación. Con un balanceador de carga entre la capa
perimetral y Node.js, consulta
[Ejecución en varios servidores](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## Consulta también {#see-also}

- [Bloqueo con fail2ban](fail2ban.md): bloqueo en un único servidor al
  que se llega directamente, sin capa perimetral.
- [Configuración](configuration.md#run-time-settings): la configuración de
  la capa perimetral como ajustes en tiempo de ejecución, con sus
  credenciales selladas.
