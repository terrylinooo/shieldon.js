# CAPTCHA sürücüleri

[Tüm dokümantasyon](README.md)

Doğrulamaya tabi tutulan bir ziyaretçi, CAPTCHA içeren bir sayfa görür. Bunu
çözmek geçici yasaklamasını kaldırır ve filtre sayaçlarını sıfırlar; böylece bir
sonraki isteği geçer. Middleware'e `captcha` olarak bir sürücü,
`resolve` olarak da bir `ResolveChallenge` verin.

## Sürücü seçimi {#choosing-a-driver}

| Sürücü                     | Ziyaretçi ne yapar?                                                                       | Üçüncü taraf |
| -------------------------- | ----------------------------------------------------------------------------------------- | ------------ |
| `ImageCaptcha`             | Bir görseldeki karakterleri yazar.                                                        | Yok.         |
| `ProofOfWorkCaptcha`       | Hiçbir şey: tarayıcı kısa bir süre çalışır ve formu kendisi gönderir.                     | Yok.         |
| `SliderCaptcha`            | Bir resimdeki boşluğa bir bulmaca parçasını sürükler (veya ok tuşlarını kullanır).        | Yok.         |
| `ReCaptcha`, `ReCaptchaV3` | Google'ın onay kutusunu işaretler veya hiçbir şey yapmaz (v3 arka planda puanlama yapar). | Google.      |
| `Turnstile`                | Genellikle hiçbir şey; Cloudflare karar verir.                                            | Cloudflare.  |

```ts
import { FetchFormPoster, ImageCaptcha, ProofOfWorkCaptcha, SliderCaptcha, Turnstile } from 'shieldon';

const secret = process.env['SHIELDON_CAPTCHA_SECRET'] ?? ''; // at least 16 random bytes

const image = new ImageCaptcha(secret, counters, clock, { length: 6 });
const pow = new ProofOfWorkCaptcha(secret, counters, clock, { maxNumber: 250_000 });
const slider = await SliderCaptcha.create(secret, counters, clock, {
  backgrounds: ['/var/lib/myapp/puzzle.png'],
  cacheDirectory: '/var/cache/myapp/shieldon',
});
const turnstile = new Turnstile(
  new FetchFormPoster({ timeout: 5000 }),
  process.env['TURNSTILE_SITE_KEY'] ?? '',
  process.env['TURNSTILE_SECRET_KEY'] ?? '',
);
```

- Görsel ve kaydırmalı bulmaca hiçbir görüntü kütüphanesi kullanılmadan
  çizilir: bir bitmap yazı tipi ve `node:zlib` üzerine kurulu bir PNG
  kodlayıcı yeterlidir. Kaydırmalı bulmacanın arka planları, iç içe
  geçmemiş (interlaced olmayan) PNG dosyaları olmalıdır (bulmacanın yaklaşık
  iki katı boyut fazlasıyla yeterlidir); ancak bir `codec` verirseniz bu
  kısıt kalkar: zaten kullandığınız görüntü kütüphanesi üzerine kurulu bir
  `SliderImageCodec`, JPEG, GIF, WebP veya başka herhangi bir arka planı
  RGBA baytlarına okur ve fotoğrafı JPEG olarak geri gönderebilir:

  ```ts
  import sharp from 'sharp';
  import type { SliderImageCodec } from 'shieldon';

  const codec: SliderImageCodec = {
    decode: async (bytes) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, data };
    },
    encode: async ({ width, height, data }) => ({
      type: 'image/jpeg',
      bytes: await sharp(data, { raw: { width, height, channels: 4 } })
        .jpeg({ quality: 70 })
        .toBuffer(),
    }),
  };

  const slider = await SliderCaptcha.create(secret, counters, clock, {
    backgrounds: ['/var/lib/myapp/puzzle.jpg'],
    codec,
  });
  ```

  Codec'in okuduğu bir arka plan, süreç başına bir kez çözülür ve
  `cacheDirectory` içinde tutulmaz.

- reCAPTCHA ve Turnstile, global `fetch` üzerine kurulu `FetchFormPoster`
  aracılığıyla doğrulama yapar; zaman aşımı uygulanır ve yönlendirmeler
  reddedilir. `ReCaptchaV3` kullanıldığında, `minScore` (0.5) altında puan
  alan bir ziyaretçinin başvurabileceği yedek bir bulmaca yoktur; bu nedenle
  insanların mutlaka erişmesi gereken sayfalar için tek başına buna
  güvenmeyin.
- Bir reCAPTCHA veya Turnstile yanıtının her gönderimi, Google'a veya
  Cloudflare'e bir istek maliyeti doğurur. Middleware'in doğrulama
  sınırı (varsayılan olarak istemci başına dakikada 10 gönderim), bir
  istemcinin doğrulama yolu üzerinden sağlayıcıyı isteklerle boğmasını
  engeller; bu sürücülerle onu kapatmayın. Doğrulama formunu middleware
  yerine kendi kodunuzla yanıtlıyorsanız, önüne bir hız sınırı
  koyun.
