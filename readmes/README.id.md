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
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <strong>Bahasa Indonesia</strong> ·
  <a href="README.ar.md">العربية</a>
</p>

Firewall aplikasi web untuk JavaScript / TypeScript (Node.js): port dari
Core [Shieldon](https://github.com/terrylinooo/shieldon) 3.x.

Shieldon memeriksa setiap permintaan sebelum aplikasi Anda memprosesnya. Firewall ini menolak
alamat dan crawler yang tidak Anda inginkan, memverifikasi mesin pencari melalui DNS,
menghitung seberapa cepat dan tidak wajarnya setiap klien menjelajah, serta menampilkan CAPTCHA
kepada klien yang terlihat seperti skrip. Pengunjung yang menyelesaikannya dapat terus
menjelajah; skrip yang terus membanjiri permintaan dapat diblokir secara permanen, dan
pemblokiran permanen dapat didorong ke firewall edge Anda.

Shieldon berjalan di Node.js biasa: sebuah request listener untuk `node:http` dan
middleware connect / Express, dengan resep untuk Fastify, Koa, Hono, NestJS,
dan Next.js. Tidak ada ketergantungan runtime (hanya modul bawaan `node:`), ditulis
dalam TypeScript strict dengan deklarasi tipe yang ikut disertakan, dan mempertahankan
deteksi, nilai bawaan, format data, serta skema basis data dari paket PHP,
sehingga aplikasi PHP dan aplikasi Node.js dapat berbagi satu basis data.

## Cara kerjanya dalam bertahan

![Lapisan Shieldon: permintaan melewati daftar blokir edge (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) yang menjatuhkan klien terblokir, lalu lapisan server opsional yang menjalankan fail2ban, kemudian middleware firewall aplikasi JavaScript / TypeScript (Node.js) Anda dan alur inspeksi yang mengembalikan izin (allow), tolak 403, tantangan CAPTCHA, atau antre 503; pemblokiran yang kedaluwarsa tetap berada di aplikasi sedangkan pemblokiran permanen (melalui eskalasi, nonaktif secara bawaan) dan pemblokiran manual didorong ke edge serta ditulis ke log untuk fail2ban.](../docs/images/layers.svg)

Setiap permintaan berjalan melalui alur tahap-tahap di aplikasi Anda. Aturan memutuskan
berdasarkan tampilan permintaan, sementara filter berdasarkan perilaku klien. Klien yang
mencurigakan mendapatkan CAPTCHA dan pemblokiran sementara; klien yang terus membandel
dapat diblokir selamanya, dan pemblokiran permanen dapat didorong ke firewall edge Anda,
sehingga klien dijatuhkan sebelum mencapai server. Pada satu server tanpa edge di depannya,
[fail2ban](https://terrylinooo.github.io/shieldon.js/id/guide/fail2ban.html)
dapat menjatuhkannya di firewall server itu sendiri. Lihat
[Cara kerja](https://terrylinooo.github.io/shieldon.js/id/guide/how-it-works.html).

## Fitur

- **[Aturan](https://terrylinooo.github.io/shieldon.js/id/guide/how-it-works.html#rules)**:
  daftar izin dan daftar tolak IP, pemblokiran tersimpan, user agent, header, dan reverse
  DNS.
- **[Crawler tepercaya](https://terrylinooo.github.io/shieldon.js/id/guide/how-it-works.html#rules)**:
  Google, Bing, dan lainnya diverifikasi melalui DNS; peniru akan ditolak.
- **[Filter perilaku](https://terrylinooo.github.io/shieldon.js/id/guide/how-it-works.html#filters)**:
  laju permintaan, cookie JavaScript, referer, sesi per klien, dan
  pengunjung online.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/id/guide/captcha.html)**:
  gambar, proof of work, atau teka-teki geser tanpa pihak ketiga, maupun
  reCAPTCHA dan Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/id/guide/honeypot.html)**:
  URL umpan yang tersembunyi di dalam JavaScript Anda memblokir pemindai yang memintanya.
- **[Probe pemindai](https://terrylinooo.github.io/shieldon.js/id/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php`, dan jalur lain yang dicoba pemindai akan ditolak,
  dan pemindai yang terus mencoba akan diblokir.
- **[Komponen aturan](https://terrylinooo.github.io/shieldon.js/id/guide/rule-components.html)**:
  pengecekan urutan untuk alur inspeksi Anda, dan tahap yang dibuat dari data tanpa
  kode.
- **[Firewall edge](https://terrylinooo.github.io/shieldon.js/id/guide/edge-firewalls.html)**:
  pemblokiran permanen didorong ke Cloudflare, AWS WAF, Google Cloud Armor, atau
  Azure WAF.
- **[Peringatan](https://terrylinooo.github.io/shieldon.js/id/guide/alerts.html)**:
  Slack, Discord, dan Telegram, dengan perlindungan banjir notifikasi.
- **[Pengaturan runtime dan aksi](https://terrylinooo.github.io/shieldon.js/id/guide/configuration.html#run-time-settings)**:
  blokir, izinkan, dan cabut pemblokiran alamat, serta ubah batas tanpa perlu deploy ulang.
- **[Penyimpanan](https://terrylinooo.github.io/shieldon.js/id/guide/storage.html)**:
  SQLite bawaan, MySQL dan PostgreSQL melalui beberapa baris kode di atas driver
  Anda, atau cache apa pun untuk penghitung.
- **[Beberapa server](https://terrylinooo.github.io/shieldon.js/id/guide/several-servers.html)**:
  store bersama, satu sinkronisasi terjadwal, tanpa state per proses.

## Persyaratan

- Node.js 22.13 atau lebih baru (hanya ESM).
- Tanpa ketergantungan runtime.
- Store untuk aturan: SQLite melalui `node:sqlite`, atau MySQL, MariaDB,
  atau PostgreSQL melalui driver Anda; serta store penghitung yang dipakai
  bersama oleh setiap proses.

[Instalasi](https://terrylinooo.github.io/shieldon.js/id/guide/installation.html#requirements)
memuat detail lengkapnya.

## Mulai cepat

Pasang paketnya:

```sh
npm install shieldon
```

Tempatkan firewall di depan server `node:http`. Store di sini menggunakan
SQLite melalui `node:sqlite`; lihat
[Penyimpanan](https://terrylinooo.github.io/shieldon.js/id/guide/storage.html)
untuk MySQL, PostgreSQL, dan cache.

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

Permintaan yang diloloskan firewall akan sampai ke listener Anda. Permintaan yang diblokir
mendapatkan halaman 403 (dengan CAPTCHA jika diberi tantangan) atau halaman antrean 503,
atau JSON jika klien meminta JSON. Pengunjung yang menyelesaikan
CAPTCHA akan kembali ke halaman yang dimintanya.

Dengan Express atau connect, gunakan middleware sebagai gantinya, sebelum rute Anda:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Di balik CDN atau load balancer, beri tahu firewall terlebih dahulu
(`visitors: new VisitorFactory({ trustedProxies: [...] })`, atau
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), jika tidak setiap pengunjung akan terlihat
seperti alamat proxy dan proxy itu sendiri yang akan diblokir; lihat
[Instalasi](https://terrylinooo.github.io/shieldon.js/id/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Jadwalkan pembersihan (`PruneExpired`, `counters.prune()`) di satu server.

[Instalasi](https://terrylinooo.github.io/shieldon.js/id/guide/installation.html)
membahas setiap langkah secara lengkap, dan
[Framework](https://terrylinooo.github.io/shieldon.js/id/guide/frameworks.html)
menunjukkan Express, Fastify, Koa, Hono, NestJS, dan Next.js.

## Dokumentasi

[Indeks dokumentasi](https://terrylinooo.github.io/shieldon.js/id/guide/)
menjelaskan setiap dokumen.

- **Memulai:** [Instalasi](https://terrylinooo.github.io/shieldon.js/id/guide/installation.html),
  [Cara kerja](https://terrylinooo.github.io/shieldon.js/id/guide/how-it-works.html),
  [Konfigurasi](https://terrylinooo.github.io/shieldon.js/id/guide/configuration.html),
  [Middleware](https://terrylinooo.github.io/shieldon.js/id/guide/middleware.html),
  [Framework](https://terrylinooo.github.io/shieldon.js/id/guide/frameworks.html).
- **Perlindungan:** [Komponen aturan](https://terrylinooo.github.io/shieldon.js/id/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/id/guide/honeypot.html),
  [Probe pemindai](https://terrylinooo.github.io/shieldon.js/id/guide/scanner-probes.html),
  [Pemblokiran lintas situs](https://terrylinooo.github.io/shieldon.js/id/guide/cross-site-bans.html),
  [Cookie JavaScript](https://terrylinooo.github.io/shieldon.js/id/guide/javascript-cookie.html),
  [Driver CAPTCHA](https://terrylinooo.github.io/shieldon.js/id/guide/captcha.html).
- **Operasi:** [Penyimpanan](https://terrylinooo.github.io/shieldon.js/id/guide/storage.html),
  [Peringatan](https://terrylinooo.github.io/shieldon.js/id/guide/alerts.html),
  [Firewall edge](https://terrylinooo.github.io/shieldon.js/id/guide/edge-firewalls.html),
  [Pemblokiran dengan fail2ban](https://terrylinooo.github.io/shieldon.js/id/guide/fail2ban.html),
  [Berjalan di beberapa server](https://terrylinooo.github.io/shieldon.js/id/guide/several-servers.html),
  [Batasan yang diketahui](https://terrylinooo.github.io/shieldon.js/id/guide/known-limitations.html).
- **Di luar tahap bawaan:** [Memperluas Shieldon](https://terrylinooo.github.io/shieldon.js/id/guide/extending.html).

[PORTING.md](../PORTING.md) memetakan setiap berkas PHP ke padanannya di TypeScript
dan mencantumkan setiap perbedaan yang disengaja dari PHP.
[CHANGELOG.md](../CHANGELOG.md) mencantumkan perubahan untuk setiap rilis.

## Juga tersedia untuk

- [PHP](https://github.com/terrylinooo/shieldon), versi aslinya, dengan
  integrasi Laravel kelas satu dan panel admin
  ([dokumentasi](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Pengembangan

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

Situs dokumentasi berada di `docs/`: `npm run docs:dev` di sana akan menyajikannya,
dan `npm run docs:check -- <code>` memeriksa sebuah terjemahan.

## Penulis

Dibuat oleh **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Bahasa Indonesia)](https://terryl.in/id/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Lisensi

MIT, lihat [LICENSE](../LICENSE).
