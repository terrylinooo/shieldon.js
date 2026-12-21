# Başka siteler için yapılan istekleri yasaklama

[Tüm dokümantasyon](README.md)

[Honeypot](honeypot.md) ve [tarayıcı yoklamaları](scanner-probes.md),
sitenizin hiçbir ziyaretçisinin istemeyeceği bir URL'yi talep eden
istemciyi yasaklar. Bu sayfada, bir web tarayıcısının başka bir site için
yaptığı isteğin neden varsayılan olarak reddedildiği hâlde yasaklanmadığı,
bu istekleri de yasaklayan anahtarın neleri yakaladığı ve bedelinin ne
olduğu açıklanmaktadır.

## Risk {#the-risk}

Her iki URL de herkese açıktır; dolayısıyla herkes bir sayfaya
ekleyebilir: örneğin bir forumdaki `<img src="https://your-site/.env">`
etiketi, sayfayı okuyan her kullanıcının tarayıcısının, okuyucunun kendi
adresinden bu isteği yapmasına neden olur. Bu istekleri yasaklamak,
herhangi bir sayfanın ziyaretçilerinizi yasaklatabilmesine yol açardı.

## Tarayıcıların gönderdiği bilgiler {#what-browsers-send}

Tarayıcılar bir isteğin nereden geldiğini `Sec-Fetch-Site` başlığında
belirtir:

| Değer         | İstek                                                    |
| ------------- | -------------------------------------------------------- |
| `same-origin` | Kendi sayfalarınızdan.                                   |
| `none`        | Doğrudan yazılan bir adres veya yer imi.                 |
| `same-site`   | Aynı sitenin başka bir kökeninden (kardeş alt alan adı). |
| `cross-site`  | Başka herhangi bir siteden.                              |

Varsayılan olarak başka bir site veya köken için yapılan bir istek
(`cross-site` veya `same-site`) reddedilir, ancak kimseyi yasaklamaz. Her
aşamanın bu istekleri de yasaklamak için bir anahtarı vardır:
`banCrossSite`, varsayılan olarak kapalı:

```ts
import { HoneypotRule, ProbeRule } from 'shieldon';

new HoneypotRule(traps, { banCrossSite: true });
new ProbeRule(probes, { banCrossSite: false }); // the default
```

## Anahtar {#the-switch}

- **Kapalı** (varsayılan): URL'yi bir sayfaya gömerek hiç kimse
  ziyaretçilerinizi yasaklatamaz. Ancak başlık istemcinin beyanına
  dayandığından, her istekle `Sec-Fetch-Site: cross-site` gönderen bir
  tarama aracı her seferinde reddedilir ve hiçbir zaman yasaklanmaz.
- **Açık**: Bu tür tarama araçları yasaklanır; ancak aynı şekilde,
  herhangi bir sitedeki bir sayfanın tarayıcısına bu URL'yi istettiği (bir
  görsel, bir bağlantı ping'i, bir ön getirme veya tıklanan bir bağlantı
  yoluyla) her ziyaretçi de o sayfa yayında kaldığı sürece yasaklanır.

Anahtar yalnızca `cross-site` değerini sahteleyen basit tarama araçlarını
yakalar. Doğrudan yazılmış bir adresin gönderdiği başlıkları
(`Sec-Fetch-Site: none` ve `Sec-Fetch-Dest: document`) gönderen bir tarama
aracı, anahtar ne şekilde ayarlanırsa ayarlansın her seferinde reddedilir
ancak hiçbir zaman yasaklanmaz: URL'yi yapıştıran bir kişi de aynı
başlıkları gönderir.

## Neden iki ayrı anahtar var? {#why-there-are-two-switches}

Anahtarlar ayrıdır çünkü riskleri farklıdır. Bir yoklama yolu herkes
tarafından bilinir, bu nedenle herhangi bir sayfa onu gömebilir. Bir
honeypot tuzağı ise betiklerinizin içinde gizlidir ve bir sayfanın onu
bulmak için önce paketinizi (bundle) okuması gerekir; honeypot anahtarını
açmanın bedeli daha düşüktür. Bu tür tarama araçları sizi bu riskten daha
fazla rahatsız etmediği sürece yoklamaların anahtarını kapalı bırakın.

`Sec-Fetch-*` göndermeyecek kadar eski bir tarayıcı (2023 öncesi Safari),
anahtarın durumundan bağımsız olarak bir tarama aracı gibi yasaklanır.

## Ayrıca bkz. {#see-also}

- [Honeypot](honeypot.md#hits-that-do-not-ban): honeypot'un yasaklama
  olmadan reddettiği diğer istekler.
- [Tarayıcı yoklamaları](scanner-probes.md#hits-that-do-not-ban).
