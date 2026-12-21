# Nasıl çalışır

[Tüm dokümantasyon](README.md)

Bu sayfa Shieldon'un bir istekle ne yaptığını açıklar: kullandığı terimler,
savunma yaptığı katmanlar, her isteğin geçtiği denetim hattı, verebileceği
kararlar, bunlara ulaşan kurallar ve filtreler ile ardından gelen
yasaklamalar. Buradan bağlantı verilen sayfalar her parçayı ayrıntılı
olarak ele alır.

## Terimler {#terms}

| Terim                              | Anlamı                                                                                                                                                                                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Aşama                              | Denetim hattının bir adımı: bir kural veya bir filtre.                                                                                                                                                                                                                                           |
| Kural                              | İsteğin nasıl göründüğüne (adresi, user agent'ı, başlıkları, yolu) göre karar veren bir aşama.                                                                                                                                                                                                   |
| Filtre                             | İstemcinin zaman içindeki davranışına (sayaçlarına) göre karar veren bir aşama.                                                                                                                                                                                                                  |
| Bileşen                            | Kod yazmadan, verilerden oluşturulan bir aşama; bkz. [Kural bileşenleri](rule-components.md).                                                                                                                                                                                                    |
| Karar                              | Bir aşamanın verdiği hüküm: allow, deny, challenge veya queue.                                                                                                                                                                                                                                   |
| Engellenen                         | allow dışında herhangi bir karar alan istek.                                                                                                                                                                                                                                                     |
| Güvenilir tarayıcı                 | DNS ile doğrulanan bir arama motoru tarayıcısı (Google, Bing ve diğerleri).                                                                                                                                                                                                                      |
| Geçici yasaklama                   | Bir aşama (genellikle bir filtre) ziyaretçiye doğrulama (challenge) sunduğunda başlayan yasaklama; bir süre sonra veya ziyaretçi CAPTCHA'yı çözdüğünde sona erer.                                                                                                                                |
| Kalıcı yasaklama                   | Kendi kendine asla bitmeyen ve CAPTCHA ile kaldırılamayan yasaklama: yükseltilmiş bir yasaklama, süresi olmayan manuel bir yasaklama veya aşama tarafından istenen süresiz bir yasaklama. Bunlar ve süresi olan manuel yasaklamalar [uç güvenlik duvarlarına](edge-firewalls.md) gönderilebilir. |
| Manuel yasaklama                   | Bir yöneticinin (`BanIp` ile) süreli veya süresiz olarak yaptığı yasaklama. CAPTCHA bunu kaldıramaz.                                                                                                                                                                                             |
| Aşama tarafından istenen yasaklama | Honeypot gibi bir aşamanın isteği reddettiğinde talep ettiği yasaklama: varsayılan olarak bir gün veya süresiz.                                                                                                                                                                                  |

## Katmanlar {#layers}

![Shieldon'un katmanları: istekler önce yasaklı istemcileri düşüren uç engelleme listesinden (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), ardından isteğe bağlı olarak fail2ban çalıştıran sunucu katmanından, sonra da allow, deny 403, challenge CAPTCHA veya queue 503 döndüren JavaScript / TypeScript (Node.js) uygulamanızın güvenlik duvarı middleware'i ve denetim hattından geçer; süresi dolan yasaklamalar uygulamada kalırken kalıcı yasaklamalar (varsayılan olarak kapalı olan yükseltme yoluyla) ve manuel yasaklamalar uca gönderilir ve fail2ban için bir günlüğe yazılır.](../../images/layers.svg)

Shieldon katmanlar halinde savunma yapar. Dıştan içe doğru bir istek
şunlarla karşılaşır:

- **Uç (Edge).** Sunucunun önünde Cloudflare, AWS WAF, Google Cloud Armor
  veya Azure WAF. Kalıcı yasaklamalar buraya gönderilebilir; böylece
  yasaklı bir istemci sunucuya hiçbir maliyet çıkarmadan düşürülür. Bir
  ucun arkasında Shieldon, istemcinin gerçek adresini ucun başlığından
  okur. Bkz. [Uç güvenlik duvarları](edge-firewalls.md).
- **Sunucu** (isteğe bağlı). Uç ile uygulama arasında fail2ban. Shieldon
  sunucunun kendi güvenlik duvarını asla değiştirmez, ancak kendi
  yazacağınız birkaç satır kod her kalıcı yasaklamayı fail2ban'ın okuduğu
  bir günlüğe yazabilir; böylece sunucunun güvenlik duvarı istemciyi
  Node.js çalışmadan önce düşürür. Bu, ziyaretçilerin doğrudan ulaştığı
  tek bir sunucu için uygundur; bir ucun arkasında sunucu yalnızca ucun
  adresini görür. Bkz. [fail2ban](fail2ban.md).
- **Uygulama.** Shieldon kodunuzun önünde çalışır. Kuralları isteğin nasıl
  göründüğüne, filtreleri ise istemcinin nasıl davrandığına göre karar
  verir; şüpheli bir istemciye CAPTCHA ve geçici yasaklama verilir, devam
  eden bir istemci ise kalıcı olarak yasaklanabilir.

## Denetim hattı {#the-inspection-pipeline}

![Bir isteğin denetim hattı boyunca nasıl ilerlediği: aşamalar sırayla çalışır; önce IP kuralı ve kayıtlı kurallar, ardından güvenilir tarayıcılar, honeypot, tarayıcı yoklamaları ve diğer kurallar, sonra da filtreler; karar döndüren ilk aşama sonucu belirler; allow isteği uygulamaya geçirir, deny 403 yanıtı verir, challenge bir CAPTCHA gösterir ve geçici yasaklama başlatır, queue 503 yanıtı verir; hiçbir aşamanın karar vermediği isteğe izin verilir.](../../images/pipeline.svg)

Her istek, bir `VisitorFactory` tarafından oluşturulan bir `Visitor`
(IP, user agent, başlıklar, oturum, yöntem, yol) nesnesine dönüşür.
`Firewall` bunu `InspectionPipeline` içinden geçirir: ona verdiğiniz
aşamalar sırayla çalışır. Karar döndüren ilk aşama sonucu belirler; tüm
aşamaları geçen ziyaretçiye izin verilir.

Shieldon'un sunduğu sıra (`BuiltinStages.CLASSES`, PHP paketinin
varsayılan yapılandırmasındaki sıra):

