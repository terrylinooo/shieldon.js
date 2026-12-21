# Uç güvenlik duvarları

[Tüm dokümantasyon](README.md)

Kimin yasaklanacağına Shieldon karar verir; bir uç güvenlik duvarı
(Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) ise bu istemcileri
daha sunucuya ulaşmadan düşürebilir. Bu sayfada nelerin gönderildiği ve
nelerin hiçbir zaman gönderilmediği, senkronizasyonun kurulumu, her
sağlayıcının kurulumu ile sınırları ve bir uç arkasında istemcinin gerçek
adresinin nasıl okunacağı ele alınmaktadır.

- [Gönderilenler](#what-is-pushed)
- [Hiçbir zaman gönderilmeyenler](#what-is-never-pushed)
- [Senkronizasyon nasıl çalışır](#how-the-sync-works)
- [Kurulum](#setting-it-up)
- [Sağlayıcılar](#providers)
- [Bir uç arkasındaki gerçek istemci IP adresi](#the-real-client-ip-behind-an-edge)

## Gönderilenler {#what-is-pushed}

- **Kalıcı yasaklamalar ve manuel yasaklamalar**: her manuel yasaklama
  (süreli veya süresiz), kalıcı hâle yükseltilmiş geçici yasaklamalar ve
  bir aşamanın süresiz olarak istediği yasaklamalar ([honeypot](honeypot.md)
  ve [tarayıcı yoklamaları](scanner-probes.md) gibi). Bir aşamanın son
  kullanma süresiyle istediği bir yasaklama gönderilmez: uç listede sürekli
  değişikliğe yol açar ve manuel yasaklamaları üst sınırın dışına itebilir.
- **Geçici yasaklamalar uygulamada kalır.** Güvenlik duvarı bu
  ziyaretçileri doğrulamaya tabi tutar ve CAPTCHA'yı çözmek yasaklamayı kaldırır;
  uçta düşürülen bir istemci bunu hiçbir zaman yapamaz.
- **Önce manuel yasaklamalar, ardından en yeniler, üst sınıra kadar**
  (`maxEntries`, 1.000); böylece otomatik yasaklamalar hiçbir zaman manuel
  bir yasaklamanın yerini almaz. Üst sınırın dışında kalan daha eski
  yasaklamalar güvenlik duvarında kalır ve güvenlik duvarı onları
  reddetmeye devam eder. Üst sınırı sağlayıcının limiti içinde tutun (her
  bir [sağlayıcıya](#providers) bakın).

`DesiredBlocklist.pushes(rule)`, kayıtlı tek bir kural için bu testi yapar.

## Hiçbir zaman gönderilmeyenler {#what-is-never-pushed}

Bir kayıt, aşağıdakilerden herhangi biriyle ortak bir adrese sahipse hiçbir
zaman gönderilmez:

- özel amaçlı bir aralık: özel (private), geri döngü (loopback),
  bağlantı-yerel (link-local), CGNAT, dokümantasyon, kıyaslama
  (benchmarking), çoklu yayın (multicast) ve ayrılmış alan;
- `neverBlock`: sunucunun kendi adresleri, yük dengeleyicileri ve ofis gibi
  sizin listelediğiniz adresler ve aralıklar;
- `allowed`: `IpRule` kuralınızın kullandığı IP izin listesi;
- `isTrustedBot` verdiğinizde, `TrustedBotRule` tarafından doğrulanan bir
  tarayıcı (crawler).

## Senkronizasyon nasıl çalışır {#how-the-sync-works}

Her çalıştırmada sağlayıcının listesi okunur, orada olması gereken
yasaklamalarla karşılaştırılır ve aradaki fark uygulanır; böylece
kaldırılan ve süresi dolan yasaklamalar listeden çıkar ve başarısız bir
çalıştırma, sağlayıcıdaki bir kesinti veya elle yapılan bir değişiklik bir
sonraki çalıştırmada düzeltilir. Shieldon kendi koymadığı her kaydı siler,
bu nedenle **Shieldon'a kendi başına ait bir liste verin** ve bunu tek bir
WAF kuralıyla engelleyin. Çökmüş bir sağlayıcı hiçbir zaman bir isteği
yavaşlatmaz: buradaki hiçbir işlem istek yolu üzerinde çalışmaz. Hiçbir
bulut SDK'sına gerek yoktur: sürücüler, sağlayıcıların REST API'lerini
global `fetch` üzerinden çağırır.

## Kurulum {#setting-it-up}

Senkronizasyonu cron'dan, örneğin beş dakikada bir, sunucunuzla aynı
yapılandırma ve kural deposuyla çalıştırın:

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

- Diğer sağlayıcıların ayar anahtarları aynı kalıbı izler (`aws_*`,
  `google_*` ve `azure_*`) ve [Sağlayıcılar](#providers) bölümünde
  listelenir. Ayarlarının tamamı boş olan bir sağlayıcı sessizce dışarıda
  bırakılır; ayarlanmış ama hatalı biçimlendirilmiş veya eksik olan bir
  sağlayıcı ise dışarıda bırakılır ve hatalı ayarın adıyla birlikte
  bildirilir (standart hataya ya da `fromSettings()` yönteminin üçüncü
  argümanı olan bir `report` geri çağrısına); diğerleri yine de
  senkronize olur.
- Önce `--dry-run` ile çalıştırın: hiçbir şeyi değiştirmeden kimlik
  bilgilerini ve izinleri doğrular, bir senkronizasyonun neyi
  değiştireceğini gösterir.
- `run()` hiçbir zaman reject olmaz: her sağlayıcının sonucu neyin
  değiştiğini ve başarısızlık durumunda nedenini, kimlik bilgileri
  gizlenmiş olarak söyler.
- Liste başına aynı anda tek bir senkronizasyon çalıştırın: tek bir
  sunucudan ya da kendi kilidinizin altında.
- `SyncEdge` senkronizasyonu çalıştırır ve kendi panonuz için her
  çalıştırmanın ne yaptığını bir `EdgeStateRepository`
  (`SqlEdgeStateRepository`) içinde tutar. `KeepOffEdge` adresleri
  `edge.never_block` çalışma zamanı ayarına ekler; böylece bir sonraki
  senkronizasyon onları kaldırır.
- `TrustedBotRule` kuralınızın doğruladığı tarayıcıları da listenin dışında
  tutmak için `EdgeSafety` nesnesine
  `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` verin.

## Sağlayıcılar {#providers}

Sağlayıcı adları `cloudflare`, `aws`, `google` ve `azure`'dur. Her bölüm en
az izinle yapılan kurulumu, ayarları ve `maxEntries` değerinin içinde
tutulması gereken sınırları verir.

### Cloudflare {#cloudflare}

Hesap düzeyinde tek bir **IP listesi**; istemcileri düşürmesi gereken her
zone'da tek bir **WAF özel kuralı** tarafından kullanılır.

1. Hesapta IP türünde özel bir liste oluşturun (Manage Account >
   Configurations > Lists), örneğin `shieldon_bans`. Onu başka hiçbir şey
   için kullanmayın: senkronizasyon kendi koymadığı her şeyi siler.
2. Zone'a `ip.src in $shieldon_bans` ifadeli ve Block eylemli bir WAF özel
   kuralı ekleyin
   ([ifadelerde liste kullanımı](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. O hesap için yalnızca **Account Filter Lists Edit** iznine sahip bir API
   belirteci oluşturun
   ([items uç noktalarının izinleri](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. `cloudflare_api_token`, `cloudflare_account_id` ve `cloudflare_list_id`
   değerlerini ayarlayın (kimlikler her biri 32 onaltılık karakterdir;
   liste kimliği paneldeki listenin URL'sinde bulunur veya
   `GET /accounts/{account_id}/rules/lists` ile alınır).

Sınırlar ([özel listeler](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[kullanılabilirlik](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- Bir IP listesi, IPv4 adreslerini ve /8 ile /32 arasındaki aralıkları,
  IPv6 adreslerini ve /12 ile /128 arasındaki aralıkları kabul eder; daha
  geniş olanlar reddedilir.
- Tüm özel listelerdeki toplam liste öğesi: Free, Pro ve Business
  planlarında 10.000, Enterprise planında 500.000; Free planında tek bir
  özel liste. `maxEntries` değerini, planınızın sınırından diğer listelerin
  tuttuğu öğeler çıkarıldıktan sonra kalanın altında ayarlayın.
- 12 saatte en fazla 1.000.000 öğe değişikliği ve öğeleri değiştiren en
  fazla 30.000 API isteği. Her toplu işlem tek bir istektir; bu yüzden
  toplu işlem boyutunu büyük tutun: varsayılan 1000 değeri ve beş dakikada
  bir çalıştırma ile iki sınıra da yaklaşılmaz.
- Cloudflare istek başına bir azami öğe sayısı belgelemez; toplu işlem
  boyutu (`CloudflareIpList` için `batchSize`, varsayılan olarak 1000, en
  fazla 10.000) sürücünün kendi tercihidir.

### AWS WAF {#aws-waf}

Biri `IPV4`, diğeri `IPV6` olmak üzere iki **IP kümesi** (bir IP kümesi tek
bir adres sürümü tutar); her biri, web ACL'deki bir Block kuralında bir IP
kümesi referans ifadesiyle referans verilir. Tek bir sürücü ikisini de
yönetir; ona yalnızca bir küme verirseniz diğer sürümün yasaklamaları
desteklenmediği için dışarıda bırakılır.

1. IP kümelerini web ACL'nin Region'ında boş olarak oluşturun (CloudFront
   için `us-east-1` içinde `CLOUDFRONT` kapsamı), örneğin `shieldon-v4`
   (IPv4) ve `shieldon-v6` (IPv6). Onları başka hiçbir şey için
   kullanmayın.
2. Web ACL'ye bir kural ekleyin: her küme için "IP set" eşleşmesi, Block
   eylemi (veya ikisini kapsayan bir OR ifadesiyle tek bir kural).
3. Senkronizasyon için yalnızca şu ilkeye sahip bir IAM kimliği oluşturun
   (iki ARN, her IP kümesinin sayfasında bulunur):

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

   `aws_scope` değeri `CLOUDFRONT` olduğunda kümeler globaldir; bu yüzden
   ARN'leri `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   biçimindedir
   ([AWS WAF V2 için eylemler, kaynaklar ve koşul anahtarları](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_id` ile birlikte `aws_ipv4_set_name`, `aws_ipv6_set_id` ile
   birlikte `aws_ipv6_set_name` ve `aws_scope` (`REGIONAL`, varsayılan, veya
   `CLOUDFRONT`) değerlerini ayarlayın. Geçici kimlik bilgileri
   kullanıyorsanız `aws_session_token` değerini de ayarlayın; bunların süresi
   dolar, bu yüzden senkronizasyonu çalıştıran şey onları yenilemelidir.

Ticari ve GovCloud (`us-gov-*`) Region'ları desteklenir
([AWS WAF uç noktaları](https://docs.aws.amazon.com/general/latest/gr/waf.html));
Çin (`cn-*`) ve yalıtılmış (`*-iso*-*`) Region'lar bir `aws_region` ayar
hatası olarak reddedilir. Adresler CIDR gösterimiyle gönderilir
(`192.0.2.44/32`).

Sınırlar ([AWS WAF kotaları](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
IP kümesi başına CIDR gösterimiyle 10.000 adres (sabittir; sürücü daha
fazlasını yazmayı reddeder, bu yüzden `maxEntries` değerini sürüm başına
10.000 içinde tutun); varsayılan olarak hesap ve Region başına 100 IP
kümesi; hesap ve Region başına bir Update eylemine saniyede bir çağrı ve
bir Get eylemine saniyede beş çağrı; 10.000'lik toplu işlem boyutu
(varsayılan ve azami değer) bir çalıştırmayı bu sınırların rahatça altında
tutar.

### Google Cloud Armor {#google-cloud-armor}

Bir Cloud Armor güvenlik ilkesi kuralı yalnızca on aralık tutar
([kotalar](https://docs.cloud.google.com/armor/quotas)); bu yüzden
yasaklamalar, tek bir deny kuralının referans verdiği Network Security
**adres gruplarına** gider. Bir grup IPv4 veya IPv6'dır ve bu, kapasitesi
gibi oluşturulurken sabitlenir
([genel bakış](https://docs.cloud.google.com/armor/docs/address-groups-overview));
bu yüzden sürücü her sürüm için bir tane olmak üzere iki grup tutar
(ikisinden biri dışarıda bırakılabilir). Adres grupları **Cloud Armor
Enterprise** gerektirir ve yalnızca global backend güvenlik ilkeleriyle
çalışır. Sürücü, hizmet hesabının anahtarıyla `node:crypto` üzerinden
oturum açar.

Kurulum ([adres gruplarını yapılandırma](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Network Security API'yi (`networksecurity.googleapis.com`) etkinleştirin.
2. Grupları oluşturun, örneğin:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Backend güvenlik ilkesine şu ifadeyle bir deny kuralı ekleyin:
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Bir hizmet hesabı ve onun için bir JSON anahtarı oluşturun ve projede bu
   hesaba yalnızca `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update` ve
   `networksecurity.operations.get` izinlerini içeren özel bir rol verin
   ([get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   ve [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems)
   referanslarının belirttiği izinler ve başlattıkları işlemleri okuma
   izni). Önceden tanımlanmış Compute Network Admin rolü de çalışır, ancak
   çok daha fazla yetki verir.
5. `google_credentials` (JSON anahtarının kendisi veya onu tutan, yalnızca
   senkronizasyonun okuyabileceği dosyanın yolu), `google_ipv4_group`
   ve/veya `google_ipv6_group` değerlerini ve isteğe bağlı olarak
   `google_project_id` (varsayılan olarak anahtarın `project_id` değeri) ile
   `google_location` (`global`) değerlerini ayarlayın.

Sınırlar ([kotalar](https://docs.cloud.google.com/armor/quotas)): bir grup,
oluşturulurken belirlenen kapasiteye kadar, en fazla 150.000 IPv4 veya
50.000 IPv6 aralığı tutar; tek bir çağrı en fazla 50.000 IPv4 veya 20.000
IPv6 aralığını değiştirir, bu yüzden toplu işlem boyutu (varsayılan olarak 1000) en fazla 20.000'dir. Proje kapsamındaki tüm grupların kapasitesi
ayrıca proje başına ve kuruluş başına bir kotadan düşülür; bir IPv6 aralığı
üç kez sayılır. `maxEntries` değerini grupların kapasitesi içinde tutun;
aşıldığında Google değişikliği reddeder ve sonuç bunu belirtir.

### Azure WAF {#azure-waf}

Bir **Front Door** veya **Application Gateway** WAF ilkesinde `IPMatch`
koşulu içeren özel kurallar. Sürücü, `azure_first_priority` değerinden
başlayan önceliklere (varsayılan olarak 90 ile 99 arası) sahip
`{prefix}1`, `{prefix}2`, ... (varsayılan olarak `ShieldonBans1`, ...)
adlı kuralların sahibidir ve ilkenin diğer tüm kurallarını ve ayarlarını
okuduğu gibi bırakır. Tek bir kural en fazla 600 aralık tutar; bu yüzden
yasaklamalar, `azure_max_rules` (varsayılan olarak 10) sınırına kadar,
ihtiyaç duyulan sayıda kurala bölünür.

1. Front Door uç noktasıyla veya Application Gateway ile ilişkili WAF
   ilkesini oluşturun (veya seçin). `azure_first_priority` ile
   `azure_first_priority + azure_max_rules - 1` arasındaki öncelikleri boş
   tutun: başka bir kural bunlardan birini tuttuğu sürece senkronizasyon
   çalışmayı reddeder.
2. Entra ID'de bir uygulama kaydedin, onun için bir istemci gizli anahtarı
   oluşturun ve hizmet sorumlusuna (service principal), yalnızca ilke
   üzerinde, şu izinleri içeren özel bir rol verin:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     ve `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     ve `/write`
     ([ağ izinleri](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, varsayılan, veya
   `application_gateway`) değerlerini ve isteğe bağlı olarak
   `azure_rule_prefix`, `azure_first_priority`, `azure_max_rules`,
   `azure_values_per_rule`, `azure_match_variable` ve `azure_ipv6`
   (aşağıda) değerlerini ayarlayın.

Bir kuralın karşılaştırdığı adres:

- Front Door'da `SocketAddr` (Front Door'a bağlanan adres) ve `RemoteAddr`
  (genellikle istemcinin yazabildiği `X-Forwarded-For` başlığından alınan
  özgün istemci adresi) bulunur
  ([IP kısıtlama kuralları](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  Sürücü varsayılan olarak yasaklanmış bir istemcinin değiştiremeyeceği
  `SocketAddr` değerini kullanır. `azure_match_variable`, Shieldon'un
  istemci IP adresini okuduğu başlıkla uyuşmalıdır: `SocketAddr` ile
  `X-Azure-SocketIP` başlığını okuyun, asla `X-Azure-ClientIP` başlığını
  değil; aksi hâlde Shieldon istemcinin yazdığı bir adresi yasaklar, uç
  kuralı ise başka bir adresi karşılaştırır. `TrustedEdge.Azure`,
  `X-Azure-SocketIP` başlığını okur. `RemoteAddr` değerini yalnızca Front
  Door'un önünde güvenilir bir proxy bulunduğunda ve Shieldon onun ilettiği
  adresi okuduğunda ayarlayın.
- Application Gateway kuralları bağlantının adresi olan `RemoteAddr`
  değerini karşılaştırır ve `IPMatch` yalnızca IPv4 kabul eder
  ([özel kurallar](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  IPv6 yasaklamaları desteklenmediği için dışarıda bırakılır.
- Front Door referansları `IPMatch` koşulunun IPv6 kabul edip etmediğini
  belirtmez; bu yüzden `azure_ipv6` ayarlanmadıkça IPv6 yasaklamaları orada
  da dışarıda bırakılır; ayarlamadan önce kendi ilkenizde deneyin, çünkü
  reddedilen bir yazma işlemi IPv4 yasaklamalarını da durdurur.

Sınırlar ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
her ikisinde de ilke başına, kendi kurallarınızla paylaşılan 100 özel
kural; özel kural başına (Front Door classic) veya eşleşme koşulu başına
(Front Door Standard ve Premium) 600 IP aralığı; Application Gateway'de
eşleşme koşulu başına 540 IP aralığı, CRS 3.2 veya DRS ile 600.
`azure_values_per_rule` varsayılan olarak Front Door'da 600, Application
Gateway'de 540'tır (en fazla 600) ve Application Gateway öncelikleri 1 ile
100 arasındadır. Sürücü `azure_max_rules × azure_values_per_rule`
kayıttan (varsayılan olarak 6.000 veya 5.400) fazlasını yazmayı reddeder;
`maxEntries` değerini bunun içinde tutun.

## Bir uç arkasındaki gerçek istemci IP adresi {#the-real-client-ip-behind-an-edge}

Bir uç arkasında bağlantı uçtan gelir: her yasaklama ucun adresine düşer.
Ziyaretçileri `VisitorFactory.forEdge(edge, { proxies: [...] })` ile
oluşturun ve bunu middleware'e `visitors` olarak verin:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Shieldon bundan sonra istemciyi, yalnızca bağlantı ucun yayımlanmış
aralıklarından (veya listelediğiniz `proxies` adreslerinden) geldiğinde,
`X-Forwarded-For` başlığını sağdan sola doğru izleyerek ucun başlığından
okur. Aynı anda tek bir uç: uçlar farklı başlıklar gönderir.

| Uç                       | Başlık                                                   | Güvenilen aralıklar                                                 | Kaynaklar                                                                                                                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                       | Cloudflare'in IP aralıkları                                         | [HTTP başlıkları](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [IP list API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                                 |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                        | CloudFront'un kaynağa dönük sunucuları (`CLOUDFRONT_ORIGIN_FACING`) | [Özel kaynak davranışı](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [ip-ranges.json söz dizimi](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                                   |
| `TrustedEdge.Google`     | `X-Forwarded-For`, yük dengeleyicinin kendi adresi hariç | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`             | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                               |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                       | `AzureFrontDoor.Backend` hizmet etiketi                             | [Front Door başlıkları](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [kaynak güvenliği](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [hizmet etiketleri indirmesi](https://www.microsoft.com/download/details.aspx?id=56519) |

- Google'ın yük dengeleyicisi `X-Forwarded-For` başlığına
  `client, load-balancer` ekler; bu yüzden fabrika, Google'ın aralıklarından
  gelen her atlamadan sonra bir girdiyi atlar, yalnızca o durumda; Node.js
  önündeki kendi ters proxy'niz istemcinin yerini kaydırmaz.
- `X-Azure-SocketIP`, Front Door'un `SocketAddr` kurallarının
  karşılaştırdığı adrestir; istemcinin yazabildiği `X-Azure-ClientIP`
  hiçbir zaman okunmaz.
- Bir AWS Application Load Balancer'ın yayımlanmış aralıkları yoktur:
  alt ağlarını `proxies` listesine ekleyin. CloudFront ve bir ALB
  arkasında fabrika ikisine de güvenir.
- Aralıklar, yayımlanma tarihleriyle birlikte Shieldon ile gelir. Google
  aralıklarını yalnızca metin içinde belgeler, bu yüzden onlar bir Shieldon
  sürümüyle değişir; Cloudflare'inkiler ve AWS'ninkiler yenilenebilir
  (aşağıda).

Birlikte gelenlerden daha güncel aralıklar kullanmak için sağlayıcının
listesini zamanlanmış bir görevden haftalık olarak her sunucuda (veya
paylaştıkları bir dizine) çekin ve sunucu başlarken yükleyin:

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

Azure'un dosyası her hafta yer değiştirir; bu yüzden onu
`EdgeRanges.AZURE_DOWNLOAD` adresinden elle indirin ve içeriğini `parse()`
yöntemine verin. `EdgeRanges.toArray()` ve `fromArray()`, aralıkları
dosyalar yerine kendi deponuzda tutmanızı sağlar.

Bu yalnızca Shieldon'un kendi `Visitor` nesnesini kapsar: Express'in
`trust proxy` ayarına ve `req.ip` değerine dokunulmaz, bu yüzden
uygulamanın geri kalanı için onları da yapılandırın. Uç ile Node.js
arasında bir yük dengeleyici varsa
[Birden fazla sunucuda çalıştırma](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)
sayfasına bakın.

## Ayrıca bkz. {#see-also}

- [fail2ban](fail2ban.md): bir uç olmadan doğrudan erişilen tek bir
  sunucuda engelleme.
- [Yapılandırma](configuration.md#run-time-settings): kimlik bilgileri
  mühürlenmiş olarak, çalışma zamanı ayarları biçiminde uç kurulumu.
