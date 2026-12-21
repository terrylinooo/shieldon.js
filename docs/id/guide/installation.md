# Instalasi

[Semua dokumentasi](README.md)

Panduan ini memasang Shieldon di aplikasi Node.js: paketnya, tabel-tabelnya, firewall dan middleware, alamat klien di balik proxy, serta pembersihan terjadwal. Panduan ini diakhiri dengan pemeriksaan yang perlu dijalankan dan apa yang harus dilakukan setelah memperbarui Shieldon. Untuk Express, Fastify, Koa, dan framework lainnya, lihat [Framework](frameworks.md).

## Persyaratan {#requirements}

- Node.js 22.13 atau yang lebih baru. Paket ini hanya mendukung ESM, ditulis dalam TypeScript mode strict, dan menyertakan deklarasi tipenya.
- Tanpa ketergantungan runtime: Shieldon hanya menggunakan modul bawaan `node:` dan `fetch` global.
- Sebuah store untuk aturan tersimpan, log, dan pengaturan: SQLite melalui `node:sqlite` (bawaan), atau MySQL, MariaDB, maupun PostgreSQL melalui beberapa baris kode di atas driver yang sudah Anda gunakan. Lihat [Penyimpanan](storage.md).
- Sebuah store penghitung yang dipakai bersama oleh setiap proses, untuk hitungan filter: store SQL, atau cache yang dapat dijangkau setiap proses (`FileCache` di satu host, adapter di atas Redis atau Memcached untuk beberapa host). Store di dalam proses menghitung setiap proses secara terpisah, sehingga klien yang menyebar permintaannya ke beberapa proses bisa lolos di bawah batas.
- Tidak ada yang diperlukan untuk CAPTCHA gambar, proof-of-work, dan teka-teki geser (semuanya digambar tanpa pustaka gambar apa pun); Google reCAPTCHA dan Cloudflare Turnstile memerlukan kuncinya masing-masing. Lihat [Driver CAPTCHA](captcha.md).

## Memasang paket {#install-the-package}

```sh
npm install shieldon
```

## Membuat tabel {#create-the-tables}

Store SQL menggunakan tabel yang sama dengan store PDO pada paket PHP, sehingga aplikasi PHP dan aplikasi Node dapat berbagi satu basis data. `SqlSchema` membuat apa yang belum ada dan membiarkan sisanya, jadi jalankan setiap kali deploy:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

Prefiks tabel adalah argumen kedua dari `Database` (secara bawaan `shieldon_`).

> **Buat tabel sebelum firewall menerima permintaan.** Aturan tersimpan dibaca pada setiap permintaan. Selama tabel belum ada, dan setiap kali basis data mati, permintaan yang melewati middleware akan gagal dengan error alih-alih diloloskan tanpa diperiksa: firewall gagal tertutup (_fails closed_).

## Melindungi server Anda {#protect-your-server}

Bangun tahap-tahap, store, dan `Firewall` sekali saja saat aplikasi dimulai, lalu pasang middleware di depan aplikasi Anda. Contoh server `node:http` dengan store di SQLite:

<!-- test/plain-node-setup.test.ts runs this wiring. -->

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
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Permintaan yang diloloskan firewall akan sampai ke listener Anda. Permintaan yang diblokir mendapat halaman 403 (dengan CAPTCHA jika diberi tantangan) atau halaman antrean 503, atau JSON jika klien meminta JSON. Formulir CAPTCHA dikirim ke `/shieldon/challenge`, dan pengunjung yang berhasil menyelesaikannya akan dikembalikan ke halaman yang tadi dimintanya.

- Dengan Express atau connect, gunakan `shieldonMiddleware()` dengan opsi yang sama, sebelum rute-rute Anda; lihat [Framework](frameworks.md).
- [Middleware](middleware.md) mencantumkan setiap opsi, seperti ID sesi untuk filter sesi, bahasa halaman, dan nonce Content-Security-Policy.
- Tambahkan tahap yang Anda perlukan: [honeypot](honeypot.md), [probe pemindai](scanner-probes.md), crawler tepercaya, serta aturan dan filter lain di [Cara kerja](how-it-works.md). Berikan semuanya ke `InspectionPipeline` sesuai urutan yang seharusnya dijalankan.
- Jalankan firewall paling awal, sebelum rute dan berkas statis Anda, dan pada setiap permintaan: probe pemindai dan honeypot hanya melihat apa yang sampai kepada mereka.

## Di balik CDN atau load balancer {#behind-a-cdn-or-a-load-balancer}

Di balik CDN atau load balancer, koneksi datang dari proxy, bukan dari pengunjung. Sampai Shieldon diberi tahu, setiap pengunjung memiliki alamat proxy: mereka semua berbagi satu set penghitung, beberapa menit yang sibuk akan memberi tantangan kepada semua orang, dan pemblokiran jatuh pada proxy, dan bersamanya pada setiap pengunjung. Siapkan ini sebelum Anda memasang middleware di depan lalu lintas sungguhan:

- **Di balik edge** (Cloudflare, Amazon CloudFront, load balancer Google, Azure Front Door), bangun pengunjung untuk edge tersebut:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Shieldon kemudian membaca alamat klien dari header edge, dan hanya jika koneksi datang dari rentang alamat yang dipublikasikan edge tersebut. Lihat [IP klien asli di balik edge](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Di balik load balancer atau reverse proxy milik Anda sendiri**, cantumkan alamatnya: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`. Shieldon menelusuri `X-Forwarded-For` dari kanan, melewati alamat-alamat tersebut. Jika ada edge juga di depannya, lihat [Berjalan di beberapa server](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Berikan factory tersebut ke middleware sebagai `visitors`. Shieldon membaca IP klien sendiri: `trust proxy` milik Express dan pengaturan framework serupa tidak dibaca.

## Menjadwalkan pembersihan {#schedule-the-clean-up}

Jalankan ini dari cron atau penjadwal, di satu server saja, jangan pernah pada permintaan:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Memeriksa pengaturan {#check-the-setup}

Kirim satu permintaan buatan melalui firewall dari sebuah skrip, dengan konfigurasi yang sama seperti server, untuk memastikan store merespons dan melihat apa yang diputuskan alur inspeksi:

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

Menjalankannya akan menghitung satu permintaan untuk alamat tersebut, sama seperti permintaan sungguhan.

## Setelah memperbarui Shieldon {#after-updating-shieldon}

Setelah `npm update shieldon`:

1. Jalankan `new SqlSchema(db).create()` (setiap kali deploy, seperti di atas) untuk tabel dan kolom baru.
2. Baca [CHANGELOG.md](../../../CHANGELOG.md) untuk mengetahui apa saja yang berubah.

## Lihat juga {#see-also}

- [Cara kerja](how-it-works.md): apa yang dilakukan firewall terhadap setiap permintaan.
- [Middleware](middleware.md): setiap opsi middleware.
- [Konfigurasi](configuration.md): opsi dari setiap tahap.
