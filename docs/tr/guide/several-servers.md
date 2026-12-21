# Birden fazla sunucuda çalıştırma

[Tüm dokümantasyon](README.md)

Shieldon tek bir süreçte de birden fazla süreçte de aynı şekilde çalışır:
bir küme (cluster), PM2, birden fazla konteyner veya bir yük dengeleyici
arkasındaki birden fazla sunucu; yeter ki aşağıdaki durumu paylaşsınlar.
Bu sayfa hangi durumun nerede tutulduğunu, neyin paylaşılması
gerektiğini, paylaşılmadığında neyin bozulduğunu ve zamanlanmış işlerin
nasıl çalıştırılacağını ve proxy'lere sunucular arasında nasıl
güvenileceğini listeler.

Tek bir sürecin bunların hiçbirine ihtiyacı yoktur: orada bellek içi ve
SQLite depoları çalışır.

## Kısaca {#in-short}

İstekleri karşılayan her süreç tek bir kural deposunu ve tek bir sayaç
deposunu paylaşmalıdır; kendi sunucunuzda barındırılan CAPTCHA
sürücülerinin ise her süreçte aynı gizli anahtara ihtiyacı vardır. Aksi
halde her süreç kendi başına sayar ve isteklerini bunlara yayan bir
istemci sınırların altından geçip gider. Temizliği, uyarı özetlerini ve
uç senkronizasyonunu istek yolunda değil, tek bir zamanlanmış işten
çalıştırın.

## Hangi durum nerede tutulur {#what-state-lives-where}

| Durum                                                                                                                                                                                                                                                                                  | Nerede                                                                           | Paylaşan                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Kurallar (yasaklamalar, izinler, geçici yasaklamalar ve yükseltme denemeleri)                                                                                                                                                                                                          | `RuleRepository`: `SqlRuleRepository`, `shieldon_rules` tablosu                  | veritabanı                                                                        |
| Günlükler                                                                                                                                                                                                                                                                              | `LogRepository`: `SqlLogRepository`, `shieldon_logs` tablosu                     | veritabanı                                                                        |
| Çalışma zamanı ayarları, hattın sırası ve anahtarlar                                                                                                                                                                                                                                   | `SettingsRepository`: `SqlSettingsRepository`, `shieldon_settings` tablosu       | veritabanı; bunların kendi önbelleğiniz `SettingsUpdated` olayında yenilenmelidir |
| Uç senkronizasyonu durumu (son çalışma, tutulan girdiler)                                                                                                                                                                                                                              | `EdgeStateRepository`: `SqlEdgeStateRepository`                                  | veritabanı                                                                        |
| Filtre sayaçları (sıklık, çerez, yönlendiren, çoklu oturum), yasaklamadan önce sayılan yoklamalar, oturum sınırı havuzları, kullanılmış CAPTCHA belirteçleri, kaydırmalı bulmacanın ıska sınırı, doğrulama formunun sınırı, güvenilir tarayıcıların sorgu bütçeleri, uyarı kısıtlaması | `CounterStore`: `SqlCounterStore` ya da bir `Cache` üzerinde `CacheCounterStore` | veritabanı ya da her sürecin erişebildiği bir önbellek                            |
| Güvenilir tarayıcı ve rDNS kuralları için DNS yanıtları                                                                                                                                                                                                                                | `CachedResolver`'ın `Cache`'i                                                    | gerekmez: süreç başına bir önbellek yalnızca yeniden sorgular                     |
| CAPTCHA belirteçleri                                                                                                                                                                                                                                                                   | ziyaretçinin formu, sürücünün gizli anahtarıyla imzalanmış                       | her süreçte aynı gizli anahtar                                                    |
| Kaydırmalı bulmaca arka planlarının ölçeklenmiş kopyaları                                                                                                                                                                                                                              | süreç ve her sunucunun kendi diskindeki `cacheDirectory`                         | gerekmez: her süreç bir resmi bir kez çözer                                       |
| Honeypot tuzak dosyası                                                                                                                                                                                                                                                                 | `TrapFile`'ın yolu                                                               | dağıtım: her sunucu aynı dosyayı alır                                             |

Görsel, iş kanıtı ve kaydırmalı bulmaca CAPTCHA'ları bir oturumda hiçbir
şey tutmaz: belirteçleri ziyaretçinin IP adresi için imzalanır ve sayaç
deposunda kullanılmış olarak işaretlenir; dolayısıyla bir sürecin
verdiği belirteç, başka bir süreç tarafından ancak ikisi de aynı gizli
anahtara ve aynı sayaç deposuna sahipse kabul edilir. Kaydırmalı
bulmacanın ıska sınırı da sayaç deposunda tutulur. reCAPTCHA ve
Turnstile sağlayıcı üzerinden doğrulanır.

## Neler paylaşılmalı {#what-must-be-shared}

