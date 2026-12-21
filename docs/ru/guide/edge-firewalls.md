# Периферийные файрволы

[Вся документация](README.md)

Shieldon решает, кто заблокирован; периферийный файрвол (Cloudflare, AWS WAF,
Google Cloud Armor, Azure WAF) может отбрасывать этих клиентов ещё до того,
как они достигнут сервера. На этой странице описано, что отправляется на
периферию и что не отправляется никогда, как настроить синхронизацию,
параметры и ограничения каждого провайдера, а также определение реального
адреса клиента за периферией.

- [Что отправляется на периферию](#what-is-pushed)
- [Что никогда не отправляется](#what-is-never-pushed)
- [Как работает синхронизация](#how-the-sync-works)
- [Настройка](#setting-it-up)
- [Провайдеры](#providers)
- [Реальный IP клиента за периферией](#the-real-client-ip-behind-an-edge)

## Что отправляется на периферию {#what-is-pushed}

- **Постоянные и ручные блокировки**: каждая ручная блокировка (со сроком
  действия или без него), временные блокировки, эскалированные в постоянные, и
  бессрочные блокировки, запрошенные этапом ([honeypot](honeypot.md)
  или [запросами сканеров](scanner-probes.md)). Блокировка со сроком действия,
  запрошенная этапом, не отправляется: она создавала бы лишнюю ротацию
  периферийного списка и могла бы вытеснить ручные блокировки за пределы лимита.
- **Временные блокировки остаются в приложении.** Файрвол отправляет таких
  посетителей на проверку, а решение CAPTCHA снимает блокировку, чего клиент,
  отброшенный на периферии, сделать никогда бы не смог.
- **Сначала ручные блокировки, затем самые свежие, в пределах лимита**
  (`maxEntries`, 1 000), чтобы автоматические блокировки никогда не вытесняли
  ручную блокировку. Более старые блокировки сверх лимита остаются у файрвола,
  который по-прежнему их отклоняет. Задавайте лимит в пределах ограничений
  провайдера (см. каждого [провайдера](#providers)).

`DesiredBlocklist.pushes(rule)` выполняет именно эту проверку для одного
сохранённого правила.

## Что никогда не отправляется {#what-is-never-pushed}

Запись никогда не отправляется, если у неё есть хотя бы один общий адрес с:

- диапазоном специального назначения: частные адреса, loopback, link-local,
  CGNAT, адреса для документации и тестирования производительности, multicast
  и зарезервированное пространство;
- `neverBlock`: перечисленные вами адреса и диапазоны, например собственные
  адреса сервера, его балансировщиков нагрузки и офиса;
- `allowed`: список разрешённых IP, который использует ваш `IpRule`;
- поисковым роботом, проверенным `TrustedBotRule`, если вы передаёте
  `isTrustedBot`.

## Как работает синхронизация {#how-the-sync-works}

При каждом запуске синхронизация читает список провайдера, сравнивает его с
блокировками, которые должны там быть, и применяет разницу, поэтому снятые и
истёкшие блокировки уходят из списка, а неудачный запуск, сбой у провайдера
или ручная правка исправляются следующим запуском. Shieldon удаляет всё, что
добавил не он, поэтому **выделите Shieldon отдельный список**, блокируемый
одним правилом WAF. Недоступный провайдер никогда не замедляет запрос: ничего
из этого не выполняется на пути обработки запроса. Облачный SDK не нужен:
драйверы обращаются к REST API провайдеров через глобальный `fetch`.

## Настройка {#setting-it-up}

Запускайте синхронизацию из cron, например каждые пять минут, с той же
конфигурацией и тем же хранилищем правил, что и у вашего сервера:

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

- Ключи параметров остальных провайдеров устроены так же — `aws_*`,
  `google_*` и `azure_*` — и перечислены в разделе [Провайдеры](#providers).
  Провайдер, все параметры которого пусты, молча пропускается; провайдер,
  параметры которого заданы, но некорректны или неполны, пропускается с
  сообщением (в стандартный поток ошибок или в третий аргумент
  `fromSettings()`, колбэк `report`), где указан проблемный параметр, а
  остальные провайдеры всё равно синхронизируются.
- Сначала запустите с `--dry-run`: так проверяются учётные данные и права
  доступа и показывается, что изменила бы синхронизация, ничего не меняя.
- `run()` никогда не отклоняется: результат каждого провайдера сообщает, что
  изменилось, а при неудаче — почему, со скрытыми учётными данными.
- Запускайте одну синхронизацию одновременно на каждый список: с одного
  сервера или под собственной блокировкой.
- `SyncEdge` запускает синхронизацию и сохраняет сведения о каждом запуске в
  `EdgeStateRepository` (`SqlEdgeStateRepository`) — для вашей собственной
  панели мониторинга. `KeepOffEdge` добавляет адреса в настройку времени
  выполнения `edge.never_block`, чтобы следующая синхронизация их удалила.
- Передайте `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` в
  `EdgeSafety`, чтобы поисковые роботы, проверенные вашим `TrustedBotRule`,
  тоже не попадали в список.

## Провайдеры {#providers}

Имена провайдеров: `cloudflare`, `aws`, `google` и `azure`. В каждом разделе
описаны настройка с минимальными правами, параметры и ограничения, в пределах
которых нужно держать `maxEntries`.

### Cloudflare {#cloudflare}

Один **IP-список** уровня аккаунта, используемый одним **пользовательским
правилом WAF** в каждой зоне, где нужно отбрасывать клиентов.

1. Создайте в аккаунте пользовательский список типа IP (Manage Account >
   Configurations > Lists), например `shieldon_bans`. Не используйте его ни
   для чего другого: синхронизация удаляет всё, что добавила не она.
2. Добавьте в зону пользовательское правило WAF с выражением
   `ip.src in $shieldon_bans` и действием Block
   ([использование списков в выражениях](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Создайте API-токен с единственным правом **Account Filter Lists Edit**
   для этого аккаунта
   ([права эндпоинтов items](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Задайте `cloudflare_api_token`, `cloudflare_account_id` и
   `cloudflare_list_id` (по 32 шестнадцатеричных символа для каждого id; id
   списка есть в URL списка в панели управления или в ответе
   `GET /accounts/{account_id}/rules/lists`).

Ограничения ([пользовательские списки](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[доступность](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- IP-список принимает адреса и диапазоны IPv4 от /8 до /32 и адреса и
  диапазоны IPv6 от /12 до /128; более широкие отклоняются.
- Элементы во всех пользовательских списках вместе: 10 000 на тарифах Free,
  Pro и Business, 500 000 на Enterprise; на Free — один пользовательский
  список. Задайте `maxEntries` ниже лимита вашего тарифа за вычетом того, что
  занимают другие списки.
- Не более 1 000 000 изменений элементов и не более 30 000 API-запросов,
  изменяющих элементы, за 12 часов. Каждый пакет — один запрос, поэтому
  держите размер пакета большим: при значении по умолчанию 1000 и запуске
  каждые пять минут ни один из лимитов даже близко не достигается.
- Cloudflare не документирует максимальное число элементов в запросе; размер
  пакета (`batchSize` у `CloudflareIpList`, по умолчанию 1000, не более
  10 000) — выбор самого драйвера.

### AWS WAF {#aws-waf}

Два **IP set**, один `IPV4` и один `IPV6` (IP set содержит адреса только
одной версии), на каждый из которых ссылается оператор IP set reference в
правиле Block в web ACL. Один драйвер ведёт оба; если передать ему только
один набор, блокировки другой версии пропускаются как неподдерживаемые.

1. Создайте IP set в регионе web ACL (для CloudFront — с областью
   `CLOUDFRONT` в `us-east-1`), например `shieldon-v4` (IPv4) и
   `shieldon-v6` (IPv6), пустые. Не используйте их ни для чего другого.
2. Добавьте в web ACL правило: сопоставление «IP set» для каждого набора,
   действие Block (или одно правило с оператором OR по обоим).
3. Создайте для синхронизации IAM-идентичность только с этой политикой (оба
   ARN указаны на странице каждого IP set):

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

   При `aws_scope` `CLOUDFRONT` наборы глобальные, поэтому их ARN имеют вид
   `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([действия, ресурсы и ключи условий для AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Задайте `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` вместе с `aws_ipv4_set_id`, `aws_ipv6_set_name` вместе
   с `aws_ipv6_set_id` и `aws_scope` (`REGIONAL`, по умолчанию, или
   `CLOUDFRONT`). При временных учётных данных также задайте
   `aws_session_token`; они истекают, поэтому то, что запускает
   синхронизацию, должно их обновлять.

Поддерживаются коммерческие регионы и регионы GovCloud (`us-gov-*`)
([эндпоинты AWS WAF](https://docs.aws.amazon.com/general/latest/gr/waf.html));
регионы Китая (`cn-*`) и изолированные регионы (`*-iso*-*`) отклоняются как
ошибка параметра `aws_region`. Адреса отправляются в нотации CIDR
(`192.0.2.44/32`).

Ограничения ([квоты AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10 000 адресов в нотации CIDR на IP set (фиксированный лимит; драйвер
отказывается записывать больше, поэтому держите `maxEntries` в пределах
10 000 на версию); по умолчанию 100 IP set на аккаунт и регион; один вызов в
секунду к действию Update и пять в секунду к действию Get на аккаунт и
регион — размер пакета 10 000 (значение по умолчанию и максимум) оставляет
запуск далеко в этих пределах.

### Google Cloud Armor {#google-cloud-armor}

Правило политики безопасности Cloud Armor вмещает всего десять диапазонов
([квоты](https://docs.cloud.google.com/armor/quotas)), поэтому блокировки
попадают в **address groups** Network Security, на которые ссылается одно
запрещающее правило. Группа бывает IPv4 или IPv6, и это задаётся при
создании, как и её ёмкость
([обзор](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
поэтому драйвер ведёт две группы, по одной на версию (любую из них можно не
задавать). Для address groups нужен **Cloud Armor Enterprise**, и они работают
только с глобальными политиками безопасности бэкенда. Драйвер входит с ключом
сервисного аккаунта через `node:crypto`.

Настройка ([настройка address groups](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Включите Network Security API (`networksecurity.googleapis.com`).
2. Создайте группы, например:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Добавьте в политику безопасности бэкенда запрещающее правило с выражением
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Создайте сервисный аккаунт и JSON-ключ для него и выдайте ему на уровне
   проекта пользовательскую роль только с `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update` и
   `networksecurity.operations.get` (права, которые указаны в справочниках
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   и [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems),
   а также чтение запускаемых ими операций). Предопределённая роль Compute
   Network Admin тоже подходит, но даёт гораздо больше прав.
5. Задайте `google_credentials` (сам JSON-ключ или путь к файлу с ним,
   доступному для чтения только синхронизации), `google_ipv4_group` и/или
   `google_ipv6_group` и, при необходимости, `google_project_id` (по
   умолчанию — `project_id` из ключа) и `google_location` (`global`).

Ограничения ([квоты](https://docs.cloud.google.com/armor/quotas)): группа
вмещает не больше ёмкости, заданной при её создании, — максимум 150 000
диапазонов IPv4 или 50 000 диапазонов IPv6; один вызов изменяет не более
50 000 диапазонов IPv4 или 20 000 диапазонов IPv6, поэтому размер пакета (по
умолчанию 1000) не превышает 20 000. Ёмкость всех групп уровня проекта также
учитывается в квоте на проект и на организацию, причём диапазон IPv6
считается трижды. Держите `maxEntries` в пределах ёмкости групп; сверх неё
Google отклоняет изменение, и результат сообщает об этом.

### Azure WAF {#azure-waf}

Пользовательские правила с условием `IPMatch` в политике WAF **Front Door**
или **Application Gateway**. Драйвер владеет правилами с именами
`{prefix}1`, `{prefix}2`, ... (по умолчанию `ShieldonBans1`, ...) с
приоритетами начиная с `azure_first_priority` (по умолчанию от 90 до 99) и
оставляет все остальные правила и параметры политики такими, какими их
прочитал. Одно правило вмещает не более 600 диапазонов, поэтому блокировки
распределяются по стольким правилам, сколько нужно, вплоть до
`azure_max_rules` (по умолчанию 10).

1. Создайте (или выберите) политику WAF, связанную с эндпоинтом Front Door
   или с Application Gateway. Оставьте свободными приоритеты от
   `azure_first_priority` до `azure_first_priority + azure_max_rules - 1`:
   синхронизация отказывается запускаться, пока какой-либо из них занят
   другим правилом.
2. Зарегистрируйте приложение в Entra ID, создайте для него секрет клиента и
   выдайте его субъекту-службе, только на эту политику, пользовательскую роль
   с правами:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     и `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     и `/write`
     ([сетевые разрешения](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Задайте `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, по умолчанию, или
   `application_gateway`) и, при необходимости, `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable` и `azure_ipv6` (см. ниже).

Адрес, который сравнивает правило:

- У Front Door есть `SocketAddr` — адрес, подключившийся к Front Door, — и
  `RemoteAddr` — исходный адрес клиента, обычно из `X-Forwarded-For`,
  который клиент может записать сам
  ([правила ограничения по IP](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  По умолчанию драйвер использует `SocketAddr`, который заблокированный клиент
  изменить не может. `azure_match_variable` должен соответствовать
  заголовку, из которого Shieldon читает IP клиента: при `SocketAddr` читайте
  `X-Azure-SocketIP`, но никогда `X-Azure-ClientIP`, иначе Shieldon
  заблокирует адрес, записанный клиентом, а периферийное правило будет
  сравнивать другой. `TrustedEdge.Azure` читает `X-Azure-SocketIP`.
  Задавайте `RemoteAddr`, только если перед Front Door стоит доверенный
  прокси и Shieldon читает пересылаемый им адрес.
- Правила Application Gateway сравнивают `RemoteAddr`, адрес соединения, а
  его `IPMatch` принимает только IPv4
  ([пользовательские правила](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  блокировки IPv6 пропускаются как неподдерживаемые.
- В справочниках Front Door не сказано, принимает ли `IPMatch` IPv6, поэтому
  блокировки IPv6 пропускаются и там, если не задан `azure_ipv6`; проверьте
  это на своей политике, прежде чем задавать параметр, поскольку отклонённая
  запись останавливает и блокировки IPv4.

Ограничения ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 пользовательских правил на политику в обоих случаях, вместе с вашими
собственными правилами; 600 диапазонов IP на пользовательское правило (Front
Door classic) или на условие сопоставления (Front Door Standard и Premium);
540 диапазонов IP на условие сопоставления в Application Gateway, 600 с CRS
3.2 или DRS. `azure_values_per_rule` по умолчанию равен 600 для Front Door и
540 для Application Gateway (максимум 600), а приоритеты Application Gateway
лежат в диапазоне от 1 до 100. Драйвер отказывается записывать больше
`azure_max_rules × azure_values_per_rule` записей (по умолчанию 6 000 или
5 400); держите `maxEntries` в этих пределах.

## Реальный IP клиента за периферией {#the-real-client-ip-behind-an-edge}

За периферией соединение приходит от периферии: каждая блокировка
приходилась бы на адрес периферии. Создавайте посетителей через
`VisitorFactory.forEdge(edge, { proxies: [...] })` и передавайте результат в
middleware в параметре `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Тогда Shieldon читает адрес клиента из заголовка периферии, только когда
соединение приходит из опубликованных диапазонов периферии (или из
перечисленных вами `proxies`), проходя `X-Forwarded-For` справа налево. Одна
периферия за раз: разные периферии отправляют разные заголовки.

| Периферия                | Заголовок                                                | Доверенные диапазоны                                                    | Источники                                                                                                                                                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                       | Диапазоны IP Cloudflare                                                 | [HTTP-заголовки](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [API списка IP](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                                  |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                        | Серверы CloudFront, обращённые к источнику (`CLOUDFRONT_ORIGIN_FACING`) | [Поведение пользовательского источника](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [синтаксис ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                      |
| `TrustedEdge.Google`     | `X-Forwarded-For` без собственного адреса балансировщика | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`                 | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                                 |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                       | сервисный тег `AzureFrontDoor.Backend`                                  | [Заголовки Front Door](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [безопасность источника](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [загрузка сервисных тегов](https://www.microsoft.com/download/details.aspx?id=56519) |

- Балансировщик нагрузки Google дописывает `client, load-balancer` в
  `X-Forwarded-For`, поэтому фабрика пропускает одну запись после каждого
  перехода из диапазонов Google, и только в этом случае; ваш собственный
  обратный прокси перед Node.js не сдвигает адрес клиента.
- `X-Azure-SocketIP` — это адрес, который сравнивают правила `SocketAddr`
  Front Door; записываемый клиентом `X-Azure-ClientIP` никогда не читается.
- У AWS Application Load Balancer нет опубликованных диапазонов: добавьте
  его подсети в `proxies`. За CloudFront и ALB фабрика доверяет обоим.
- Диапазоны поставляются вместе с Shieldon с датой их публикации. Google
  описывает свои диапазоны только текстом, поэтому они меняются с релизом
  Shieldon; диапазоны Cloudflare и AWS можно обновлять (см. ниже).

Чтобы использовать более свежие диапазоны, чем поставляемые, загружайте
список провайдера из запланированной задачи раз в неделю на каждом сервере
(или в общий для них каталог) и подгружайте его при запуске сервера:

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

Файл Azure каждую неделю меняет адрес, поэтому скачивайте его вручную с
`EdgeRanges.AZURE_DOWNLOAD` и передавайте его содержимое в `parse()`.
`EdgeRanges.toArray()` и `fromArray()` позволяют хранить диапазоны в
собственном хранилище вместо файлов.

Это касается только собственного `Visitor` Shieldon: `trust proxy` и `req.ip`
в Express остаются нетронутыми, поэтому настройте их тоже для остальной части
приложения. Если между периферией и Node.js стоит балансировщик нагрузки, см.
[Работа на нескольких серверах](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## См. также {#see-also}

- [fail2ban](fail2ban.md): блокировка на одиночном сервере, к которому
  обращаются напрямую, без периферии.
- [Конфигурация](configuration.md#run-time-settings): настройка периферии
  как настройки времени выполнения, с зашифрованными учётными данными.
