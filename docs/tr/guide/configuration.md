# Yapılandırma

[Tüm dokümantasyon](README.md)

Shieldon'un bir yapılandırma dosyası yoktur: her aşamayı, depoyu ve eylemi
kendi seçenekleriyle, kod içinde, başlangıçta bir kez oluşturursunuz. Bu
sayfa her aşamanın seçeneklerini listeler, hangi ayarların çalışma
zamanında değişebileceğini ve bunları statik yapılandırmanızın üzerine
nasıl katmanlayacağınızı anlatır, yasaklayan, izin veren ve sıfırlayan
eylemleri açıklar ve ziyaretçiye gösterilen sayfaları ve çevirilerini ele
alır. Middleware'in kendi seçenekleri [Middleware](middleware.md#options)
sayfasındadır.

## Aşamalar {#the-stages}

Her aşama seçeneklerini bir nesne olarak alır. Her seçeneğin bir
varsayılanı vardır; bu yüzden bir aşamanın ihtiyaç duyduğu depolar ve
çözümleyiciler dışında `{}` (veya hiçbir şey) vermek yeterlidir.

| Aşama                | Oluşturma                                                | Seçenekler (varsayılanlar)                                                                                                                                                                                 |
| -------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: adresler ve CIDR aralıkları (yok); `denyAll`: izin verilmeyen herkesi reddet (`false`).                                                                                                   |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Yükseltmeyi açmak için bir `Escalation` (yok): `attempts` (10), `within` (5), `resetAfter` (1.800).                                                                                                        |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; sınırsız için `null`), `rememberVerified` (3.600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86.400; kalıcı için `null`), `crawlers` (yok), `banCrossSite` (`false`). Bkz. [Honeypot](honeypot.md).                                                                                       |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86.400; kalıcı için `null`), `banAfter` (3), `banWindow` (600), `crawlers` (yok), `banCrossSite` (`false`), `routes` (yok). Bkz. [Tarayıcı yoklamaları](scanner-probes.md).                  |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: user agent parçaları (yok); `denyEmpty` (`false`).                                                                                                                                                 |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: bir başlık adından bir veya birden fazla parçaya eşleme (yok); `require`: her isteğin göndermesi gereken başlıklar (yok).                                                                          |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: alan adları (yok); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                   |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (dışarıda bırakıldığında veya `null` olduğunda her biri kapalı); `ipv6Prefix` (64).                                                                          |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3.600), `ipv6Prefix` (64). Bkz. [JavaScript çerezi](javascript-cookie.md).                                                                          |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                         |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                          |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1.000), `period` (son istekten sonra çevrimiçi sayılan 300 saniye), `ipv6Prefix` (64).                                                                                                            |

`TrustedBotRule` ve `RdnsRule` aşamalarının çözümleyicisi bir
`HostnameResolver` nesnesidir: `new CachedResolver(new SystemResolver(), cache)`
DNS sorgusunu bir zaman aşımıyla `node:dns` üzerinden yapar ve yanıtları
herhangi bir `Cache` içinde önbellekler. `Firewall` şunları alır:
`temporaryBans` (`new TemporaryBans(rules, clock, 3600)`), `requestedBans`
(`new RequestedBans(rules, clock, { counters })`), `events` ve `clock`.
Aralık dışındaki bir seçenek aşama oluşturulurken `InvalidArgumentError`
fırlatır; böylece bir yazım hatası bir istekte değil, başlangıçta ortaya
çıkar.

## Çalışma zamanı ayarları {#run-time-settings}

PHP paketinin yönetim paneli bazı seçenekleri dağıtım yapmadan değiştirir.
Panel Laravel entegrasyonunun bir parçasıdır ve uyarlanmamıştır, ancak
panelin çağırdıkları uyarlanmıştır: ayarlar, şemaları ve eylemler. Kendi
yönetim ekranınızı, CLI'nızı veya API'nizi bunların üzerine kurun.

`Settings.resolve(staticConfig, stored, schema)`, saklanan ayarları (bir
`SettingsRepository`) anahtar segmentlerine göre iç içe olacak şekilde
statik yapılandırmanızın üzerine katmanlar ve şemanın bildiği her anahtarı
türlendirir: `"60"` gibi bir ortam değişkeni dizesi `60`, `"false"` ise
`false` olur. Ayarına uymayan bir değer atlanmak yerine ayarı adlandıran
(`error.key`) bir `InvalidSettingError` ile reddedilir; böylece elle
düzenlenmiş bir depo güvenlik duvarını asla sessizce zayıflatmaz.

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

