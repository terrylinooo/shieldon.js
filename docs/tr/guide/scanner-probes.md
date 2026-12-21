# Tarayıcı yoklamaları

[Tüm dokümantasyon](README.md)

Zafiyet tarayıcıları her sitede aynı yolları dener: `/.env`,
`/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, bir web shell'in adı. `ProbeRule`
aşaması bu istekleri reddeder ve denemeye devam eden bir istemciyi
yasaklar. Bu sayfa yasaklamayı, yollar kataloğunu, grupların nasıl
seçileceğini ve kalıpların nasıl yazılacağını, kendi rotalarınızın neden
her zaman kazandığını ve aşamanın hiçbir rotanın yanıtlamadığı istekleri
nasıl gördüğünü kapsar.

## Ne yapar {#what-it-does}

`ProbeRule`, bir yoklama yoluna herhangi bir yöntemle yapılan isteği
`scan_probe` nedeniyle reddeder ve istemci `banWindow` saniye içinde
`banAfter` kadar böyle istek yaptığında (varsayılan olarak 10 dakika
içinde 3) onu `banSeconds` süresince (bir gün; kalıcı için `null`, ki bu
onu [uç güvenlik duvarlarına](edge-firewalls.md) da gönderir) yasaklar.
Her yoklama her durumda reddedilir: sayım yalnızca eskimiş tek bir
bağlantıyı izleyen bir kişiyi korur; bir tarayıcı ise onlarca yol dener.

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

- Aşama yasaklamayı ister; `Firewall`'ın `RequestedBans` nesnesi onu
  saklar ve yoklamaları ona verdiğiniz sayaç deposunda sayar. `counters`
  olmadan ilk yoklama yasaklar; `requestedBans` olmadan hiçbir şey
  yasaklanmaz.
- Sayım sayaç deposunda tutulur, bu yüzden depo paylaşıldığında
  süreçleriniz ve sunucularınız arasında da paylaşılır.
- Bir IPv6 istemcisini, sıklık filtresinin yaptığı gibi ağına göre sayar
  (`RequestedBans`'ın `ipv6Prefix` seçeneği, varsayılan olarak /64);
  sayımın yakaladığı her adres yasaklanır.
- Yasaklama `probe_ban` olarak [uyarı](alerts.md) gönderir; yoklamalar
  herkese açık her sitenin arka plan gürültüsü olduğundan bu tür, uyarıların
  varsayılan türleri arasında değildir.

## Katalog {#the-catalogue}

Yollar gruplar halinde gelir; `DefaultCatalogue.GROUPS` içinde tutulur ve
paketle birlikte güncellenir:

| Grup           | Örnekler                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, her derinlikte                        |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (`wp-content/uploads` hariç) |
| `db_admin`     | her derinlikte `phpmyadmin*/`, `adminer*.php`; kökten `/pma/`, `/adminer/`                                                      |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                      |
| `cms`          | Drupal, Joomla, Magento, TYPO3 ve diğer CMS yolları                                                                             |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; kökten `/actuator/`                                    |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                            |
| `backups`      | `*.sql` ve arşivleri, `backup.zip`, `site.tar.gz`, `*.php.bak` ve diğer editör kopyaları; kökten `/backup/`, `/backups/`        |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                |
| `devices`      | router, VPN ağ geçidi, Exchange, Tomcat, WebLogic ve Solr yolları                                                               |
| `php_files`    | herhangi bir `.php`, `.asp`, `.aspx` veya `.jsp` URL'si; hiçbirini sunmayan bir uygulama için, varsayılan olarak kapalı         |

Sıradan bir kelime olan bir kalıp (`backups`, `adminer`, `actuator`)
yalnızca kökten eşleşir, bu yüzden `/settings/backups` sizin olarak kalır.

## Grupları ve kalıpları seçme {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()`, `DefaultCatalogue.OFF` içindekiler
  (`php_files`) dışındaki tüm gruplardır. Yukarıdaki gibi, bunun yerine
  dışarıda bırakılacak adları verin. Listeleri kopyalamak yerine bunun
  üzerine inşa edin; böylece bir güncelleme, tarayıcıların o zamandan beri
  denemeye başladığı yolları da getirir.
- Bir Node.js uygulaması hiçbir `.php` dosyası sunmaz, bu yüzden
  `php_files` grubunu açmak çoğu zaman değerlidir:
  `DefaultCatalogue.groups([])` tüm grupları tutar.
- Nesneye, kataloğunkilerden önce veya sonra kendi gruplarınızı ekleyin:
  sırayla denenirler ve bir eşleşme kendi grubunu adlandırır.
- `ProbeCatalogue`'un ikinci argümanı istisnaları listeler: hiçbir zaman
  yoklama olmayan yollar; örneğin sitenizin uygulama olmadan sunduğu veya
  eskiden sunduğu yollar (WordPress'ten taşınan bir site
  `/wp-content/...` için eski bağlantıları korur).

