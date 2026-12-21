<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <strong>Türkçe</strong> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

JavaScript / TypeScript (Node.js) için bir web uygulama güvenlik duvarı:
[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core'un bir
uyarlaması.

Shieldon her isteği uygulamanızdan önce inceler. İstemediğiniz adresleri
ve tarayıcıları reddeder, arama motorlarını DNS üzerinden doğrular, her
istemcinin ne kadar hızlı ve ne kadar olağan dışı gezindiğini sayar ve
betik gibi görünenlere bir CAPTCHA gösterir. Bunu çözen bir ziyaretçi
gezinmeye devam eder; yüklenmeyi sürdüren bir betik ise kalıcı olarak
yasaklanabilir ve kalıcı yasaklamalar uç güvenlik duvarınıza
gönderilebilir.

Saf Node.js içinde çalışır: `node:http` için bir istek dinleyicisi ve bir
connect / Express middleware'i sunar; Fastify, Koa, Hono, NestJS ve
Next.js için tarifler içerir. Çalışma zamanı bağımlılığı yoktur (yalnızca
`node:` yerleşik modülleri), tür bildirimleriyle birlikte katı (strict)
TypeScript ile yazılmıştır ve PHP paketinin algılama mantığını,
varsayılanlarını, veri biçimlerini ve veritabanı şemasını korur; böylece
bir PHP uygulaması ile bir Node.js uygulaması tek bir veritabanını
paylaşabilir.

## Nasıl savunma yapar

![Shieldon katmanları: istekler önce yasaklı istemcileri düşüren uç engelleme listesinden (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), ardından isteğe bağlı olarak fail2ban çalıştıran sunucu katmanından, sonra da JavaScript / TypeScript (Node.js) uygulamanızın güvenlik duvarı middleware'i ve denetim hattından geçer; sonuç izin ver, 403 reddet, CAPTCHA doğrulaması veya 503 kuyruk kararıdır. Süresi dolan yasaklamalar uygulamada kalırken kalıcı yasaklamalar (yükseltme ile, varsayılan olarak kapalı) ve manuel yasaklamalar uca gönderilir ve fail2ban için bir günlüğe yazılır.](../docs/images/layers.svg)

Her istek, uygulamanızdaki aşamalardan oluşan bir hattan geçer. Kurallar
isteğin nasıl göründüğüne, filtreler ise istemcinin nasıl davrandığına
göre karar verir. Şüpheli bir istemci bir CAPTCHA ve geçici bir yasaklama
alır; devam eden bir istemci kalıcı olarak yasaklanabilir ve kalıcı
yasaklamalar uç güvenlik duvarınıza gönderilerek istemci daha sunucuya
ulaşmadan düşürülebilir. Önünde uç katmanı bulunmayan tek bir sunucuda
bunun yerine
[fail2ban](https://terrylinooo.github.io/shieldon.js/tr/guide/fail2ban.html)
bu istemcileri sunucunun kendi güvenlik duvarında düşürebilir. Bkz.
[Nasıl çalışır](https://terrylinooo.github.io/shieldon.js/tr/guide/how-it-works.html).

## Özellikler

- **[Kurallar](https://terrylinooo.github.io/shieldon.js/tr/guide/how-it-works.html#rules)**:
  IP izin ve red listeleri, kayıtlı yasaklamalar, kullanıcı
  aracıları (user agent), başlıklar ve ters DNS.
- **[Güvenilir tarayıcılar](https://terrylinooo.github.io/shieldon.js/tr/guide/how-it-works.html#rules)**:
  Google, Bing ve diğerleri DNS ile doğrulanır; taklitçiler reddedilir.
- **[Davranış filtreleri](https://terrylinooo.github.io/shieldon.js/tr/guide/how-it-works.html#filters)**:
  istek hızları, bir JavaScript çerezi, yönlendiren (referer), istemci
  başına oturumlar ve çevrimiçi ziyaretçiler.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/tr/guide/captcha.html)**:
  üçüncü taraf gerektirmeyen görsel, iş kanıtı (proof of work) veya
  kaydırmalı bulmaca ya da reCAPTCHA ve Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/tr/guide/honeypot.html)**:
  JavaScript kodunuza gizlenen tuzak URL'ler, bunları isteyen
  tarayıcıları yasaklar.
- **[Tarayıcı yoklamaları](https://terrylinooo.github.io/shieldon.js/tr/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` ve tarayıcıların denediği diğer yollar
  reddedilir; denemeye devam eden bir tarayıcı yasaklanır.
- **[Kural bileşenleri](https://terrylinooo.github.io/shieldon.js/tr/guide/rule-components.html)**:
  hattınız için bir sıralama denetimi ve kod yazmadan veriden oluşturulan
  aşamalar.
- **[Uç güvenlik duvarları](https://terrylinooo.github.io/shieldon.js/tr/guide/edge-firewalls.html)**:
  kalıcı yasaklamalar Cloudflare, AWS WAF, Google Cloud Armor veya Azure
  WAF'a gönderilir.
- **[Uyarılar](https://terrylinooo.github.io/shieldon.js/tr/guide/alerts.html)**:
  taşma korumalı (flood protection) Slack, Discord ve Telegram
  bildirimleri.
- **[Çalışma zamanı ayarları ve eylemler](https://terrylinooo.github.io/shieldon.js/tr/guide/configuration.html#run-time-settings)**:
  adresleri yasaklayın, izin verin, yasaklarını kaldırın ve sınırları
  yeni bir dağıtım (deploy) yapmadan değiştirin.
- **[Depolama](https://terrylinooo.github.io/shieldon.js/tr/guide/storage.html)**:
  yerleşik SQLite; sürücünüzün üzerine yazılan birkaç satırla MySQL ve
  PostgreSQL ya da sayaçlar için herhangi bir önbellek.
- **[Birden fazla sunucu](https://terrylinooo.github.io/shieldon.js/tr/guide/several-servers.html)**:
  paylaşılan depolar, tek bir zamanlanmış senkronizasyon, sürece özgü
  durum yok.

## Gereksinimler

- Node.js 22.13 veya üzeri (yalnızca ESM).
- Çalışma zamanı bağımlılığı yok.
- Kurallar için bir depo: `node:sqlite` üzerinden SQLite ya da
  sürücünüz üzerinden MySQL, MariaDB veya PostgreSQL; ayrıca tüm
  süreçlerin paylaştığı bir sayaç deposu.

Ayrıntılar için
[Kurulum](https://terrylinooo.github.io/shieldon.js/tr/guide/installation.html#requirements)
sayfasına bakın.

## Hızlı başlangıç

Paketi kurun:

```sh
npm install shieldon
```

Güvenlik duvarını bir `node:http` sunucusunun önüne yerleştirin. Buradaki
depolar `node:sqlite` üzerinden SQLite kullanır; MySQL, PostgreSQL ve
önbellekler için
[Depolama](https://terrylinooo.github.io/shieldon.js/tr/guide/storage.html)
sayfasına bakın.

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
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Güvenlik duvarının geçmesine izin verdiği bir istek dinleyicinize ulaşır.
Engellenen bir istek bir 403 sayfası (doğrulamaya yönlendirildiyse
CAPTCHA ile birlikte) veya bir 503 kuyruk sayfası alır; istemci JSON
isterse JSON döner. CAPTCHA'yı çözen bir ziyaretçi istediği sayfaya geri
döner.

Express veya connect ile bunun yerine middleware'i, rotalarınızdan önce
kullanın:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Bir CDN veya yük dengeleyici arkasındaysanız önce güvenlik duvarına bunu
bildirin (`visitors: new VisitorFactory({ trustedProxies: [...] })` ya da
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`); aksi halde her
ziyaretçi proxy'nin adresi gibi görünür ve proxy'nin kendisi yasaklanır;
bkz.
[Kurulum](https://terrylinooo.github.io/shieldon.js/tr/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Temizliği (`PruneExpired`, `counters.prune()`) tek bir sunucuda
zamanlayın.

[Kurulum](https://terrylinooo.github.io/shieldon.js/tr/guide/installation.html)
her adımı ayrıntılı olarak anlatır,
[Framework'ler](https://terrylinooo.github.io/shieldon.js/tr/guide/frameworks.html)
ise Express, Fastify, Koa, Hono, NestJS ve Next.js kullanımını gösterir.

## Dokümantasyon

[Dokümantasyon dizini](https://terrylinooo.github.io/shieldon.js/tr/guide/)
her belgeyi açıklar.

- **Başlarken:** [Kurulum](https://terrylinooo.github.io/shieldon.js/tr/guide/installation.html),
  [Nasıl çalışır](https://terrylinooo.github.io/shieldon.js/tr/guide/how-it-works.html),
  [Yapılandırma](https://terrylinooo.github.io/shieldon.js/tr/guide/configuration.html),
  [Middleware](https://terrylinooo.github.io/shieldon.js/tr/guide/middleware.html),
  [Framework'ler](https://terrylinooo.github.io/shieldon.js/tr/guide/frameworks.html).
- **Koruma:** [Kural bileşenleri](https://terrylinooo.github.io/shieldon.js/tr/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/tr/guide/honeypot.html),
  [Tarayıcı yoklamaları](https://terrylinooo.github.io/shieldon.js/tr/guide/scanner-probes.html),
  [Başka siteler için yapılan istekleri yasaklama](https://terrylinooo.github.io/shieldon.js/tr/guide/cross-site-bans.html),
  [JavaScript çerezi](https://terrylinooo.github.io/shieldon.js/tr/guide/javascript-cookie.html),
  [CAPTCHA sürücüleri](https://terrylinooo.github.io/shieldon.js/tr/guide/captcha.html).
- **Operasyonlar:** [Depolama](https://terrylinooo.github.io/shieldon.js/tr/guide/storage.html),
  [Uyarılar](https://terrylinooo.github.io/shieldon.js/tr/guide/alerts.html),
  [Uç güvenlik duvarları](https://terrylinooo.github.io/shieldon.js/tr/guide/edge-firewalls.html),
  [fail2ban ile sunucuda engelleme](https://terrylinooo.github.io/shieldon.js/tr/guide/fail2ban.html),
  [Birden fazla sunucuda çalıştırma](https://terrylinooo.github.io/shieldon.js/tr/guide/several-servers.html),
  [Bilinen sınırlamalar](https://terrylinooo.github.io/shieldon.js/tr/guide/known-limitations.html).
- **Yerleşik aşamaların ötesinde:** [Genişletme](https://terrylinooo.github.io/shieldon.js/tr/guide/extending.html).

[PORTING.md](../PORTING.md) her PHP dosyasını TypeScript karşılığıyla
eşleştirir ve PHP'den bilinçli olarak yapılan her farkı listeler.
[CHANGELOG.md](../CHANGELOG.md) sürüm başına değişiklikleri listeler.

## Diğer diller için

- [PHP](https://github.com/terrylinooo/shieldon): birinci sınıf Laravel
  entegrasyonu ve yönetim paneli sunan orijinal sürüm
  ([dokümantasyon](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Geliştirme

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

Dokümantasyon sitesi `docs/` dizinindedir: orada `npm run docs:dev`
siteyi sunar, `npm run docs:check -- <code>` ise bir çeviriyi denetler.

## Yazar

**Terry Lin** tarafından oluşturuldu — [terryl.in](https://terryl.in) · [Blog (Türkçe)](https://terryl.in/tr/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Lisans

MIT, bkz. [LICENSE](../LICENSE).