| Aşama                | Neye göre karar verir                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `IpRule`             | IP izin ve red listeleri.                                                                |
| `RuleListRule`       | Kural deposunda saklanan izinler ve yasaklamalar.                                        |
| `TrustedBotRule`     | Güvenilir tarayıcılar: DNS ile doğrulanan arama motorları.                               |
| `HoneypotRule`       | Bir [tuzak URL](honeypot.md) isteği.                                                     |
| `ProbeRule`          | [Zafiyet tarayıcılarının](scanner-probes.md) denediği bir yol.                           |
| `UserAgentRule`      | User agent.                                                                              |
| `HeaderRule`         | İsteğin başlıkları.                                                                      |
| `RdnsRule`           | İstemcinin ters DNS adı.                                                                 |
| `FrequencyFilter`    | İstemcinin kaç istek gönderdiği.                                                         |
| `CookieFilter`       | İstemcinin [JavaScript çerezi](javascript-cookie.md) betiğini çalıştırıp çalıştırmadığı. |
| `RefererFilter`      | `Referer` olmadan gelen istekler.                                                        |
| `MultiSessionFilter` | İstemci başına oturum sayısı.                                                            |
| `SessionLimitFilter` | Aynı anda çevrimiçi olan ziyaretçiler.                                                   |

Yalnızca istediğiniz aşamaları ekleyin: dışarıda bıraktığınız bir aşamanın
hiçbir maliyeti yoktur. Kuralları filtrelerin önünde tutun: izin verilen
bir IP veya güvenilir bir tarayıcı, kendi kuralından sonraki tüm aşamaları
atlar. `OrderJudge` bir sırayı denetler ve neyin yanlış olduğunu söyler
(izin listesinin üstünde bir filtre, geçici yasaklamalar açıkken dışarıda
bırakılmış kayıtlı kurallar, ...); bkz.
[Kural bileşenleri](rule-components.md#the-order-check). Hiçbir aşamanın
karar vermediği bir istek `Verdict.undecided()`, yani bir izin (allow)
alır: bir kararı `isAllowed()` veya `action` ile sınayın, asla
`Verdict.allow()` ile karşılaştırarak sınamayın.

## Kararlar {#verdicts}

| Karar     | Ziyaretçinin middleware'den aldığı                                                                                                                              |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| allow     | Uygulamanız.                                                                                                                                                    |
| deny      | 403 reddetme sayfası.                                                                                                                                           |
| challenge | [CAPTCHA](captcha.md) içeren bir 403 sayfası. Çözülmesi ziyaretçinin geçici yasaklamasını kaldırır, sayaçlarını sıfırlar ve onu istediği sayfaya geri gönderir. |
| queue     | Sitenin meşgul olduğunu söyleyen bir 503 sayfası (çevrimiçi sınırı).                                                                                            |

JSON isteyen istemciler (ilk `Accept` türü JSON olanlar) bunun yerine
`{"message", "action"}` alır; engelleme sona erdiğinde `retry_after` ve
bir `Retry-After` başlığı, ya da bir kuyruk `position` değeri eklenir.
`Retry-After` bilerek 403 sayfalarıyla da gönderilir: geçici bir yasaklama
sona erer ve bu, istemcilerin "daha sonra tekrar gelin" için zaten okuduğu
başlıktır.

Dahili neden kodları (örneğin `minutely_limit`), middleware'e
`showReason: true` vermediğiniz sürece asla gösterilmez: destek için
faydalıdır, ancak bir kazıyıcıya hangi sınıra takıldığını söyler. Kararın
ayrıntısı asla gösterilmez. Sayfaların metinleri çevrilebilir; bkz.
[Yapılandırma](configuration.md#pages-and-translations).

## Kurallar {#rules}

**Kurallar** isteğin nasıl göründüğüne göre karar verir:

- `IpRule`: IPv4 ve IPv6 adresleri ile CIDR aralıkları. İzin listesi
  önceliklidir; `denyAll` izin verilmeyen herkesi reddeder.
- `RuleListRule`: kural deposundaki izinler ve yasaklamalar (manuel izinler
  ve yasaklamalar, geçici yasaklamalar, aşamaların istediği yasaklamalar)
  ve yükseltme.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook ve Twitter ile
  eklediğiniz her tarayıcı; ters ve ileri DNS ile doğrulanır. Güvenilir bir
  tarayıcıya izin verilir; onların user agent'ını kullanan taklitçiler
  reddedilir. Her sonuç adres başına hatırlanır ve yeni adresler istemci
  başına ve toplamda bir sorgu bütçesi içinde doğrulanır
  (`lookupsPerClient`, `lookupsTotal`); böylece sahte tarayıcı seli
  çözümleyiciyi meşgul tutamaz.
- `HoneypotRule`: bir tuzak URL isteyen istemciyi yasaklar; bkz.
  [Honeypot](honeypot.md).
- `ProbeRule`: `/.env` veya `/wp-login.php` gibi zafiyet tarayıcılarının
  denediği yolları reddeder ve denemeye devam eden bir istemciyi yasaklar;
  bkz. [Tarayıcı yoklamaları](scanner-probes.md).
- `UserAgentRule`: reddedilecek user agent parçaları ve isteğe bağlı olarak
  boş bir user agent.
- `HeaderRule`: reddedilecek başlık değerleri ve her tarayıcının gönderdiği,
  bir istekte bulunması gereken başlıklar.
- `RdnsRule`: listelediğiniz alan adları altındaki ana makine adlarını ve
  isteğe bağlı olarak ana makine adı olmayan ya da ana makine adı geri
  çözümlenmeyen istemcileri reddeder. Her istekte (adres başına
  önbelleklenerek) sorgu bütçesi olmadan DNS sorgusu yapar; bu yüzden onu
  yalnızca bunu sınırlayan bir şeyin, örneğin bir CDN'in veya bir proxy
  hız sınırının arkasında kullanın.

[Yapılandırma](configuration.md#the-stages) sayfası her aşamanın
seçeneklerini listeler.

## Filtreler {#filters}

**Filtreler** her istemcinin yaptıklarını `CounterStore` içinde sayar ve
sınırı aşan bir istemciye doğrulama sunar:

- `FrequencyFilter`: saniye, dakika, saat ve gün başına istekler;
  dışarıda bıraktığınız (veya `null` yaptığınız) her sınır kapalıdır. PHP
  paketinin varsayılanları 5, 60, 1.000 ve 5.000'dir.
- `CookieFilter`: JavaScript tarafından ayarlanan bir çerez; bkz.
  [JavaScript çerezi](javascript-cookie.md).
- `RefererFilter`: `Referer` olmadan gelen istekler.
- `MultiSessionFilter`: istemci başına farklı oturumlar. Middleware'in
  `sessionId` seçeneğine ihtiyaç duyar.
- `SessionLimitFilter`: aynı anda çevrimiçi olan ziyaretçiler. Sınırı aşan
  bir ziyaretçiye doğrulama sunulmak yerine kuyruğa alınır (503).
  Ziyaretçiler oturuma göre sayılır; bu yüzden oturum çerezini bırakan bir
  bot her istekte yeni bir yer kaplar: sıklık filtresini önde tutun.

Bir istemci, bir IPv4 adresi veya bir IPv6 `/64` aralığıdır
(`ipv6Prefix`). İstekleri işleyen her süreç sayaç deposunu paylaşmalıdır;
bkz. [Birden fazla sunucuda çalıştırma](several-servers.md).

## Yasaklamalar {#bans}

- **Geçici yasaklamalar.** `Firewall` nesnesine `TemporaryBans`
  verildiğinde, bir aşamanın doğrulama sunduğu ziyaretçi `seconds` süresi
  boyunca (3.600, bir saat) yasaklanır ve çözene ya da yasaklama sona erene
  kadar her istekte CAPTCHA'yı görür. Bu olmadan doğrulama yalnızca
  tetiklenen zaman penceresi kadar sürer.
- **Yükseltme** (varsayılan olarak kapalı). `Escalation` ile birlikte
  `RuleListRule`, art arda hızlı istekler göndermeye devam eden yasaklı bir
  ziyaretçiyi kalıcı olarak yasaklar: her biri bir öncekinden en fazla
  `within` (5) saniye sonra gelen `attempts` (10) istek; `resetAfter`
  (1.800) saniyeden uzun bir duraklama sayımı sıfırlar. Yasaklı bir
  ziyaretçiden gelen her istek için kural deposuna bir yazma maliyeti
  vardır. Dikkatle açın: kalıcı bir yasaklamanın süresi asla dolmaz ve
  gerçek insanlar da onu tetikler (doğrulama sayfasını yenileyen biri, her
  görünümde birkaç istek gönderen tek sayfalık bir uygulama, paylaşılan tek
  bir IP arkasındaki birçok kullanıcı, bir bağlantıyı birkaç kez çeken
  sosyal medya tarayıcıları).
- **Manuel yasaklamalar** `BanIp` ile yapılır; bkz.
  [Yapılandırma](configuration.md#actions). CAPTCHA bunları kaldıramaz.
- **Bir aşamanın istediği yasaklamalar.** [Honeypot](honeypot.md) ve
  [tarayıcı yoklamaları](scanner-probes.md), `Firewall` nesnesinden istemciyi
  varsayılan olarak bir gün süreyle yasaklamasını ister; bunları saklamak
  için ona bir `RequestedBans` verin.
  [Kendi aşamanız](extending.md#asking-for-a-ban) da bunu isteyebilir.

Yasaklamaları `RuleListRule` okur: o olmadan geçici yasaklamalar saklanır
ama hiçbir şey onlara göre işlem yapmaz. Kalıcı yasaklamalar
[uç güvenlik duvarlarına](edge-firewalls.md) ve [fail2ban](fail2ban.md)'a
gönderilebilir.

## Olaylar {#events}

Yaptıklarını duymak için `Firewall` nesnesine ve eylemlere bir
`EventDispatcher` verin: güvenlik duvarından `IpBanned`, `BanEscalated` ve
`VisitorBlocked`, `ResolveChallenge` sınıfından `CaptchaPassed` ve
[eylemlerin](configuration.md#actions) olayları. [Uyarılar](alerts.md) bu
olayların dinleyicileridir; [fail2ban](fail2ban.md) günlüğü de öyledir.

## Ayrıca bkz. {#see-also}

- [Kural bileşenleri](rule-components.md): sıralama denetimi ve veriden
  oluşturulan aşamalar.
- [Yapılandırma](configuration.md): kuralların, filtrelerin ve
  yasaklamaların tüm seçenekleri.
- [Bilinen sınırlamalar](known-limitations.md).
