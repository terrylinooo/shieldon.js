# Middleware

[Semua dokumentasi](README.md)

Shieldon tidak membutuhkan apa pun selain Node.js. Anda membangun sendiri tahap-tahap, store, dan `Firewall` ([Instalasi](installation.md)), lalu memasangnya di depan server Anda dengan middleware. Halaman ini membahas tiga bentuk middleware, setiap opsinya, apa yang dilakukannya terhadap permintaan yang diblokir dan terhadap formulir tantangan, apa yang terjadi ketika sebuah store gagal, serta cara menanggapi putusan sendiri. Untuk Express, Fastify, Koa, dan lainnya, lihat [Framework](frameworks.md).

## Tiga bentuk {#three-forms}

- `shieldonHandler(options, listener)` membungkus request listener `node:http`.
- `shieldonMiddleware(options)` adalah hal yang sama dalam bentuk middleware connect / Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` adalah yang dipanggil oleh keduanya, untuk framework apa pun yang memberi Anda `req` dan `res` milik Node. Hasilnya adalah `true` jika ia sudah menjawab permintaan, dan `false` jika permintaan diteruskan ke aplikasi Anda.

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

## Opsi {#options}

| Opsi             | Bawaan                          | Fungsinya                                                                                                                                                                                                                                                                 |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (wajib)                         | `Firewall` yang memeriksa setiap permintaan.                                                                                                                                                                                                                              |
| `visitors`       | `new VisitorFactory()`          | Membangun `Visitor`: proxy tepercaya, atau `VisitorFactory.forEdge()`.                                                                                                                                                                                                    |
| `captcha`        | tidak ada                       | CAPTCHA yang diselesaikan pengunjung yang diberi tantangan. Berikan bersama `resolve`, atau tidak keduanya (hanya salah satu akan melempar error): tanpa keduanya, pengunjung yang diberi tantangan mendapat halaman penolakan sampai pemblokirannya berakhir.            |
| `resolve`        | tidak ada                       | Sebuah `ResolveChallenge`: memeriksa jawaban, mengangkat pemblokiran sementara, mengatur ulang hitungan.                                                                                                                                                                  |
| `challengePath`  | `'/shieldon/challenge'`         | Tujuan pengiriman formulir tantangan. Middleware menjawab sendiri POST ke jalur tersebut.                                                                                                                                                                                 |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Berapa banyak POST tantangan yang boleh dibuat satu klien (satu alamat IPv4, atau satu /64 IPv6; `ipv6Prefix` mengatur jumlah bitnya) per jendela waktu, setara dengan `throttle:10,1` pada paket PHP; jika melebihinya, 429 dengan Retry-After. `null` menonaktifkannya. |
| `counters`       | store di dalam proses           | `CounterStore` tempat batas tantangan dihitung. Berikan store bersama Anda (`SqlCounterStore`, ...) jika aplikasi berjalan sebagai beberapa proses.                                                                                                                       |
| `clock`          | `new SystemClock()`             | Jam untuk batas tantangan.                                                                                                                                                                                                                                                |
| `sessionId`      | tidak ada                       | `(req) => string \| null`: sesi pengunjung, untuk filter sesi.                                                                                                                                                                                                            |
| `locale`         | `'en'`                          | Bahasa halaman dan CAPTCHA (sebuah nilai atau `(req, res) => value`), yang juga mengatur `dir="rtl"` untuk bahasa Arab, Ibrani, Persia, ...                                                                                                                               |
| `nonce`          | tidak ada                       | Nonce Content-Security-Policy halaman (sebuah nilai atau fungsi), dipasang pada `<style>` halaman dan skrip CAPTCHA.                                                                                                                                                      |
| `texts`          | bahasa Inggris                  | Teks halaman yang diterjemahkan, dengan kunci sesuai `PAGE_TEXTS` (sebuah nilai atau fungsi).                                                                                                                                                                             |
| `captchaTexts`   | bahasa Inggris                  | Teks CAPTCHA yang diterjemahkan (`image.label`, `pow.working`, ...; lihat `FormOptions`).                                                                                                                                                                                 |
| `contactUrl`     | tidak ada                       | Tautan bagi pengunjung yang merasa pemblokirannya keliru: URL http(s) atau mailto, atau sebuah jalur; selain itu akan melempar error.                                                                                                                                     |
| `showReason`     | `false`                         | Menampilkan kode alasan (`minutely_limit`, ...) di halaman dan di JSON.                                                                                                                                                                                                   |
| `maxBodyBytes`   | `65536`                         | Ukuran terbesar formulir tantangan yang dibaca; yang lebih besar mendapat 413.                                                                                                                                                                                            |
| `skip`           | tidak ada                       | `(req) => boolean`: permintaan yang dibiarkan oleh firewall, seperti health check.                                                                                                                                                                                        |
| `onError`        | 500 polos                       | Hanya untuk `shieldonHandler`: apa yang dilakukan ketika firewall atau sebuah store gagal. `shieldonMiddleware` memanggil `next(error)` sebagai gantinya.                                                                                                                 |

## Apa yang dilakukan middleware {#what-the-middleware-does}

- **Firewall gagal tertutup (_fails closed_).** Ketika sebuah store gagal, permintaan tidak diloloskan tanpa diperiksa: `shieldonHandler` menjawab 500 (dan menulis nama serta pesan error, tidak pernah rahasia, ke standard error), middleware connect meneruskan error ke `next(error)`, dan `Shield.handle()` ditolak (_reject_) sebelum apa pun dikirim.
- **Formulir tantangan** dikirim ke `challengePath`, dengan field tersembunyi `return` yang menyimpan halaman yang diminta. Apa pun yang dapat mengarah ke luar situs (`//host`, sebuah skema, backslash) akan dikembalikan ke `/` sebagai gantinya, sehingga formulir ini tidak menjadi open redirect. CAPTCHA yang berhasil diselesaikan dijawab dengan 303 ke halaman tersebut (atau `{"passed": true, "redirect": ...}` untuk klien JSON), jawaban yang salah menampilkan halaman itu lagi dengan 422 dan CAPTCHA baru, dan pengunjung yang diblokir selamanya mendapat halaman penolakan tanpa CAPTCHA-nya diperiksa. Formulir dibaca dari permintaan (`application/x-www-form-urlencoded`), atau dari `req.body` jika body parser sudah berjalan lebih dulu.
- **Formulir tantangan dibatasi lajunya.** Setiap POST ke `challengePath` dihitung terhadap `challengeLimit` milik klien (secara bawaan 10 per menit, setara dengan `throttle:10,1` pada paket PHP), apa pun driver CAPTCHA-nya. Tanpanya, solver berbasis skrip bisa menyelesaikan CAPTCHA, diizinkan masuk kembali dengan hitungan yang sudah diatur ulang, lalu mengulanginya lagi, dan driver reCAPTCHA serta Turnstile akan memanggil Google atau Cloudflare sekali untuk setiap POST. Jika melebihi batas, klien mendapat 429 dengan Retry-After dan POST-nya tidak diperiksa. Biarkan batas ini aktif; dengan beberapa proses, berikan `counters` bersama agar semuanya menghitung bersama-sama.
- **Halaman tidak pernah di-cache** (`Cache-Control: no-store, private`), dan hanya menampilkan `Verdict.visibleContext()`: berapa lama pemblokiran berlangsung dan posisi antrean.
- **Sekali per permintaan.** Sebuah permintaan melewati firewall satu kali saja, bahkan ketika dua lapisan menggunakan middleware.
- **Gaya CAPTCHA.** Driver yang memiliki gaya (teka-teki geser) akan dimasukkan gayanya ke `<style>` halaman secara otomatis.
- **Jalankan paling awal**, sebelum rute dan berkas statis Anda, dan pada setiap permintaan: probe pemindai dan honeypot hanya melihat apa yang sampai kepada mereka.

## Membaca putusan {#reading-the-verdict}

`verdictOf(req)` memberikan putusan dari permintaan yang diloloskan firewall, misalnya untuk mencatatnya ke log atau melewati pekerjaan tertentu bagi crawler tepercaya; nilainya `undefined` untuk permintaan yang belum diperiksa firewall:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Menanggapi putusan sendiri {#answering-the-verdict-yourself}

Untuk halaman buatan Anda sendiri, lewati middleware: bangun `Visitor` dengan `VisitorFactory`, tanyakan ke `Firewall`, lalu tanggapi putusannya:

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

Pengunjung yang diberi tantangan memerlukan sebuah formulir: `captcha.form(visitor, options)` memberikan field-field-nya, dan `resolve.run(visitor, captcha, input)` memeriksa jawaban yang dikirim, mengangkat pemblokiran sementara, dan mengulang hitungan dari awal. Batasi sendiri laju permintaan ke jalur tersebut; middleware melakukan semua ini untuk Anda.

## Lihat juga {#see-also}

- [Framework](frameworks.md).
- [Cara kerja](how-it-works.md): tahap-tahap dan putusan.
- [Konfigurasi](configuration.md#pages-and-translations): terjemahan halaman.