- Sağlayıcıların betiklerine Content-Security-Policy tarafından izin
  verilmelidir; sayfanın nonce değerini middleware'e `nonce`
  olarak verin.

## Kendi sunucunuzda barındırılan belirteçler {#self-hosted-tokens}

Kendi sunucunuzda barındırılan üç sürücü hiçbir oturum tutmaz: form,
ziyaretçinin IP adresine bağlı, tek bir deneme için geçerli, sayaç
deposunda harcanan ve onlara verdiğiniz gizli anahtarla imzalanmış bir
belirteç taşır. Birden fazla sunucuda her birinin aynı gizli anahtara ve
aynı sayaç deposuna ihtiyacı vardır.

## İş kanıtı {#proof-of-work}

Sayfa, rastgele bir tuz ile gizli bir sayının SHA-256 özetini yayımlar;
tarayıcıdaki bir betik bu sayıyı bulana kadar sayıları dener, ardından
formu gönderir; sunucu yanıtı tek bir özet hesaplamasıyla kontrol eder.
Betik sayfanın içine gömülüdür; harici bir dosya, çerez veya izleme yoktur.

Kanıtladığı şey, istemcinin JavaScript çalıştırdığıdır; amaç CPU harcatmak
değildir. Betikli bir çözücü belirteç başına birkaç milisaniye harcar ve
çözmek doğrulamayı kaldırır. Middleware'in doğrulama sınırı
(varsayılan olarak istemci başına dakikada 10 gönderim;
[middleware'in seçeneklerindeki](middleware.md#options)
`challengeLimit`), bir kazıyıcının bunu ne sıklıkla yapabileceğini
sınırlar; daha fazlası için görseli, Turnstile'ı veya reCAPTCHA'yı
kullanın. `maxNumber` zorluğu belirler (1.000 ile 10.000.000 arası);
varsayılan değer olan 250.000'de en kötü durum, bir masaüstü tarayıcısında
yaklaşık 0,3 saniye, bir telefonda ise 1 ila 3 saniyedir.

## Kaydırmalı bulmaca {#slider-puzzle}

Bir resimden yapboz biçiminde bir boşluk kesilir ve ziyaretçi parçayı fare,
parmak veya kalemle bu boşluğa sürükler ya da ok tuşlarıyla taşıyıp Enter
tuşuna basar. Görsele göre üstünlüğü yalnızca dokunmatik ekranlardaki
kullanılabilirliğidir: körlemesine tahmin eden bir betik denemelerinin
yaklaşık %5'inde geçer, boşluk şablon eşleştirmeyle bulunabilir ve sürükleme
kontrolleri ziyaretçinin tarayıcısında yapılır. Bir betiği asıl durduran
şey **ıskalama sınırıdır**: `maxMisses` kadar yanlış yanıttan (3) sonra
istemci `missWindow` saniyeye (600) kadar bekler. Tek bir adresin
arkasındaki herkes burada tek bir istemci sayılır; bu nedenle paylaşılan
bir adresteki ziyaretçi, başka birinin ıskalamaları yüzünden dışarıda
kalabilir; `maxMisses: 0` sınırı kapatır.

Sürücünün kendine ait stilleri vardır (`hasStyles(captcha)`);
middleware bunları kendi sayfasının `<style>` öğesine koyar. Her arka planın
bulmacanın iki katına ölçeklenmiş bir kopyası süreçte ve `cacheDirectory`
ile birlikte diskte, yalnızca sahibinin okuyabileceği biçimde tutulur.

## Çeviriler {#translations}

Her sürücünün metinleri sürücüye göre anahtarlanır (`noscript`,
`image.label`, `pow.working`, `slider.hint`, ... bkz. `FormOptions`);
çevirileri middleware'in `captchaTexts` seçeneği olarak, dilini
ise `locale` olarak verin.

## Kendi sürücünüz {#your-own-driver}

`CaptchaInterface` arayüzünü uygulayın: `form(visitor, options)` formun
alanlarını HTML olarak döndürür (her değer kaçışlanmış olarak),
`verify(visitor, input)` ise gönderilen alanların onu çözüp çözmediğini
döndürür; ikisi de async olabilir. Her hata bir başarısızlık olmalı, asla
bir geçiş olmamalıdır. Formu stil gerektiren bir sürücünün ayrıca bir
`styles()` yöntemi vardır.

## Ayrıca bkz. {#see-also}

- [Middleware](middleware.md#what-the-middleware-does): doğrulama formu.
- [Nasıl çalışır](how-it-works.md#verdicts).