Kataloğun bir yol hakkında ne dediğini görmek için ona sorun:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Kalıp yazma {#writing-a-pattern}

Bir kalıp, kataloğun kalıplarıyla aynı şekilde, düzenli ifade
kullanılmadan yazılır:

| Kalıp           | Eşleştiği                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | Kökten itibaren o yol.                                                                                  |
| `/wp-admin/`    | Sondaki `/`: yolun kendisi ve altındaki her şey.                                                        |
| `/*.sql`        | `*`, tek bir segment içindeki herhangi karakterlerin yerine geçer.                                      |
| `**/.env`       | İlk segmentteki `**` her derinlikte eşleşir: `/.env`, `/api/.env` ve `/laravel/core/.env` aynı şekilde. |

Harf büyüklüğü dikkate alınmaz. Bir kalıp `*` ve `/` dışında en az 3
karakter ve en fazla 8 yıldız gerektirir, böylece hiçbiri her yolu
yakalayamaz. Bir kalıp bir segmenti nokta ile bitiremez; karşılaştırılan
hiçbir yol bunu korumaz. Uymayan bir kalıp, katalog oluşturulurken
`InvalidProbePatternError` fırlatır.

Yollar çözülmüş (decoded) ve çözümlenmiş (resolved) halde karşılaştırılır:
`\` karakteri `/` olarak okunur, her segment bir NUL baytında kesilir ve
sondaki noktalar ile boşluklar atılır; bu yüzden `/%2eenv`, `//.env`,
`/x/../.env`, `/.ENV` ve `/.env.` hepsi `/.env`'dir.

## Uygulamanızın bir rotası her zaman kazanır {#a-route-of-your-app-always-wins}

Uygulamanızın sunduğu bir yol, kalıplar ne derse desin hiçbir zaman bir
yoklama değildir: `/info.php` sunan bir uygulama onu korur. Hangi yolların
sizin olduğunu aşamaya `routes` ile, bir `AppRoutes` nesnesiyle bildirin:
tek bir yöntem, `answering(visitor)`; ziyaretçinin yolunu uygulamanın
hangi kısmının yanıtladığını adlandırır ya da `null` döndürür.

- `StaticAppRoutes`, uygulamanızın sunduğu yolların listesini kalıp olarak
  yazılmış şekilde alır (`'/info.php'`, `'/admin/'`, `'**/status.json'`).
- Kendi yönlendiricinizin üzerinde `answering()` yöntemini
  yönlendiricinin eşleştirmesinden yola çıkarak uygulayın. Hemen yanıt
  vermeli (aşama bellekte karar verir) ve asla hata fırlatmamalıdır:
  yerleştiremediği bir yol uygulamanın değildir.
- Her şeyi yakalayan bir rota (catch-all; tek sayfalık bir uygulamanın
  yedek rotası, `app.get('*')`) her yolu yanıtlar, bu yüzden sayılmamalıdır:
  onun için `null` döndürün, aksi halde catch-all rota her yoklamayı
  geçirir.

## Hiçbir rotanın yanıtlamadığı yoklamalara ulaşma {#reaching-the-probes-no-route-answers}

![Bir tarayıcı yoklamasının güvenlik duvarına nasıl ulaştığı: middleware her istekte yönlendiricinizden önce çalışır; bu yüzden hiçbir rotanın yanıtlamadığı bir yol, catch-all bir rotanın aldığı bir yol ve kendi rotalarınızdan birinin sunduğu bir yol tarayıcı yoklamaları aşamasına ulaşır; bir yoklama scan_probe olarak günlüğe kaydedilen 403 ile reddedilir ve istemci 10 dakika içindeki üçüncü yoklamada yasaklanır, uygulamanızın sunduğu bir yol (AppRoutes) ise işleyicinize gider.](../../images/probes.svg)

Yoklamaların çoğu uygulamanızın hiçbir rotasıyla eşleşmez. Shieldon'un
middleware'i her istekte yönlendiricinizden önce çalışır, bu yüzden onları
yine de görür: onu en başa, rotalardan, statik dosyalardan ve 404
işleyicisinden önce koyun. Güvenlik duvarının hiç görmediği bir istek
reddedilemez: uygulamanın önünde önbelleğe alınmış bir sayfa (bir CDN, web
sunucusunun sunduğu statik bir dosya) Node.js'e hiç ulaşmaz; web
sunucusunun kendisinin yanıtladığı bir yoklama da öyle.

## Yasaklamayan istekler {#hits-that-do-not-ban}

Gerisi [honeypot](honeypot.md#hits-that-do-not-ban) için olduğu gibi
çalışır:

- Dahili bir adres reddedilir ancak hiçbir zaman yasaklanmaz.
- Manuel bir yasaklama olduğu gibi kalır.
- Doğrulanmadan güvenilir bir tarayıcının user agent'ını iddia eden bir
  istemci, `crawlers` verdiğinizde en fazla 10 dakika yasaklanır.
- Bir web tarayıcısının başka bir site için yaptığı istek (birinin
  sayfasında `/.env` adresini işaret eden bir `<img>`) reddedilir ancak
  `banCrossSite: true` vermediğiniz sürece yasaklanmaz; anahtarın neyi
  yakalayıp neyi yakalamadığı için bkz.
  [Başka siteler için yapılan istekleri yasaklama](cross-site-bans.md).

Aşamayı IP kuralının, kayıtlı kuralların ve güvenilir tarayıcıların
altında tutun; kendi güvenlik tarayıcılarınızı siteye yönlendirmeden önce
onlara izin verin.

## Ayrıca bkz. {#see-also}

- [Honeypot](honeypot.md).
- [Başka siteler için yapılan istekleri yasaklama](cross-site-bans.md).
- [Kural bileşenleri](rule-components.md): sıralama denetimi.