- `SettingsSchema.defaults()` bir yöneticinin değiştirebileceği anahtarları
  listeler (IP listeleri, filtrelerin sınırları, yasaklamalar, honeypot ve
  tarayıcı yoklaması yasaklamaları, CAPTCHA sürücüsünün adı, sayfalar, günlük
  saklama süresi, uyarı türleri, uç kurulumu ve denetim hattı sırası). Bir
  sınıfı, bir bağlantıyı veya bir dosyayı adlandıran her şey bilerek statik
  kalır. Kendi anahtarlarınızı ekleyin; bkz.
  [Genişletme](extending.md#your-own-settings).
- `UpdateSettings` herhangi bir şey yazılmadan önce sonucun tamamını
  denetler (yanlış girilmiş bir aralık, ters sırada verilmiş yükseltme
  pencereleri) ve yalnızca uygulamanızın söyleyebileceği şeyler için onu
  `check` geri çağırma işlevinize iletir. Bir değer reddedildiğinde hiçbir
  şey yazılmaz veya duyurulmaz.
- Ayarlar aşamalarınızı besler: aşamaları oluştururken onları okuyun
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`)
  ve `SettingsUpdated` değiştiklerini bildirdiğinde denetim hattını
  yeniden oluşturun.
- **Kimlik bilgileri.** Uç sağlayıcılarının gizli anahtarları
  (`edge.providers.cloudflare.api_token`, ...), `UpdateSettings` sınıfına
  `secrets` olarak verdiğiniz bir `SecretBox` ile mühürlenerek
  saklanabilir; o olmadan reddedilirler. `await settings.secret(key, box)`
  birini açarak bir `Secret` haline getirir. Bir `SecretBox` iki
  yöntemden ibarettir, `seal()` ve `open()`; örneğin `node:crypto` ile
  AES-256-GCM ve gizli anahtar yöneticinizden alınan bir anahtar. Bir
  değerin doğruluğunu kanıtlayamayan bir `open()`,
  `UnreadableSecretError.sealedElsewhere()` fırlatır; bu hatanın mesajı
  değeri asla değil, ayarı adlandırır.

## Eylemler {#actions}

Her eylem, depoları ve isteğe bağlı olarak yaptığını duyan bir
`EventDispatcher` alan, tek bir `run()` yöntemine sahip bir sınıftır:

| Eylem              | Ne yapar                                                                                                             | Olay              |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Bir adresi `seconds` süresince veya kalıcı olarak yasaklar. CAPTCHA bunu kaldıramaz. Bir iznin yerini alır.          | `IpBanned`        |
| `UnbanIp`          | Bir adresin geçici veya kalıcı yasaklamasını kaldırır; bir izne dokunmaz.                                            | `IpUnbanned`      |
| `AllowIp`          | Bir adrese `seconds` süresince veya kalıcı olarak izin verir: adres `RuleListRule` sonrasındaki tüm aşamaları atlar. | `IpAllowed`       |
| `RevokeAllow`      | Bir adresin iznini geri alır; bir yasaklamaya dokunmaz.                                                              | `AllowRevoked`    |
| `ResetCounters`    | Çözülmüş bir CAPTCHA'nın yaptığı gibi bir adresin filtre sayaçlarını sıfırlar.                                       | `CountersReset`   |
| `PruneExpired`     | Süresi dolmuş kuralları ve saklama süresinden eski günlükleri siler. Zamanlanmış bir iş.                             | `ExpiredPruned`   |
| `ResolveChallenge` | Doğrulama sunulan bir ziyaretçinin yanıtını denetler (middleware onu çağırır).                                       | `CaptchaPassed`   |
| `UpdateSettings`   | Şemaya göre denetlenmiş çalışma zamanı ayarlarını saklar.                                                            | `SettingsUpdated` |
| `ArrangePipeline`  | Aşamaların yeni bir sırasını saklar; `OrderJudge` bir hata bulursa reddedilir.                                       | `SettingsUpdated` |
| `KeepOffEdge`      | Adresleri `edge.never_block` ayarına ekler; böylece bir sonraki uç senkronizasyonu onları kaldırır.                  | `SettingsUpdated` |
| `SyncEdge`         | Kalıcı yasaklamaları uç güvenlik duvarlarına gönderir ve çalışmayı kaydeder.                                         | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Bir adres herhangi bir yazımla kabul edilir ve kanonik biçimde saklanır
(`2001:DB8::1`, `2001:db8::1` olarak); geçersiz bir adres veya bir saniye
ile yüz yıl aralığının dışındaki bir süre `InvalidArgumentError` ile
reddedilir.

## Sayfalar ve çeviriler {#pages-and-translations}

Doğrulama, reddetme ve kuyruk sayfaları middleware tarafından oluşturulan
düz HTML'dir ve varsayılan olarak İngilizcedir. Bunları middleware'in
seçenekleriyle çevirin:

- `locale`: sayfaların ve CAPTCHA'nın dili (bir değer veya istek başına
  `(req, res) => value`); `<html lang>` içine yazılır. Sağdan sola yazılan
  bir dil (Arapça, İbranice, Farsça, ...) ayrıca `dir="rtl"` ayarlar.
- `texts`: `PAGE_TEXTS` anahtarlarıyla (`challenge.heading`,
  `rejection.message`, `queue.position`, ...) sayfa metinleri; dışarıda
  bıraktığınız bir anahtar İngilizce metnini korur.
- `captchaTexts`: CAPTCHA sürücülerinin metinleri (`image.label`,
  `pow.working`, `slider.hint`, ...; bkz. `FormOptions`).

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

`contactUrl`, yanlışlıkla engellenen kişiler için bir bağlantı ekler: bir
`http(s)` veya `mailto` URL'si ya da bir yol. `showReason: true`,
`minutely_limit` gibi neden kodunu sayfalara ve JSON'a ekler; bkz.
[Kararlar](how-it-works.md#verdicts). Kendi sayfalarınız için `Firewall`
nesnesini kendiniz çağırın ve kararını yanıtlayın; bkz.
[Middleware](middleware.md#answering-the-verdict-yourself).

## Ayrıca bkz. {#see-also}

- [Kurulum](installation.md).
- [Middleware](middleware.md): middleware'in seçenekleri.
- [Genişletme](extending.md#your-own-settings): kendi ayarlarınız.