- Her süreç için **tek bir kural deposu**: tek bir veritabanı üzerindeki
  SQL depoları. Tabloları her dağıtımda bir kez oluşturun
  (`SqlSchema.create()` idempotenttir).
- Her süreç için **tek bir sayaç deposu**: aynı veritabanı üzerinde
  `SqlCounterStore` (atomik) ya da her sürecin erişebildiği bir önbellek
  üzerinde `CacheCounterStore`: tek bir makinenin süreçlerinin paylaştığı
  bir dizinde `FileCache` ya da makineler arasında Redis veya Memcached
  üzerine yazacağınız bir adaptör.
- **Middleware'in `counters` değeri.** Doğrulama formunun hız sınırı
  middleware'in kendi deposunda sayılır; paylaşılan depoyu `counters` olarak
  vermezseniz bu, süreç içi bir depodur.
- Her süreçte **aynı CAPTCHA gizli anahtarı** (ve yukarıdaki aynı sayaç
  deposu).
- **Oturum kimliği.** Oturum filtreleri (`MultiSessionFilter`,
  `SessionLimitFilter`) oturumun içeriğine göre değil, middleware'in
  `sessionId` seçeneğinin verdiği oturum kimliğine göre sayar. Her süreç
  ziyaretçinin çerezinden aynı kimliği okumalıdır; bunun için paylaşılan
  bir oturum deposuna veya yapışkan oturumlara (sticky sessions) değil,
  paylaşılan sayaç deposuna ihtiyaç vardır.

## Paylaşılmadığında ne bozulur {#what-breaks-when-it-is-not}

- **Her sürecin belleğindeki sayaçlar** (`InMemoryCounterStore`,
  `MapCache`). Her süreç kendi başına sayar. İsteklerini N sürece yayan
  bir saldırgan, bir filtre tetiklenmeden önce sınırın N katı istek
  gönderir; bir süreçte zaten kullanılmış bir CAPTCHA belirteci başka
  bir süreçte yeniden kabul edilir ve her süreç kendi güvenilir tarayıcı
  sorgu bütçesini harcar.
- **Her sürecin belleğindeki kurallar** (`InMemoryRuleRepository`). Bir
  süreçte yapılan yasaklamadan diğerlerinin haberi olmaz.
- **Birden fazla sürecin paylaştığı `node:sqlite`.** Çağrıları
  eşzamanlıdır, bu nedenle bir ifade başka bir sürecin kilidini
  beklerken tüm olay döngüsü de onunla birlikte bekler; bkz.
  [Depolama](storage.md). Kısa bir `timeout` ve WAL kullanın ya da MySQL
  veya PostgreSQL kullanın.
- **Her süreçte farklı bir CAPTCHA gizli anahtarı.** Bir süreçte
  imzalanan belirteç başka bir süreçte reddedilir.

## Zamanlama {#scheduling}

Paylaşılan depolar veya bir sağlayıcı üzerinde işlem yapan işleri küme
başına bir kez çalıştırın: tek bir sunucudaki cron'dan ya da kendi
kilidiniz altında.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- Uç senkronizasyonu (`EdgeSync.run()`, [Uç güvenlik duvarları](edge-firewalls.md))
  her beş dakikada bir, liste başına aynı anda tek bir çalışma.
- Yenilenen uç aralıkları (`EdgeRanges.write()`) yerel diskteki
  dosyalardır: bunları her sunucuda yenileyin ya da dizini sunucuların
  paylaştığı bir depolamada tutun.

## Bir yük dengeleyici ve bir uç katmanın arkasında güvenilir proxy'ler {#trusted-proxies-behind-a-load-balancer-and-an-edge}

İstemcinin adresi her atlamadan (hop) sağ çıkmalıdır:

- **Yalnızca bir yük dengeleyici.** Adreslerini veya alt ağını listeleyin:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Bir yük dengeleyicinin önünde bir uç katman (Cloudflare, CloudFront,
  Google, Azure Front Door).** Ziyaretçileri uç katman için oluşturun ve
  yük dengeleyicinin alt ağını `proxies` olarak listeleyin:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Shieldon bu durumda uç katmanın aralıklarına ve yük dengeleyicinize
  güvenir ve `X-Forwarded-For` başlığını sağdan başlayarak ikisini de
  geçecek şekilde dolaşır. Bkz.
  [Uç güvenlik duvarları](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Sunuculara yalnızca yük dengeleyici üzerinden erişilebilmesini
  sağlayın; aksi halde bir istemci doğrudan bağlanıp başlıklarda
  istediği adresi belirtebilir.
- Sunucuların, yük dengeleyicinin ve NAT ağ geçidinin adreslerini uç
  senkronizasyonunun `neverBlock` listesine ve IP izin listesine ekleyin;
  böylece bunlar asla uca gönderilmez veya yasaklanmaz.

## Ayrıca bkz. {#see-also}

- [Depolama](storage.md).
- [Kurulum](installation.md).
