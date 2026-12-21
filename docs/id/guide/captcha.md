# Driver CAPTCHA

[Semua dokumentasi](README.md)

Pengunjung yang ditantang akan melihat halaman berisi CAPTCHA.
Menyelesaikannya akan mengangkat pemblokiran sementara mereka dan mengulang
hitungan filter dari awal, sehingga permintaan berikutnya dapat lewat. Berikan
sebuah driver kepada middleware sebagai `captcha`, beserta sebuah
`ResolveChallenge` sebagai `resolve`.

## Memilih driver {#choosing-a-driver}

| Driver                     | Yang dilakukan pengunjung                                                                          | Pihak ketiga |
| -------------------------- | -------------------------------------------------------------------------------------------------- | ------------ |
| `ImageCaptcha`             | Mengetik karakter dari sebuah gambar.                                                              | Tidak ada.   |
| `ProofOfWorkCaptcha`       | Tidak ada: browser bekerja sejenak lalu mengirimkan formulirnya sendiri.                           | Tidak ada.   |
| `SliderCaptcha`            | Menyeret kepingan teka-teki ke celah pada sebuah gambar (atau menggunakan tombol panah).           | Tidak ada.   |
| `ReCaptcha`, `ReCaptchaV3` | Mencentang kotak centang Google, atau tidak melakukan apa-apa (v3 memberi skor di latar belakang). | Google.      |
| `Turnstile`                | Biasanya tidak ada; Cloudflare yang memutuskan.                                                    | Cloudflare.  |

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

- Gambar dan teka-teki geser digambar tanpa pustaka gambar apa pun: hanya
  dengan font bitmap dan encoder PNG di atas `node:zlib`. Latar belakang
  teka-teki geser harus berupa berkas PNG yang tidak interlaced (sekitar dua kali ukuran
  teka-teki sudah lebih dari cukup), kecuali Anda memberikan `codec`: sebuah
  `SliderImageCodec` di atas pustaka gambar yang sudah Anda gunakan, yang
  membaca latar belakang JPEG, GIF, WebP, atau format lain menjadi byte RGBA
  dan dapat mengirim kembali fotonya sebagai JPEG:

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

  Latar belakang yang dibaca oleh codec didekode sekali per proses dan tidak
  disimpan di `cacheDirectory`.

- reCAPTCHA dan Turnstile memverifikasi melalui `FetchFormPoster` di atas
  `fetch` global, dengan batas waktu dan pengalihan (redirect) yang ditolak.
  Dengan `ReCaptchaV3`, pengunjung yang skornya di bawah `minScore` (0.5) tidak
  memiliki teka-teki sebagai cadangan, jadi jangan mengandalkannya sendirian
  untuk halaman yang harus dapat dijangkau orang.
- Setiap pengiriman jawaban reCAPTCHA atau Turnstile memakan satu permintaan
  ke Google atau Cloudflare. Batas tantangan middleware (secara bawaan 10
  pengiriman per menit per klien) mencegah klien membanjiri penyedia melalui
  jalur tantangan; jangan matikan batas ini saat menggunakan driver tersebut.
  Jika Anda menjawab formulir tantangan dengan kode Anda sendiri alih-alih
  middleware, pasang rate limit di depannya.
- Skrip penyedia harus diizinkan oleh Content-Security-Policy Anda; berikan
  nonce halaman kepada middleware sebagai `nonce`.

## Token yang di-host sendiri {#self-hosted-tokens}

Ketiga driver yang di-host sendiri tidak menyimpan sesi: formulir membawa
token yang terikat pada IP pengunjung, berlaku untuk satu kali percobaan dan
dihabiskan di store penghitung, serta ditandatangani dengan secret yang Anda
berikan. Pada beberapa server, setiap server memerlukan secret yang sama dan
store penghitung yang sama.

## Proof of work {#proof-of-work}

Halaman memublikasikan SHA-256 dari salt acak dan sebuah angka rahasia, lalu
skrip di browser mencoba angka demi angka hingga menemukannya, kemudian
mengirimkan formulir; server memeriksa jawabannya dengan satu kali hash. Skrip
tersebut disisipkan langsung di halaman; tidak ada berkas eksternal, cookie,
ataupun pelacakan.

Yang dibuktikannya adalah bahwa klien menjalankan JavaScript; menghabiskan CPU
bukanlah tujuannya. Solver berbasis skrip hanya membayar beberapa milidetik per
token, dan menyelesaikannya akan mengangkat tantangan. Batas tantangan
middleware (secara bawaan 10 pengiriman per menit per klien; `challengeLimit`
di [opsi middleware](middleware.md#options)) membatasi seberapa sering scraper
dapat melakukannya; untuk perlindungan lebih, gunakan gambar, Turnstile, atau
reCAPTCHA. `maxNumber` menentukan tingkat kesulitan (1.000 hingga
10.000.000); pada nilai bawaan, 250.000, kasus terburuknya sekitar 0,3 detik
di browser desktop dan 1 hingga 3 detik di ponsel.

## Teka-teki geser {#slider-puzzle}

Sebuah celah berbentuk kepingan jigsaw dipotong dari sebuah gambar, dan
pengunjung menyeret kepingannya ke celah tersebut dengan mouse, jari, atau
pena, atau menggerakkannya dengan tombol panah lalu menekan Enter.
Kelebihannya dibandingkan gambar hanyalah kemudahan penggunaan di layar
sentuh, tidak lebih: skrip yang menebak secara membabi buta lolos sekitar 5%
dari percobaannya, celahnya dapat ditemukan dengan template matching, dan
pemeriksaan gerakan seret dilakukan oleh browser pengunjung. Yang menahan
skrip adalah **batas kesalahan**: setelah `maxMisses` jawaban salah (3), klien
harus menunggu hingga `missWindow` detik (600). Semua orang di balik satu
alamat dianggap satu klien di sini, sehingga pengunjung pada alamat bersama
dapat terkunci karena kesalahan orang lain; `maxMisses: 0` mematikan batas
ini.

Driver ini memiliki gaya sendiri (`hasStyles(captcha)`); middleware
menaruhnya di `<style>` halamannya. Salinan setiap latar belakang yang
diskalakan menjadi dua kali ukuran teka-teki disimpan di dalam proses dan, dengan
`cacheDirectory`, di disk, yang hanya dapat dibaca oleh pemiliknya.

## Terjemahan {#translations}

Teks setiap driver diberi kunci per driver (`noscript`, `image.label`,
`pow.working`, `slider.hint`, ... lihat `FormOptions`); berikan terjemahan
sebagai `captchaTexts` milik middleware, dan bahasanya sebagai `locale`.

## Driver Anda sendiri {#your-own-driver}

Implementasikan `CaptchaInterface`: `form(visitor, options)` mengembalikan
field formulir sebagai HTML (setiap nilai di-escape), `verify(visitor, input)`
menentukan apakah field yang dikirim menyelesaikannya; keduanya boleh async.
Setiap error harus dianggap gagal, tidak pernah lolos. Driver yang formulirnya
memerlukan gaya juga memiliki metode `styles()`.

## Lihat juga {#see-also}

- [Middleware](middleware.md#what-the-middleware-does): formulir tantangan.
- [Cara kerja](how-it-works.md#verdicts).
