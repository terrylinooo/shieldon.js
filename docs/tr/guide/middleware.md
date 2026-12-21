# Middleware

[Tüm dokümantasyon](README.md)

Shieldon, Node.js dışında hiçbir şeye ihtiyaç duymaz. Aşamaları, depoları
ve `Firewall` nesnesini kendiniz oluşturursunuz ([Kurulum](installation.md))
ve middleware ile sunucunuzun önüne koyarsınız. Bu sayfa middleware'in üç
biçimini, tüm seçeneklerini, engellenen bir istekle ve doğrulama formuyla
ne yaptığını, bir depo başarısız olduğunda ne olduğunu ve kararı kendiniz
nasıl yanıtlayacağınızı ele alır. Express, Fastify, Koa ve diğerleri için
bkz. [Framework'ler](frameworks.md).

## Üç biçim {#three-forms}

- `shieldonHandler(options, listener)` bir `node:http` istek dinleyicisini
  sarar.
- `shieldonMiddleware(options)` aynı şeyin connect / Express middleware'i
  (`(req, res, next)`) biçimidir.
- `new Shield(options).handle(req, res)` her ikisinin de çağırdığı şeydir;
  size Node'un `req` ve `res` nesnelerini veren her framework için
  kullanılabilir. İsteği yanıtladığında `true`, istek uygulamanıza devam
  ettiğinde `false` ile çözülür.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## Seçenekler {#options}

| Seçenek          | Varsayılan                      | Ne yapar                                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (zorunlu)                       | Her isteği denetleyen `Firewall`.                                                                                                                                                                                                                          |
| `visitors`       | `new VisitorFactory()`          | `Visitor` nesnesini oluşturur: güvenilir proxy'ler veya `VisitorFactory.forEdge()`.                                                                                                                                                                        |
| `captcha`        | yok                             | Doğrulama sunulan ziyaretçinin çözdüğü CAPTCHA. `resolve` ile birlikte verin ya da ikisini de vermeyin (yalnızca biri hata fırlatır): bunlar olmadan doğrulama sunulan ziyaretçi, yasaklama sona erene kadar reddetme sayfasını alır.                      |
| `resolve`        | yok                             | Bir `ResolveChallenge`: yanıtı denetler, geçici yasaklamayı kaldırır, sayaçları sıfırlar.                                                                                                                                                                  |
| `challengePath`  | `'/shieldon/challenge'`         | Doğrulama formunun gönderildiği yer. Middleware oraya gelen POST isteğini kendisi yanıtlar.                                                                                                                                                                |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Bir istemcinin (bir IPv4 adresi veya bir IPv6 /64; bitleri `ipv6Prefix` belirler) pencere başına yapabileceği doğrulama gönderimi sayısı; PHP paketinin `throttle:10,1` ayarına karşılık gelir. Aşıldığında Retry-After ile 429 döner. `null` onu kapatır. |
| `counters`       | süreç içi bir depo              | Doğrulama sınırının sayıldığı `CounterStore`. Uygulama birden fazla süreç olarak çalıştığında paylaşılan deponuzu (`SqlCounterStore`, ...) verin.                                                                                                          |
| `clock`          | `new SystemClock()`             | Doğrulama sınırının saati.                                                                                                                                                                                                                                 |
| `sessionId`      | yok                             | `(req) => string \| null`: oturum filtreleri için ziyaretçinin oturumu.                                                                                                                                                                                    |
| `locale`         | `'en'`                          | Sayfaların ve CAPTCHA'nın dili (bir değer veya `(req, res) => value`); Arapça, İbranice, Farsça, ... için ayrıca `dir="rtl"` ayarlar.                                                                                                                      |
| `nonce`          | yok                             | Sayfanın Content-Security-Policy nonce'u (bir değer veya bir işlev); sayfanın `<style>` öğesine ve CAPTCHA'nın betiklerine eklenir.                                                                                                                        |
| `texts`          | İngilizce                       | `PAGE_TEXTS` anahtarlarıyla çevrilmiş sayfa metinleri (bir değer veya bir işlev).                                                                                                                                                                          |
| `captchaTexts`   | İngilizce                       | Çevrilmiş CAPTCHA metinleri (`image.label`, `pow.working`, ...; bkz. `FormOptions`).                                                                                                                                                                       |
| `contactUrl`     | yok                             | Engellemenin bir hata olduğunu düşünen ziyaretçi için bir bağlantı: bir http(s) veya mailto URL'si ya da bir yol; başka herhangi bir şey hata fırlatır.                                                                                                    |
| `showReason`     | `false`                         | Neden kodunu (`minutely_limit`, ...) sayfalarda ve JSON'da gösterir.                                                                                                                                                                                       |
| `maxBodyBytes`   | `65536`                         | Okunan en büyük doğrulama formu; daha büyüğü 413 alır.                                                                                                                                                                                                     |
| `skip`           | yok                             | `(req) => boolean`: güvenlik duvarının dokunmadığı istekler, örneğin bir sağlık denetimi.                                                                                                                                                                  |
| `onError`        | yalın bir 500                   | Yalnızca `shieldonHandler`: güvenlik duvarı veya bir depo başarısız olduğunda ne yapılacağı. `shieldonMiddleware` bunun yerine `next(error)` çağırır.                                                                                                      |

## Middleware ne yapar {#what-the-middleware-does}

- **Güvenlik duvarı kapalı başarısız olur (fail closed).** Bir depo
  başarısız olduğunda istek denetlenmeden geçirilmez: `shieldonHandler`
  500 ile yanıt verir (ve hatanın adını ve mesajını, asla bir gizli bilgiyi
  değil, standart hata akışına yazar), connect middleware'i hatayı
  `next(error)` ile iletir ve `Shield.handle()` herhangi bir şey
  gönderilmeden önce reddedilir.
- **Doğrulama formu**, istenen sayfayı tutan gizli bir `return` alanıyla
  `challengePath` adresine gönderilir. Siteden çıkarabilecek her şey
  (`//host`, bir şema, bir ters eğik çizgi) bunun yerine `/` adresine geri
  gönderilir; böylece form bir açık yönlendirme (open redirect) olmaz.
  Çözülmüş bir CAPTCHA o sayfaya 303 ile yanıt verir (JSON istemcilerine
  `{"passed": true, "redirect": ...}`), yanlış bir yanıt sayfayı 422 ve
  yeni bir CAPTCHA ile yeniden gösterir; kalıcı olarak yasaklanmış bir
  ziyaretçi ise CAPTCHA denetlenmeden reddetme sayfasını alır. Form
  istekten (`application/x-www-form-urlencoded`) veya önce bir gövde
  ayrıştırıcı çalıştıysa `req.body` üzerinden okunur.
- **Doğrulama formunun hızı sınırlandırılır.** `challengePath` adresine
  yapılan her POST, CAPTCHA sürücüsü ne olursa olsun istemcinin
  `challengeLimit` sınırından düşülür (PHP paketinin `throttle:10,1`
  ayarı gibi varsayılan olarak dakikada 10). Bu olmasaydı, betikle çalışan
  bir çözücü çözebilir, sayaçları sıfırlanmış olarak yeniden içeri
  alınabilir ve tekrar deneyebilirdi; reCAPTCHA ve Turnstile sürücüleri
  de her gönderimde bir kez Google'ı veya Cloudflare'i çağırırdı. Sınırın
  üzerinde istemci Retry-After ile 429 alır ve gönderimi denetlenmez.
  Sınırı açık tutun; birden fazla süreçle, birlikte saymaları için
  paylaşılan `counters` deposunu verin.
- **Sayfalar asla önbelleğe alınmaz** (`Cache-Control: no-store, private`)
  ve yalnızca `Verdict.visibleContext()` içeriğini gösterir: yasaklamanın
  ne kadar sürdüğü ve bir kuyruk sırası.
- **İstek başına bir kez.** İki katman middleware'i kullansa bile bir
  istek güvenlik duvarından bir kez geçer.
- **CAPTCHA stilleri.** Stilleri olan bir sürücünün (kaydırmalı bulmaca)
  stilleri sizin için sayfanın `<style>` öğesine eklenir.
- **Onu ilk olarak çalıştırın**, rotalarınızdan ve statik dosyalarınızdan
  önce ve her istekte: tarayıcı yoklamaları ve honeypot yalnızca kendilerine
  ulaşanı görür.

## Kararı okuma {#reading-the-verdict}

`verdictOf(req)`, güvenlik duvarının geçirdiği bir isteğin kararını verir;
örneğin onu günlüğe yazmak veya güvenilir tarayıcılar için bazı işleri
atlamak amacıyla. Güvenlik duvarının denetlemediği bir istek için
`undefined` döner:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Kararı kendiniz yanıtlama {#answering-the-verdict-yourself}

Kendi sayfalarınız için middleware'i atlayın: `Visitor` nesnesini bir
`VisitorFactory` ile oluşturun, `Firewall` nesnesine sorun ve kararı
yanıtlayın:

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

Doğrulama sunulan bir ziyaretçinin bir forma ihtiyacı vardır:
`captcha.form(visitor, options)` formun alanlarını verir ve
`resolve.run(visitor, captcha, input)` gönderilen yanıtı denetler, geçici
yasaklamayı kaldırır ve sayaçları sıfırlar. Bu yolun hızını kendiniz
sınırlayın; middleware tüm bunları sizin için yapar.

## Ayrıca bkz. {#see-also}

- [Framework'ler](frameworks.md).
- [Nasıl çalışır](how-it-works.md): aşamalar ve kararlar.
- [Yapılandırma](configuration.md#pages-and-translations): sayfaların
  çevirileri.
