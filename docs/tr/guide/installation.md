# Kurulum

[Tüm dokümantasyon](README.md)

Bu kılavuz Shieldon'u bir Node.js uygulamasına kurar: paketi, tablolarını,
güvenlik duvarını ve middleware'i, bir proxy arkasındaki istemci adresini
ve zamanlanmış temizliği. Sonunda çalıştırılacak bir denetim ve Shieldon'u
güncelledikten sonra yapılacaklar yer alır. Express, Fastify, Koa ve diğer
framework'ler için bkz. [Framework'ler](frameworks.md).

## Gereksinimler {#requirements}

- Node.js 22.13 veya üzeri. Paket yalnızca ESM'dir, katı (strict)
  TypeScript ile yazılmıştır ve tür bildirimleriyle birlikte gelir.
- Çalışma zamanı bağımlılığı yoktur: Shieldon yalnızca `node:` yerleşik
  modüllerini ve global `fetch` işlevini kullanır.
- Kayıtlı kurallar, günlükler ve ayarlar için bir depo: `node:sqlite`
  (yerleşik) üzerinden SQLite ya da halihazırda kullandığınız sürücünün
  üzerine yazılan birkaç satırla MySQL, MariaDB veya PostgreSQL. Bkz.
  [Depolama](storage.md).
- Filtrelerin sayaçları için her sürecin paylaştığı bir sayaç deposu: SQL
  deposu veya her sürecin erişebildiği bir önbellek (tek bir sunucuda
  `FileCache`, sunucular arasında Redis veya Memcached üzerine bir
  adaptör). Süreç içi bir depo her süreci ayrı sayar; bu yüzden isteklerini
  süreçlere dağıtan bir istemci sınırların altında kalır.
- Görsel, iş kanıtı (proof-of-work) ve kaydırmalı (slider) CAPTCHA'lar için
  hiçbir şey gerekmez (herhangi bir görüntü kütüphanesi olmadan çizerler);
  Google reCAPTCHA ve Cloudflare Turnstile kendi anahtarlarına ihtiyaç
  duyar. Bkz. [CAPTCHA sürücüleri](captcha.md).

## Paketi kurun {#install-the-package}

```sh
npm install shieldon
```

## Tabloları oluşturun {#create-the-tables}

SQL depoları, PHP paketinin PDO depolarıyla aynı tabloları kullanır; böylece
bir PHP uygulaması ile bir Node uygulaması tek bir veritabanını
paylaşabilir. `SqlSchema` eksik olanı oluşturur ve gerisine dokunmaz; bu
yüzden onu her dağıtımda çalıştırın:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

Tablo öneki `Database` sınıfının ikinci argümanıdır (varsayılan olarak
`shieldon_`).

> **Güvenlik duvarı istek almadan önce tabloları oluşturun.** Kayıtlı
> kurallar her istekte okunur. Tablolar var olana kadar ve veritabanı her
> çöktüğünde, middleware'den geçen istekler denetlenmeden geçmek yerine
> bir hatayla başarısız olur: güvenlik duvarı kapalı başarısız olur (fail
> closed).

## Sunucunuzu koruyun {#protect-your-server}

Aşamaları, depoları ve `Firewall` nesnesini başlangıçta bir kez oluşturun
ve middleware'i uygulamanızın önüne koyun. Depoları SQLite'ta olan bir
`node:http` sunucusu:

<!-- test/plain-node-setup.test.ts runs this wiring. -->

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Güvenlik duvarının geçirdiği bir istek dinleyicinize ulaşır. Engellenen bir
istek 403 sayfası (doğrulama istendiğinde CAPTCHA ile birlikte) veya 503
kuyruk sayfası alır; istemci JSON isterse JSON alır. CAPTCHA formu
`/shieldon/challenge` adresine gönderilir ve onu çözen ziyaretçi istediği
sayfaya geri döner.

