# Honeypot

[Tüm dokümantasyon](README.md)

Tarama araçları bir sitenin betiklerinden API uç noktalarını çekip dener.
Honeypot onlara bulabilecekleri bazı uç noktalar verir: derlenmiş
JavaScript'inizde gizlenmiş, ödeme, sipariş ve hesap uç noktaları gibi
görünen ve hiçbir insanın asla istemeyeceği tuzak URL'ler. Bu sayfa
bunlardan biri istendiğinde ne olduğunu, yasaklama olmadan reddedilen
istekleri, tuzakların nasıl kurulacağını ve çalışır durumda nasıl
tutulacaklarını kapsar.

![Honeypot: TrapGenerator tuzak yollarını shieldon-honeypot.json dosyasına yazar; derleme süreciniz bunları adlandıran tuzak kodunu derlenmiş JavaScript'e koyar; bir tuzağı isteyen tarama aracı reddedilir ve yasaklanır, siteler arası bir tarayıcı isteği ise varsayılan olarak reddedilir ancak yasaklanmaz.](../../images/honeypot.svg)

## Bir tuzak ne yapar {#what-a-trap-does}

Bir tuzağa herhangi bir yöntemle yapılan istek reddedilir ve adres
`banSeconds` süresince (86.400, yani bir gün; kalıcı için `null`, ki bu onu
[uç güvenlik duvarlarına](edge-firewalls.md) da gönderir; süresi dolan bir
yasaklama uygulamada kalır) yasaklanır. Kararın nedeni `honeypot`'tur ve
yasaklama `honeypot_ban` olarak [uyarı](alerts.md) gönderir.

Aşama yalnızca yasaklamayı ister: bunu saklaması için `Firewall`'a bir
`RequestedBans` verin. Bu olmadan her tuzak isteği reddedilir, o kadar.

## Yasaklamayan istekler {#hits-that-do-not-ban}

Bazı istekler yasaklama olmadan reddedilir, böylece kimse honeypot'u kendi
ziyaretçilerinize karşı kullanamaz:

- Sitenin kendi betiğinin yaptığı bir fetch olmayan tarayıcı isteği:
  yalnızca `Sec-Fetch-Site` `same-origin` (veya `none`), `Sec-Fetch-Dest`
  `empty`, `Sec-Fetch-Mode` `cors` (veya `same-origin`) olan ve
  `Sec-Purpose` içermeyen istekler yasaklanır. Başka bir sitede bir tuzağı
  işaret eden bir `<img>`, bir tuzağa verilen bağlantı ve kullanıcılarınızın
  gönderdiği HTML'deki bir `<a ping>` veya `<link rel=prefetch>` kimseyi
  yasaklamaz. Bu başlıkların hiçbirini içermeyen bir istek (tarama
  araçları, betikler, komut satırı istemcileri), `Sec-Purpose` (bir
  prefetch veya prerender) göndermediği sürece yasaklanır.

  Başlıklar istemcinin kendi beyanıdır: her istekle
  `Sec-Fetch-Site: cross-site` gönderen bir tarama aracı yasaklamadan
  kurtulur. Bir tuzağa yaptığı her istek yine reddedilir, ancak adresi
  sitenin geri kalanı için yasaklanmaz. Yine de yasaklamak için
  `banCrossSite: true` verin: o zaman `Sec-Fetch-Site: cross-site` veya
  `same-site` diyen bir istek, diğer başlıkları ne derse desin yasaklar.
  Bedeli, varsayılanın önlediği saldırıdır: ziyaretçilerinizin açtığı
  herhangi bir sayfa bir `<img>` içine bir tuzak koyup onları
  yasaklatabilir. Bir tuzak betiklerinizde gizlidir, bu yüzden bir sayfanın
  onu bulmak için paketinizi (bundle) okuması gerekir; bkz.
  [Başka siteler için yapılan istekleri yasaklama](cross-site-bans.md).

- Dahili bir adres (loopback, private, CGNAT). `VisitorFactory`'nin
  güvenmediği bir proxy'nin arkasında her istemci proxy gibi görünür; onu
  yasaklamak herkesi yasaklamak olur. Önce proxy'lerinize güvenin (bkz.
  [Kurulum](installation.md#behind-a-cdn-or-a-load-balancer)).

## Kurulum {#setting-it-up}

1. Tuzak dosyasını bir kez oluşturun ve uygulamayla birlikte tutun
   (commit'leyin veya sunucuda yazıp dağıtımlar arasında koruyun):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Bu işlem `/api/v2/orders/8507519/refund` veya
   `/api/internal/invoices/9447806/pdf` gibi yolları, PHP paketinin
   `shieldon-honeypot.json` dosyasıyla aynı biçimde yazar. Uygulamanızın
   bir rotasının yanıtladığı yolları tuzak olarak kullanmamak için `generate()`'e
   `allowed: (path) => boolean` verin.

2. `HoneypotRule`'u denetim hattına, IP kuralının ve kayıtlı kuralların
   altına koyun ve `Firewall`'a bir `RequestedBans` verin:

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. Tuzakları, tarama araçlarının uç nokta aradığı derlenmiş
   betiklerinize koyun. `(await traps.load())?.traps` bunları listeler
   (dosya yoksa veya kullanılamıyorsa `null`); her `Trap` nesnesinin bir
   `path` değeri ve bir uç nokta adı gibi okunan bir `name` değeri
   (`ordersRefund`) vardır. Bunları ön yüzünüzün yan etkileri için içe
   aktardığı bir modüle yazın, böylece paketleyici (bundler) onu korur:

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   Bu kod asla çağrılmaz: hiçbir şey çalıştırmaz ve hiçbir istek yapmaz.

4. Dağıtımı yapın ve her isteği, hangi yöntemle gelirse gelsin, güvenlik
   duvarından geçirin: bir tuzak hiçbir rotanızla eşleşmez, bu yüzden
   middleware yönlendiricinizin 404 yanıtından önce çalışmalıdır.

## Tuzakları yönetme {#managing-the-traps}

`await traps.problem()` bir tuzak dosyasının neden kullanılamadığını
söyler veya `null` döndürür; `await traps.exists()` dosyanın var olup
olmadığını söyler. Tuzakları değiştirmek (rotate) için yeni bir dosya
yazın, ön yüzü yeniden derleyin ve ikisini birlikte dağıtın. Aşama yeni
veya düzenlenmiş bir tuzak dosyasını bir sonraki istekte okur (istek başına
bir `stat()` ve dosya değiştiğinde bir ayrıştırma). Tuzak dosyası olmadan
aşama herkesi geçirir.

Dosya düz JSON'dır, bu nedenle yolları elle de düzenleyebilirsiniz; bir
yol harf, rakam, `.`, `_`, `~` ve `-` karakterlerinden oluşan iki ila on
iki segmentten oluşmalıdır. İstekler küçük harfe çevrilerek eşleştirilir,
bu yüzden `/API/V2/...`, `/api/v2/...` tuzağıdır.

## Sırada nerede yer alır {#where-it-sits-in-the-order}

`HoneypotRule`'u IP kuralının, kayıtlı kuralların ve güvenilir
tarayıcıların altında tutun (aksi halde
[sıralama denetimi](rule-components.md#the-order-check) uyarır): izin
verilen bir adres ve betikleri işleyip bulduğu bir URL'yi izleyebilen
güvenilir bir tarayıcı bunu atlar.

Güvenilir tarayıcılar aşamasının doğrulayamadığı (sorgu bütçesi tükendiği
veya DNS başarısız olduğu için) bir arama motoru botunun user agent'ını
iddia eden bir istemci, `crawlers` verdiğinizde en fazla 10 dakika
yasaklanır; bunlar olmadan veya üstte sahtekârları reddeden bir güvenilir
tarayıcılar aşaması olmadan iddiayı hiçbir şey denetlemez ve istemci
herkes gibi yasaklanır. Halihazırda geçici yasaklama altında olan bir
ziyaretçi, herhangi bir sayfada olduğu gibi bir tuzakta da doğrulama
sayfasını alır: yasaklama geçici yasaklamadan sonra gelir. Kendi izleme
araçlarınızı ve güvenlik tarayıcılarınızı siteye yönlendirmeden önce
onlara izin verin.

## Ayrıca bkz. {#see-also}

- [Tarayıcı yoklamaları](scanner-probes.md): hiçbir ziyaretçinin
  istemediği bir URL için yasaklama yapan diğer aşama.
- [Başka siteler için yapılan istekleri yasaklama](cross-site-bans.md).
