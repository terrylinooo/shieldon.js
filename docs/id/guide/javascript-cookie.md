# Cookie JavaScript

[Semua dokumentasi](README.md)

`CookieFilter` menantang klien yang tidak menjalankan JavaScript. Halaman ini
membahas cara mengaktifkannya, skrip yang menyetel cookie, permintaan mana saja
yang membawanya (AJAX, aplikasi single-page, host lain, klien API), dan apa
yang tidak dapat dihentikan oleh filter ini.

## Mengaktifkannya {#turning-it-on}

1. Letakkan filter ini di alur inspeksi, bersama filter lainnya:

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

2. Cetak skripnya di dalam `<head>` setiap halaman yang Anda render, sebelum
   skrip Anda sendiri:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   Hasilnya berupa satu skrip inline yang menyetel cookie selama 30 hari:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

Browser kemudian mengirim cookie tersebut pada setiap permintaan ke host yang
sama, termasuk panggilan `fetch` dan XHR dari halaman, sehingga semuanya lolos.
Permintaan tanpa cookie dihitung per klien: sebanyak `limit` (5) permintaan
dalam `window` detik (satu jam) akan lolos, karena kunjungan pertama belum
memiliki cookie; permintaan berikutnya akan ditantang, dan klien diblokir
seperti pengunjung lain yang ditantang.

## AJAX dan API {#ajax-and-apis}

Yang menentukan adalah apakah klien menjalankan skrip tersebut, bukan apakah
permintaannya berupa AJAX:

| Permintaan                                                                              | Memiliki cookie?                                            |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `fetch` / XHR dari halaman yang mencetak skrip                                          | Ya, pada host yang sama.                                    |
| Aplikasi single-page yang HTML-nya tidak dirender oleh server Anda, pada host yang sama | Hanya jika aplikasi menyetel cookie-nya sendiri (di bawah). |
| Front-end di host lain (`app.example.com` memanggil `api.example.com`)                  | Tidak: cookie hanya disetel untuk host halaman tersebut.    |
| curl, aplikasi seluler, webhook, server lain, klien API                                 | Tidak.                                                      |

Klien tanpa cookie akan ditantang setelah `limit` permintaan; klien yang
meminta JSON mendapat respons 403 `{"message", "action": "challenge"}`, yang
tidak dapat diselesaikan oleh klien API. Oleh karena itu, jauhkan rute untuk
klien semacam itu dari firewall yang menjalankan filter ini: pasang middleware
hanya pada halaman Anda, atau berikan API Anda `Firewall` kedua yang alur
inspeksinya tidak menyertakan filter ini. Opsi `skip` pada middleware
(`(req) => boolean`) mengecualikan permintaan dari semua tahap.

## Front-end yang tidak dirender oleh server Anda {#a-front-end-your-server-does-not-render}

Front-end yang tidak dirender oleh server Anda (aplikasi single-page statis)
menyetel cookie yang sama sebelum permintaan pertamanya, dengan `name` dan
`value` milik filter:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## Yang tidak dihentikan oleh filter ini {#what-it-does-not-stop}

Cookie ini tidak membawa rahasia dan tidak bisa memakai `HttpOnly`, karena
JavaScript yang menulisnya. Bot yang menyetelnya secara manual akan lolos:
filter ini hanya menyaring klien yang tidak menjalankan skrip sama sekali, dan
filter frekuensi tetap menghitung semua pengunjung.

## Lihat juga {#see-also}

- [Cara kerja](how-it-works.md#filters): filter lainnya.
- [Driver CAPTCHA](captcha.md): apa yang dilihat klien yang ditantang.