- Express veya connect ile bunun yerine aynı seçeneklerle
  `shieldonMiddleware()` kullanın ve rotalarınızdan önce ekleyin; bkz.
  [Framework'ler](frameworks.md).
- [Middleware](middleware.md) sayfası, oturum filtreleri için oturum
  kimliği, sayfaların dili ve bir Content-Security-Policy nonce'u gibi
  tüm seçenekleri listeler.
- İhtiyacınız olan aşamaları ekleyin: [honeypot](honeypot.md),
  [tarayıcı yoklamaları](scanner-probes.md), güvenilir tarayıcılar ve
  [Nasıl çalışır](how-it-works.md) sayfasındaki diğer kurallar ve
  filtreler. Bunları çalışmaları gereken sırayla `InspectionPipeline`
  sınıfına verin.
- Güvenlik duvarını rotalarınızdan ve statik dosyalarınızdan önce, ilk
  olarak ve her istekte çalıştırın: tarayıcı yoklamaları ve honeypot yalnızca
  kendilerine ulaşanı görür.

## Bir CDN veya yük dengeleyici arkasında {#behind-a-cdn-or-a-load-balancer}

Bir CDN veya yük dengeleyici arkasında bağlantı ziyaretçiden değil
proxy'den gelir. Shieldon'a bu söylenene kadar her ziyaretçi proxy'nin
adresine sahip olur: hepsi tek bir sayaç kümesini paylaşır, birkaç yoğun
dakika herkese doğrulama sunulmasına yol açar ve bir yasaklama proxy'ye,
dolayısıyla her ziyaretçiye düşer. Middleware'i gerçek trafiğin önüne
koymadan önce bunu ayarlayın:

- **Bir ucun arkasında** (Cloudflare, Amazon CloudFront, Google'ın yük
  dengeleyicisi, Azure Front Door) ziyaretçileri ona göre oluşturun:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Shieldon bu durumda istemcinin adresini ucun başlığından okur ve bunu
  yalnızca bağlantı ucun yayımlanmış adres aralıklarından geldiğinde yapar.
  Bkz. [Bir ucun arkasındaki gerçek istemci IP'si](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Kendi yük dengeleyicinizin veya ters proxy'nizin arkasında** onun
  adreslerini listeleyin: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  Shieldon `X-Forwarded-For` başlığını sağdan başlayarak bu adresleri
  atlayıp okur. Önünde ayrıca bir uç da varsa bkz.
  [Birden fazla sunucuda çalıştırma](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Fabrikayı middleware'e `visitors` olarak verin. Shieldon istemci IP'sini
kendisi okur: Express'in `trust proxy` ayarı ve benzer framework ayarları
okunmaz.

## Temizliği zamanlayın {#schedule-the-clean-up}

Bunları cron'dan veya bir zamanlayıcıdan, tek bir sunucuda çalıştırın;
asla isteklerde çalıştırmayın:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Kurulumu denetleyin {#check-the-setup}

Depoların yanıt verdiğini ve denetim hattının ne karar verdiğini görmek
için sunucuyla aynı yapılandırmaya sahip bir betikten güvenlik duvarına
uydurma bir istek gönderin:

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

Bunu çalıştırmak, gerçek bir istekte olduğu gibi o adres için bir istek
sayar.

## Shieldon'u güncelledikten sonra {#after-updating-shieldon}

`npm update shieldon` komutundan sonra:

1. Yeni tablolar ve sütunlar için `new SqlSchema(db).create()` çalıştırın
   (yukarıda anlatıldığı gibi her dağıtımda).
2. Nelerin değiştiğini görmek için [CHANGELOG.md](../../../CHANGELOG.md)
   dosyasını okuyun.

## Ayrıca bkz. {#see-also}

- [Nasıl çalışır](how-it-works.md): güvenlik duvarının her istekle ne
  yaptığı.
- [Middleware](middleware.md): middleware'in tüm seçenekleri.
- [Yapılandırma](configuration.md): her aşamanın seçenekleri.
