<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; `Shieldon.create()` ile
ise "Depolamayı seçme" bölümündeki `trustedProxies` anahtarı); aksi halde her
ziyaretçi proxy'nin adresi gibi görünür ve proxy'nin kendisi yasaklanır;
bkz.
[Kurulum](https://terrylinooo.github.io/shieldon.js/tr/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Temizliği (`PruneExpired`, `counters.prune()`) tek bir sunucuda
zamanlayın.

[Kurulum](https://terrylinooo.github.io/shieldon.js/tr/guide/installation.html)
her adımı ayrıntılı olarak anlatır,
[Framework'ler](https://terrylinooo.github.io/shieldon.js/tr/guide/frameworks.html)
ise Express, Fastify, Koa, Hono, NestJS ve Next.js kullanımını gösterir.

## Depolamayı seçme

Her şeyin nerede tutulacağı, PHP paketinin `config/shieldon.php` dosyasında
olduğu gibi bir yapılandırma tercihidir: her tablo için tek bir `database`
(kurallar, günlükler, ayarlar, uç durumu ile panelin hesapları, iki aşamalı
doğrulama politikası ve oturumları), filtrelerin sayımları ve hız sınırları
için `counters`, panelde oturum açmalar için `panel.sessions`.
`Shieldon.create()` her depoyu bu yapılandırmadan oluşturur ve onları, ihtiyaç
duyan Firewall ve middleware parçalarıyla birlikte geri verir; hiçbir şey
global değildir, uygulama aldığını kendisi bağlar. Yapılandırmanın kapsamadığı
her şey için, yukarıdaki örneklerde olduğu gibi her depoyu kendi kurucusuyla
(constructor) oluşturmak geçerli yol olmaya devam eder.

Paketin `node:sqlite` ile açtığı bir SQLite dosyası:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

Güvenlik duvarı `shieldon.pipeline`'ı, yani bir `ArrangedPipeline`'ı
çalıştırır: yapılandırılan `stages`, bunların dışarıda bıraktığı Shieldon'un
kendi aşamaları (kapalı olarak) ve panelde oluşturulan bileşenler, panelin
Rule components sayfasının kaydettiği sırayla ve anahtarlarla (switch) yer
alır. Her istek kayıtlı ayarları (ve bir bileşen açıkken bileşenler tablosunu)
okur; aşamalar yalnızca kendileri ya da açık olan bileşenler değiştiğinde
yeniden oluşturulur. Böylece panelde yapılan bir değişiklik, ister bu süreç
ister aynı veritabanını kullanan başka bir süreç tarafından yapılsın, yeniden
başlatma gerekmeden bir sonraki istekten itibaren geçerli olur. Bileşenler de
veritabanında tutulur (`migrate()`'in oluşturduğu `components` tablosu,
`SqlComponentRepository`); `driver: 'memory'` ile bileşenler dahil her şey
yalnızca bu sürece aittir. Kapalı bir aşama hiçbir zaman oluşturulmaz. Geçici
bir yasaklamanın süresi de kayıtlı `bans.temporary_seconds` değeridir
(Settings sayfası; `firewall({ banSeconds })` bunu geçersiz kılar). `stages`
verilmezse yapılandırma, PHP paketinin varsayılan listesini çalıştırır
(`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`, `honeypot`,
`probes`, `user_agent`, `header`, `frequency`).

Uygulamanın kendi aşaması `stages` içine kendi kimliğiyle (id) girer: bir
örnek (instance) ya da yalnızca aşama açıkken çağrılan bir fabrika (factory).
Statik bir `describe()` metoduna sahip bir aşama sınıfı, oluşturulmadan panele
adını, kararlarını ve maliyetini bildirir:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

Aynı nesneler hâlâ elle de oluşturulabilir: kendi oluşturduğunuz aşamalardan
bir `InspectionPipeline`, size ait bir `Firewall` içinde. Bu durumda panel o
hattı yalnızca tanımlar (`panelOptions({ pipeline })`): Rule components
sayfasındaki sıra ve anahtarlar ona ulaşmaz ve System sayfası bu konuda
uyarır. `panelOptions({ pipeline })`, listelemesi ve deneme çalıştırması (dry
run) yapması için panele yapılandırılan `components`, `traps` ve `routes`
değerlerini verir.

Uygulamanın fabrikası, kendisi için oluşturulduğu ayarları ve düzeni alır;
panelin deneme çalıştırması fabrikayı yeniden çağırmak yerine güvenlik
duvarının oluşturduğu aşamaları yeniden kullanır. Shieldon'un kendi
aşamalarından birinin kimliği (`ip`, `header`...) altına konan bir fabrika ya
da örnek, o aşamanın nasıl oluşturulduğunu değiştirir; panel ise onu yine o
kimliğe sahip Shieldon aşaması olarak listeler.

MySQL, MariaDB veya PostgreSQL uygulamanın kendi bağlantısı üzerinde çalışır:
`mysql2` veya `pg` üzerine yazılmış,
[Depolama](https://terrylinooo.github.io/shieldon.js/tr/guide/storage.html#sql-stores)
sayfasındaki `SqlConnection` adaptörü (PostgreSQL için `driver: 'pgsql'`):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Sayaçlar ve panelin oturumları, Redis gibi her sürecin paylaştığı bir
önbelleğe konabilir; kurallar ise veritabanında kalır (bir önbellek onları
silebilir). Herhangi bir `Cache` işe yarar: uygulamanın kullandığı istemcinin
üzerine yazılan birkaç satır yeterlidir.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

Bir uç ağının veya yük dengeleyicinin arkasında, `trustedProxies` bunu
güvenlik duvarı ve panel için tek seferde bildirir (PHP paketindeki
`shieldon.trusted_proxies`): `shieldon.visitors`, yani hem `middleware()` hem
de `panelOptions()`'ın verdiği `VisitorFactory`, ön ayarın (preset)
yayımlanmış aralıklarına (`VisitorFactory.forEdge()`; `rangesDirectory`
güncellenmiş aralıkları içeriyorsa oradakilere) ve `proxies` değerine güvenir
ve istemcinin adresini uç katmanın başlığından okur. Panelin Edge sayfaları ve
System sayfası bu ön ayarı gösterir; böylece güvenlik duvarıyla hiçbir zaman
çelişmezler:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Panelin Edge firewalls sayfasında kurulan uç güvenlik duvarları (statik
ayarlardaki ya da panelden kaydedilen `edge.*`) `shieldon.runEdgeSync()`
tarafından gönderilir: bunu zamanlanmış bir işten çalıştırın. Bu metot,
`edge.drivers` listesindeki sürücüler üzerinde bir `SyncEdge`
(`shieldon.syncEdge()`) oluşturur, her çalıştırmanın ne yaptığını Edge
sayfaları için saklar, "Dry run" anahtarına (`edge.dry_run`) uyar ve
`edge.skip_trusted_bots` açıkken güvenilir tarayıcı aşamasının doğruladığı
tarayıcıları, Edge blocklist sayfasının gösterdiği gibi uç katmanın dışında
tutar. "Sync soon after each ban or unban" (`edge.sync_on_change`) için
`shieldon.edgeSyncOnChange()`'in dinleyicilerini, güvenlik duvarının ve
eylemlerin (`BanIp`, `UnbanIp`, ...) olay gönderdiği `EventDispatcher`'a
verin: anahtar açık olduğu sürece, bir değişiklik dalgasından birkaç saniye
sonra bu süreçte tek bir senkronizasyon çalıştırır.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` her şeyi bu süreçte tutar; yeniden başlatmada
kaybolur ve süreçler arasında paylaşılmaz: yalnızca testler ve demolar
içindir.

Tek sunucu mu, birden fazla mı:

- `sqlite` tek bir ana makinedir: yerel diskindeki tek bir dosya, yalnızca o
  makinenin süreçleri için (bir ağ paylaşımında değil).
- `mysql` ve `pgsql`, bağlanan her sunucu tarafından paylaşılır: kurallar,
  yasaklamalar, günlükler, hesaplar ve varsayılan olarak sayaçlar ile
  oturumlar. Bunların sayaçları (`SqlCounterStore`) atomik olarak sayar;
  böylece birden fazla sunucudaki yarışan istekler hiçbir sayımı kaybetmez.
- `cache` sayaçları ve oturumları o önbelleği kullanan her süreç tarafından
  paylaşılır, ancak `CacheCounterStore` atomik değildir: aynı anda gelen iki
  istek bir kez sayılabilir. Paylaşılan bir MySQL veya PostgreSQL
  veritabanında `database` sayaçları zaten paylaşılır ve kesindir; önbellek,
  yükü veritabanından almak içindir.
- `memory` sayaçları veya oturumları, veritabanı paylaşılsa bile süreç
  başınadır: her süreç kendi başına sayar ve bir oturum açma yalnızca onu açan
  süreçte geçerlidir.

Önbellek anahtarları `shieldon.` ile başlar: tek bir Redis üzerindeki iki
uygulamanın her birinin ayrı bir veritabanına (`SELECT`) ya da elle
oluşturulmuş, `prefix` değerine sahip kendi `CacheCounterStore` ve
`CacheSessionStore` depolarına ihtiyacı vardır. `migrate()` her tabloyu
oluşturur; bu depolar bir önbellekteyken `counters` ve `panel_sessions`
tabloları da buna dahildir (boş kalırlar). Honeypot'un `requestedBans` değeri
`firewall()` tarafından oluşturulmaz: bunu `shieldon.stores.rules` üzerinden
kendi seçenekleri içinde verin.

| Anahtar                                                                                        | Değerler                                                    | Varsayılan                                                                |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                        | bağlantının sürücüsü ya da `path` verildiyse `sqlite`; aksi halde zorunlu |
| `database.path`                                                                                | SQLite dosyası                                              | `sqlite` için zorunlu (ya da bir `connection`)                            |
| `database.connection`                                                                          | uygulamanın `SqlConnection`'ı                               | `mysql` ve `pgsql` için zorunlu                                           |
| `database.prefix`                                                                              | tablo öneki                                                 | `shieldon_`                                                               |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                               | `database` (bellek veritabanıyla `memory`)                                |
| `counters.cache`                                                                               | uygulamanın `Cache`'i                                       | `cache` için zorunlu                                                      |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | panelin seçenekleri                                         | `PanelOptions` ile aynı; `secretKey` olmadan panel olmaz                  |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                               | `counters.driver` ile aynı                                                |
| `panel.sessions.cache`                                                                         | uygulamanın `Cache`'i                                       | `cache` için zorunlu                                                      |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (ya da `gcp`), `azure`        | yok: bağlantının adresi istemcinin adresidir                              |
| `trustedProxies.proxies`                                                                       | adresler ve CIDR aralıkları                                 | yok                                                                       |
| `trustedProxies.rangesDirectory`                                                               | `EdgeRanges.write()`'ın güncellenmiş aralıkları tuttuğu yer | Shieldon ile gelen aralıklar                                              |

Uygulamaya ait bir nesne gerektirmeyen sürücüler ortam değişkenlerinden de
gelebilir: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`, `SHIELDON_DB_PREFIX`,
`SHIELDON_COUNTERS_DRIVER`, `SHIELDON_PANEL_SESSIONS_DRIVER`,
`SHIELDON_PANEL_PATH`, `SHIELDON_PANEL_SECRET_KEY`,
`SHIELDON_PANEL_SESSION_MINUTES` ve `SHIELDON_TRUSTED_PROXY_PRESET`.
Yapılandırmanın belirlediği bir anahtar kendi değişkenine, değişken de
varsayılana üstün gelir: kod gerekeni söyler, dağıtım gerisini doldurur.
Veritabanının nerede olduğu tek bir anahtar sayılır: yapılandırma bir sürücü,
yol ya da bağlantı belirttiğinde `SHIELDON_DB_DRIVER` okunmaz;
`SHIELDON_DB_PATH` ise yalnızca yapılandırmanın dosya belirtmeden adlandırdığı
bir `sqlite` sürücüsüne dosyasını verir. Boş bir değişken ya da boş bir
`panel.secretKey` ayarlanmamış sayılır. Reddedilen bir yapılandırma ilgili
anahtarı ve sorun bir değişkendeyse o değişkeni de adıyla belirtir
(`database.connection is required for driver mysql: ...`); gizli bilgi
içerebilecek bir değeri asla göstermez. `console.log(shieldon)` gizli anahtarı
göstermez: denetlenmiş yapılandırma özeldir ve hangi sürücülerin seçildiğini
`shieldon.drivers` söyler.

Komut satırı aynı yapılandırmayı okur: aynı anahtarlardan oluşan bir JSON
dosyası (`--config shieldon.json`) ya da yalnızca değişkenler. Yalnızca
veritabanını ve `panel.sessions`'ı okur (`SHIELDON_DB_*` ve
`SHIELDON_PANEL_SESSIONS_DRIVER` değişkenleriyle birlikte): panelin gizli
anahtarı ve sayaçlar sunucuya aittir; bu sayede paylaşılan bir `shieldon.json`
bunlar olmadan da bir kabukta çalışır. Komuta verilmeyen bir önbellekteki
oturumlar dışarıda kalır; yine de yeni bir parola bunları sonlandırır, çünkü
her oturum, açılırken kullanılan parolanın bir parmak izini saklar.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Bir JSON dosyası bağlantı tutamaz; bu yüzden MySQL ve PostgreSQL için uygulama
komutu, bağlantıyı ona veren kendi betiğinden çalıştırır:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Yönetim paneli (önizleme)

Paket, Shieldon 3.x'in yönetim panelini içerir: PHP paketiyle aynı React ön
yüzü, derlenmiş olarak paketin içinde gelir (bunun için çalıştırılacak bir
Node aracı yoktur) ve bu paket tarafından sitenizin bir yolu altında,
varsayılan olarak `/shieldon` altında sunulur. Bu önizleme şunları sunar:
giriş sayfası, panelin sayfaları ve derlenmiş dosyaları; oturum açma (bir
parola, ardından bir kimlik doğrulama uygulamasından gelen kod ya da bir
kurtarma kodu); Account sayfası (parola, iki aşamalı doğrulama, kurtarma
kodları) ve salt okunur sayfalar: Dashboard, Rules, Logs, Audit log, Users,
Settings ve System sayfaları, Edge firewalls sayfaları (her sağlayıcının
kurulumu, bir bağlantı testi, tuttuğu ya da beklediği adresler ve uç ağlarının
aralıkları) ve Rule components sayfası (sıralamasındaki sorunlarla birlikte
hat, bir isteğin deneme çalıştırması ve bir yol test aracıyla birlikte
tarayıcı yoklamaları). System sayfasının sağlık denetimleri, PHP paketindeki
`shieldon:doctor` denetimlerinden burada geçerli olanlardır: her depo bir
okumaya yanıt verir (hesaplar, oturumlar, iki aşamalı doğrulama politikası,
kurallar, günlükler, denetim günlüğü ve uç senkronizasyon durumu), sayaç
deposu sayar, kayıtlı kimlik bilgileri gizli anahtarla açılır, güvenlik
duvarının hattı oluşturulur ve sıralaması sıralama denetiminden geçer; ayrıca
henüz bir Owner yoksa (`npx shieldon admin create` çalıştırın), sayaçlar tek
bir sürecin belleği ya da tek bir SQLite dosyasıysa, `edge.dry_run` açıksa ve
listelenen bir uç güvenlik duvarı henüz senkronize olmamışsa uyarılar verir.
Kuralları, ayarları, hesapları, bileşenleri ve uç katmanı panelden değiştirmek
sonraki sürümlerde gelecek.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Express veya connect ile: `app.use(shieldonPanelMiddleware(panel))`; bu,
panelin yolu dışındaki her isteği iletir. Her ikisinin de aynı istemci
adresini görmesi için panele güvenlik duvarının `visitors` değerini (güvenilir
proxy'lerinizle bir `VisitorFactory`) verin; Edge sayfası,
`VisitorFactory.forEdge()` ile oluşturulmuş bir fabrikanın ön ayarını gösterir
(`Shieldon.panelOptions()` yapılandırılanı verir).

Rule components sayfası güvenlik duvarının kendi hattını gösterir ve düzenler:
güvenlik duvarının çalıştırdığı `ArrangedPipeline`'ı panele `pipeline` olarak
verin (`Shieldon.panelOptions()` bunu yapar); sayfanın kaydettiği sıra ve
anahtarlar bir sonraki istekten itibaren geçerli olur. Aşamaları, bileşenleri
(`ComponentRepository`: veritabanında `SqlComponentRepository`, bellekte
`InMemoryComponentRepository`), honeypot `traps` ve `routes` değerleri hattın
kendisine aittir; deneme çalıştırması ve yoklama test aracı da bunları
kullanır. Panel bu durumda hattın ayarlarını okur; bu yüzden panelin
`settings` ve `staticSettings` değerlerini vermeyin. Elle oluşturulmuş bir
`InspectionPipeline` orada yalnızca tanımlanır: sıra ve anahtarlar ona ulaşmaz
ve System sayfası bu konuda uyarır; listelemesi ve deneme çalıştırmasında
çalıştırması için panele o hattın `components`, `traps` ve `routes`
değerlerini verin.

Panelin kendi hesapları vardır. İlk Owner yalnızca komut satırında
oluşturulur, asla web üzerinden değil:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

Parola, ekrana yansıtılmadan iki kez sorulur (betikler için `--password-stdin`
bunun yerine standart girdiden okur). Komut ayrıca "Depolamayı seçme"
bölümündeki yapılandırmayı (`--config shieldon.json`, `SHIELDON_DB_*`
değişkenleri ya da MySQL ve PostgreSQL için `shieldonCli()` ile uygulamanın
kendi betiği), varsayılan dışa aktarımı panelin seçenekleri olan bir modülü ya
da bunlara çözümlenen bir fonksiyonu da okur: komut bu durumda onun `accounts`
(ve `sessions`, `hasher`) değerlerini kullanır. `npx shieldon admin --help`
her görevi ve seçeneği listeler. Parolalar 600 000 yinelemeli
PBKDF2-HMAC-SHA256 ile saklanır. Yeni bir parola, eskisiyle açılmış her
oturumu, sunucu oturumlarını hangi depoda tutuyorsa (kendi belleği dahil)
orada sonlandırır: her oturum, açılırken kullanılan parola özetinin bir parmak
izini saklar ve panel bunu her istekte denetler.

Oturum açma panelin sözleşmesine uyar: yanlış parolalar kullanıcı adı ve adres
başına (dakikada 5) ve adres başına (20), yanlış kodlar ise hesap başına (tek
bir adresten dakikada 5, tüm adreslerden 15 dakikada 15) sınırlanır; yeni bir
parola aynı istekte mevcut parolayı gerektirir; iki aşamalı doğrulamayı açıp
kapatmak ve yeni kurtarma kodları almak, son 15 dakika içinde girilmiş
parolayı (ya da bir kodu) gerektirir. Her oturum açma ve hesap olayı, Audit
log sayfasının listelediği denetim günlüğüne gider; `shieldon admin`'in
yaptığı her değişiklik (create, password, reset-2fa) de komut satırından
yapılmış olarak oraya gider: `SqlAuditStore` bunu `panel_audit` tablosunda
tutar (`PanelSqlSchema` oluşturur), `InMemoryAuditStore` ise bu sürecin
belleğinde en yeni 10 000 kaydı tutar. `audit` seçeneği ve türleri, panelin
denetim günlüğü tamamlanana kadar deneyseldir: küçük (minor) bir sürümde
değişebilirler. `Shieldon.create()` ile `panelOptions()`, bu depoların her
birini yapılandırmadan, güvenlik duvarının `ArrangedPipeline`'ı ve `visitors`
değeriyle birlikte verir; böylece Edge sayfası `trustedProxies`'in ön ayarını
gösterir. Sayfalar 15 dilin tamamında bu paketten söz eder (uygulamanın statik
ayarları ve hattı, `npx shieldon` komutları, Node.js), PHP paketinin
`config/shieldon.php`, `.env` veya `php artisan` öğelerinden değil; tek
istisna, ön yüzün mesajları yerine bileşenlerinde yazdığı ve sözleşmenin
sonraki bir aşamada çözeceği üç yerdir: ilk Owner oluşana kadar giriş
sayfasındaki kurulum ipucunda `php artisan shieldon:admin create` yazar (bunun
yerine yukarıdaki `npx shieldon admin create` komutunu çalıştırın); System
sayfasının yedek yapılandırma yolu ve API keys sayfasının MCP kurulum komutu
(bu uyarlamanın henüz sunmadığı sayfalar ya da durumlar) ise
`config/shieldon.php` ve `composer require laravel/mcp` adlarını verir.
[PANEL.md](../PANEL.md) bunları listeler. [PANEL.md](../PANEL.md), ön yüzün
PHP deposundan nasıl kopyalanıp derlendiğini ve bu sunucunun PHP sunucusundan
nerede ayrıldığını anlatır.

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

Dokümantasyon sitesi `docs/` dizinindedir: orada `npm run docs:dev`
siteyi sunar, `npm run docs:check -- <code>` ise bir çeviriyi denetler.

## Yazar

**Terry Lin** tarafından oluşturuldu — [terryl.in](https://terryl.in) · [Blog (Türkçe)](https://terryl.in/tr/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Lisans

MIT, bkz. [LICENSE](../LICENSE).
