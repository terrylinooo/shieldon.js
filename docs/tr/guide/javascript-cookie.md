# JavaScript çerezi

[Tüm dokümantasyon](README.md)

`CookieFilter`, hiç JavaScript çalıştırmayan istemcilere doğrulama sunar.
Bu sayfa filtrenin nasıl etkinleştirileceğini, çerezi ayarlayan betiği,
hangi isteklerin çerezi taşıdığını (AJAX, tek sayfalık uygulamalar, başka
host'lar, API istemcileri) ve filtrenin neleri durdurmadığını kapsar.

## Etkinleştirme {#turning-it-on}

1. Filtreyi diğer filtrelerle birlikte denetim hattına koyun:

   ```ts
   import { CookieFilter } from 'shieldon';

   const cookieFilter = new CookieFilter(counters, clock); // { name: 'ssjd', value: '1', limit: 5, window: 3600 }

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // ... the other rules and filters
     cookieFilter,
   ]);
   ```

2. Betiğini, oluşturduğunuz her sayfanın `<head>` bölümüne, kendi
   betiklerinizden önce yazdırın:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   Bu, çerezi 30 gün için ayarlayan tek bir satır içi betiktir:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

Tarayıcı bundan sonra çerezi aynı host'a yapılan her istekle, sayfadan
yapılan `fetch` ve XHR çağrıları dahil, gönderir; böylece bu istekler
geçer. Çerez içermeyen bir istek istemci başına sayılır: ilk ziyarette
henüz çerez olmadığından `window` saniye (bir saat) içinde `limit` kadar
(5) istek geçer; bir sonraki isteğe doğrulama sunulur ve istemci, doğrulama
sunulan diğer ziyaretçiler gibi yasaklanır.

## AJAX ve API'ler {#ajax-and-apis}

Önemli olan isteğin AJAX olup olmadığı değil, istemcinin betiği çalıştırıp
çalıştırmadığıdır:

| İstek                                                                                | Çerez var mı?                                               |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Betiği yazdıran bir sayfadan yapılan `fetch` / XHR                                   | Evet, aynı host'ta.                                         |
| HTML'i sunucunuz tarafından oluşturulmayan, aynı host'taki tek sayfalık bir uygulama | Yalnızca uygulama çerezi kendisi ayarlarsa (aşağıya bakın). |
| Başka bir host'taki ön yüz (`app.example.com`'un `api.example.com`'u çağırması)      | Hayır: çerez yalnızca sayfanın host'u için ayarlanır.       |
| curl, mobil uygulamalar, webhook'lar, diğer sunucular, API istemcileri               | Hayır.                                                      |

Çerezi olmayan istemcilere `limit` kadar istekten sonra doğrulama sunulur;
JSON isteyen bir istemci, bir API istemcisinin çözemeyeceği 403
`{"message", "action": "challenge"}` yanıtını alır. Bu yüzden bu tür
istemcilere ait rotaları bu filtreyi çalıştıran güvenlik duvarının dışında
tutun: middleware'i yalnızca sayfalarınıza bağlayın veya API'nize denetim
hattı bu filtreyi içermeyen ikinci bir `Firewall` verin. Middleware'in
`skip` seçeneği (`(req) => boolean`) istekleri tüm aşamaların dışında
bırakır.

## Sunucunuzun oluşturmadığı bir ön yüz {#a-front-end-your-server-does-not-render}

Sunucunuzun oluşturmadığı bir ön yüz (statik bir tek sayfalık uygulama),
ilk isteğinden önce aynı çerezi filtrenin `name` ve `value` değerleriyle
ayarlar:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## Neleri durdurmaz? {#what-it-does-not-stop}

Çerez hiçbir sır taşımaz ve JavaScript tarafından yazıldığı için
`HttpOnly` olamaz. Onu elle ayarlayan bir bot geçer: filtre yalnızca hiç
betik çalıştırmayan istemcileri ayıklar ve sıklık filtresi yine herkesi
sayar.

## Ayrıca bkz. {#see-also}

- [Nasıl çalışır](how-it-works.md#filters): diğer filtreler.
- [CAPTCHA sürücüleri](captcha.md): doğrulama sunulan bir istemcinin ne
  gördüğü.
