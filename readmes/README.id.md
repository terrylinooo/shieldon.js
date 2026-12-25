<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; dengan `Shieldon.create()`,
gunakan kunci `trustedProxies` dari "Memilih penyimpanan"), jika tidak setiap pengunjung akan terlihat
seperti alamat proxy dan proxy itu sendiri yang akan diblokir; lihat
[Instalasi](https://terrylinooo.github.io/shieldon.js/id/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Jadwalkan pembersihan (`PruneExpired`, `counters.prune()`) di satu server.

[Instalasi](https://terrylinooo.github.io/shieldon.js/id/guide/installation.html)
membahas setiap langkah secara lengkap, dan
[Framework](https://terrylinooo.github.io/shieldon.js/id/guide/frameworks.html)
menunjukkan Express, Fastify, Koa, Hono, NestJS, dan Next.js.

## Memilih penyimpanan

Tempat semua data disimpan adalah pilihan konfigurasi, seperti `config/shieldon.php` pada
paket PHP: satu `database` untuk setiap tabel (aturan, log, pengaturan, state edge, serta
akun, kebijakan autentikasi dua faktor, dan sesi milik panel), `counters` untuk hitungan
filter dan batas laju, serta `panel.sessions` untuk login ke panel. `Shieldon.create()`
membangun setiap store dari konfigurasi tersebut dan mengembalikannya bersama bagian
Firewall dan middleware yang membutuhkannya; tidak ada yang bersifat global, aplikasi
memasang sendiri apa yang diterimanya. Membangun setiap store dengan konstruktornya,
seperti pada contoh di atas, tetap menjadi cara untuk apa pun yang tidak dicakup
konfigurasi.

Berkas SQLite, yang dibuka oleh paket dengan `node:sqlite`:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

Firewall menjalankan `shieldon.pipeline`, sebuah `ArrangedPipeline`: `stages` yang
dikonfigurasi, tahap bawaan Shieldon yang tidak dicantumkan di sana (dalam keadaan
nonaktif), dan komponen yang dibuat di panel, dalam urutan dan dengan sakelar yang
disimpan oleh halaman Rule components di panel. Setiap permintaan membaca pengaturan
tersimpan (dan, selama ada komponen yang aktif, tabel komponen), dan tahap-tahap hanya
dibangun ulang ketika tahap itu sendiri atau komponen yang aktif berubah, sehingga
perubahan yang dibuat di panel, oleh proses ini atau proses lain pada basis data yang
sama, berlaku sejak permintaan berikutnya tanpa perlu restart. Komponen juga disimpan di
basis data (tabel `components` yang dibuat `migrate()`, `SqlComponentRepository`); dengan
`driver: 'memory'`, semuanya, termasuk komponen, hanya milik proses ini. Tahap yang
dinonaktifkan tidak pernah dibangun. Lama pemblokiran sementara juga berasal dari
`bans.temporary_seconds` yang tersimpan (halaman Settings; `firewall({ banSeconds })`
menimpanya). Tanpa `stages`, konfigurasi menjalankan daftar bawaan paket PHP
(`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`, `honeypot`, `probes`,
`user_agent`, `header`, `frequency`).

Tahap milik aplikasi dimasukkan ke `stages` di bawah id-nya: sebuah instance, atau factory
yang hanya dipanggil selama tahap itu aktif. Kelas tahap dengan metode statis `describe()`
memberi tahu panel nama, verdict, dan biayanya tanpa perlu dibangun:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

Objek yang sama tetap dapat dibangun secara manual: `InspectionPipeline` berisi
tahap-tahap yang Anda buat, di dalam `Firewall` milik Anda sendiri. Panel kemudian hanya
mendeskripsikan alur inspeksi tersebut (`panelOptions({ pipeline })`): urutan dan sakelar
di halaman Rule components tidak berpengaruh padanya, dan halaman System memberi
peringatan tentang hal itu. `panelOptions({ pipeline })` memberikan `components`, `traps`,
dan `routes` yang dikonfigurasi kepada panel untuk ditampilkan dan diuji coba (dry run).

Factory milik aplikasi menerima pengaturan dan tata letak yang menjadi dasar
pembangunannya; dry run di panel memakai ulang tahap yang telah dibangun firewall
alih-alih memanggil factory itu lagi. Factory atau instance yang ditempatkan di bawah id
salah satu tahap bawaan Shieldon (`ip`, `header`...) menggantikan cara tahap itu dibangun,
dan panel tetap menampilkannya sebagai tahap Shieldon dengan id tersebut.

MySQL, MariaDB, atau PostgreSQL berjalan di atas koneksi milik aplikasi: adaptor
`SqlConnection` dari
[Penyimpanan](https://terrylinooo.github.io/shieldon.js/id/guide/storage.html#sql-stores)
di atas `mysql2` atau `pg` (`driver: 'pgsql'` untuk PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Penghitung dan sesi panel dapat ditempatkan di cache yang dipakai bersama oleh setiap
proses, seperti Redis, sementara aturan tetap di basis data (cache bisa saja membuangnya).
`Cache` apa pun bisa dipakai: cukup beberapa baris kode di atas klien yang digunakan
aplikasi.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

Di balik jaringan edge atau load balancer, `trustedProxies` menyatakannya sekali untuk
firewall dan panel (`shieldon.trusted_proxies` pada paket PHP): `shieldon.visitors`, yaitu
`VisitorFactory` yang diberikan oleh `middleware()` maupun `panelOptions()`, memercayai
rentang alamat yang dipublikasikan preset (`VisitorFactory.forEdge()`, atau rentang yang
diperbarui dari `rangesDirectory` jika direktori itu memuatnya) serta `proxies`, dan
membaca alamat klien dari header edge. Halaman Edge dan halaman System di panel
menampilkan preset tersebut, sehingga keduanya tidak pernah berbeda dengan firewall:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Firewall edge yang disiapkan di halaman Edge firewalls panel (`edge.*` dalam pengaturan
statis atau yang disimpan dari panel) didorong oleh `shieldon.runEdgeSync()`: jalankan
dari tugas terjadwal. Fungsi ini membangun `SyncEdge` (`shieldon.syncEdge()`) di atas
driver yang dicantumkan `edge.drivers`, menyimpan hasil setiap eksekusi untuk halaman
Edge, mematuhi sakelar "Dry run" (`edge.dry_run`), dan menjaga crawler yang telah
diverifikasi tahap crawler tepercaya agar tidak masuk ke edge selama
`edge.skip_trusted_bots` aktif, seperti yang ditampilkan halaman Edge blocklist. Untuk
"Sync soon after each ban or unban" (`edge.sync_on_change`), berikan listener dari
`shieldon.edgeSyncOnChange()` ke `EventDispatcher` tempat firewall dan aksi (`BanIp`,
`UnbanIp`, ...) mengirim event: fungsi ini menjalankan satu sinkronisasi beberapa detik
setelah serangkaian perubahan, di dalam proses ini, selama sakelarnya aktif.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` menyimpan semuanya di proses ini, hilang saat restart dan
tidak dibagikan antarproses: hanya untuk pengujian dan demo.

Satu server atau beberapa:

- `sqlite` adalah satu host: satu berkas di disk lokalnya, hanya untuk proses di host
  tersebut (bukan di network share).
- `mysql` dan `pgsql` dipakai bersama oleh setiap server yang terhubung: aturan,
  pemblokiran, log, akun, dan secara bawaan juga penghitung serta sesi. Penghitungnya
  (`SqlCounterStore`) menghitung secara atomik, sehingga permintaan yang berebut di
  beberapa server tidak pernah kehilangan hitungan.
- Penghitung dan sesi `cache` dipakai bersama oleh setiap proses pada cache tersebut,
  tetapi `CacheCounterStore` tidak atomik: dua permintaan pada saat yang sama bisa
  terhitung hanya sekali. Pada basis data MySQL atau PostgreSQL bersama, penghitung
  `database` sudah dipakai bersama dan akurat; cache berguna untuk mengurangi beban basis
  data.
- Penghitung atau sesi `memory` bersifat per proses meskipun basis datanya dipakai
  bersama: setiap proses menghitung sendiri, dan login hanya berlaku di proses yang
  membuatnya.

Kunci cache diawali dengan `shieldon.`: dua aplikasi pada satu Redis masing-masing
memerlukan database sendiri (`SELECT`) atau `CacheCounterStore` dan `CacheSessionStore`
sendiri dengan `prefix`, yang dibangun secara manual. `migrate()` membuat setiap tabel,
termasuk tabel `counters` dan `panel_sessions` ketika store tersebut berada di cache
(tabel itu tetap kosong). `requestedBans` milik honeypot tidak dibangun oleh `firewall()`:
berikan melalui opsinya di atas `shieldon.stores.rules`.

| Kunci                                                                                          | Nilai                                                         | Bawaan                                                               |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                          | driver dari koneksi, atau `sqlite` jika ada `path`; selain itu wajib |
| `database.path`                                                                                | berkas SQLite                                                 | wajib untuk `sqlite` (atau sebuah `connection`)                      |
| `database.connection`                                                                          | `SqlConnection` milik aplikasi                                | wajib untuk `mysql` dan `pgsql`                                      |
| `database.prefix`                                                                              | prefiks tabel                                                 | `shieldon_`                                                          |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                                 | `database` (`memory` dengan basis data memory)                       |
| `counters.cache`                                                                               | `Cache` milik aplikasi                                        | wajib untuk `cache`                                                  |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | opsi panel                                                    | seperti `PanelOptions`; tanpa `secretKey` tidak ada panel            |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                                 | seperti `counters.driver`                                            |
| `panel.sessions.cache`                                                                         | `Cache` milik aplikasi                                        | wajib untuk `cache`                                                  |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (atau `gcp`), `azure`           | tidak ada: alamat koneksi adalah alamat klien                        |
| `trustedProxies.proxies`                                                                       | alamat dan rentang CIDR                                       | tidak ada                                                            |
| `trustedProxies.rangesDirectory`                                                               | tempat `EdgeRanges.write()` menyimpan rentang yang diperbarui | rentang yang disertakan Shieldon                                     |

Driver yang tidak memerlukan objek dari aplikasi juga dapat diambil dari variabel
lingkungan: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`, `SHIELDON_DB_PREFIX`,
`SHIELDON_COUNTERS_DRIVER`, `SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`,
`SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES`, dan
`SHIELDON_TRUSTED_PROXY_PRESET`. Kunci yang ditetapkan konfigurasi mengalahkan
variabelnya, dan variabel mengalahkan nilai bawaan: kode menyatakan apa yang wajib,
deployment mengisi sisanya. Lokasi basis data dihitung sebagai satu kunci: jika
konfigurasi menyebut driver, path, atau koneksi, `SHIELDON_DB_DRIVER` tidak dibaca, dan
`SHIELDON_DB_PATH` hanya memberikan berkas untuk driver `sqlite` yang disebut konfigurasi
tanpa berkas. Variabel kosong, atau `panel.secretKey` kosong, dianggap tidak diatur.
Konfigurasi yang ditolak menyebut nama kuncinya, serta nama variabelnya jika variabel itu
yang bermasalah (`database.connection is required for driver mysql: ...`); pesan tersebut
tidak pernah menampilkan nilai yang mungkin berisi rahasia. `console.log(shieldon)` tidak
menampilkan kunci rahasia: konfigurasi yang telah diperiksa bersifat privat, dan
`shieldon.drivers` memberi tahu driver mana yang dipilih.

Baris perintah membaca konfigurasi yang sama: berkas JSON dengan kunci yang sama
(`--config shieldon.json`), atau variabel lingkungan saja. Baris perintah hanya membaca
basis data dan `panel.sessions` (dengan variabel `SHIELDON_DB_*` dan
`SHIELDON_PANEL_SESSIONS_DRIVER`): kunci rahasia panel dan penghitung adalah milik server,
sehingga `shieldon.json` yang dipakai bersama tetap berfungsi di shell tanpa keduanya.
Sesi pada cache yang tidak diberikan ke perintah akan dilewati; kata sandi baru tetap
mengakhirinya, karena setiap sesi menyimpan sidik jari kata sandi yang dipakai untuk
login.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Berkas JSON tidak dapat memuat koneksi, sehingga untuk MySQL dan PostgreSQL aplikasi
menjalankan perintah dari skripnya sendiri, yang memberikan koneksi tersebut:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Panel admin (pratinjau)

Paket ini menyertakan panel admin Shieldon 3.x: frontend React yang sama dengan paket PHP,
sudah di-build dan dikirim di dalam paket (tidak ada tooling Node yang perlu dijalankan
untuknya), dan disajikan oleh paket ini di bawah sebuah path situs Anda, secara bawaan
`/shieldon`. Pratinjau ini menyajikan halaman login, halaman-halaman panel dan berkas
hasil build-nya, proses login (kata sandi, lalu kode dari aplikasi autentikator atau kode
pemulihan), halaman Account (kata sandi, autentikasi dua faktor, kode pemulihan), dan
halaman baca-saja: halaman Dashboard, Rules, Logs, Audit log, Users, Settings, dan System,
halaman Edge firewalls (penyiapan tiap penyedia, uji koneksi, alamat yang ditampung atau
sedang menunggu, serta rentang alamat jaringan edge), dan halaman Rule components (alur
inspeksi beserta apa yang salah pada urutannya, dry run sebuah permintaan, serta probe
pemindai dengan penguji path). Pemeriksaan kesehatan di halaman System adalah pemeriksaan
dari `shieldon:doctor` milik paket PHP yang berlaku di sini: setiap store menjawab
pembacaan (akun, sesi, kebijakan autentikasi dua faktor, aturan, log, log audit, dan state
sinkronisasi edge), store penghitung dapat menghitung, kredensial tersimpan dapat dibuka
dengan kunci rahasia, alur inspeksi firewall dapat dibangun dan urutannya lolos pengecekan
urutan, serta peringatan ketika belum ada Owner (jalankan `npx shieldon admin create`),
ketika penghitung berada di memori satu proses atau satu berkas SQLite, ketika
`edge.dry_run` aktif, dan ketika firewall edge yang tercantum belum pernah tersinkron.
Mengubah aturan, pengaturan, akun, komponen, dan edge dari panel akan hadir di rilis
berikutnya.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Dengan Express atau connect: `app.use(shieldonPanelMiddleware(panel))`, yang meneruskan
setiap permintaan di luar path panel. Berikan `visitors` milik firewall ke panel (sebuah
`VisitorFactory` dengan proxy tepercaya Anda) agar keduanya melihat alamat klien yang
sama; halaman Edge menampilkan preset dari factory yang dibangun
`VisitorFactory.forEdge()` (`Shieldon.panelOptions()` memberikan yang telah
dikonfigurasi).

Halaman Rule components menampilkan dan menata alur inspeksi milik firewall itu sendiri:
berikan `ArrangedPipeline` yang dijalankan firewall ke panel sebagai `pipeline`
(`Shieldon.panelOptions()` melakukannya), maka urutan dan sakelar yang disimpannya berlaku
sejak permintaan berikutnya. Tahap, komponen (`ComponentRepository`:
`SqlComponentRepository` di basis data, `InMemoryComponentRepository` di memori), serta
`traps` dan `routes` honeypot adalah milik alur inspeksi, yang juga dipakai oleh dry run
dan penguji probe-nya; panel kemudian membaca pengaturan alur inspeksi tersebut, jadi
jangan berikan `settings` dan `staticSettings` panel. `InspectionPipeline` yang dibangun
manual hanya dideskripsikan di sana: urutan dan sakelarnya tidak berpengaruh padanya, dan
halaman System memberi peringatan tentang hal itu; berikan `components`, `traps`, dan
`routes` dari alur inspeksi tersebut ke panel agar panel menampilkannya dan dry run-nya
menjalankannya.

Panel memiliki akun sendiri. Owner pertama hanya dibuat melalui baris perintah, tidak
pernah melalui web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

Kata sandi diminta dua kali tanpa ditampilkan di layar (`--password-stdin` membacanya dari
standard input sebagai gantinya, untuk skrip). Perintah ini juga membaca konfigurasi dari
"Memilih penyimpanan" (`--config shieldon.json`, variabel `SHIELDON_DB_*`, atau skrip
milik aplikasi dengan `shieldonCli()` untuk MySQL dan PostgreSQL), atau modul yang default
export-nya berupa opsi panel, atau fungsi yang menghasilkan opsi tersebut: perintah lalu
menggunakan `accounts` (serta `sessions`, `hasher`) miliknya. `npx shieldon admin --help`
mencantumkan setiap tugas dan opsi. Kata sandi menggunakan PBKDF2-HMAC-SHA256 dengan 600
000 iterasi. Kata sandi baru mengakhiri setiap sesi yang login dengan kata sandi lama, di
store mana pun server menyimpan sesinya (termasuk memorinya sendiri): setiap sesi
menyimpan sidik jari hash kata sandi yang dipakai saat login, dan panel memeriksanya di
setiap permintaan.

Proses login mengikuti kontrak panel: kata sandi yang salah dibatasi per nama pengguna dan
alamat (5 per menit) dan per alamat (20), kode yang salah per akun (5 per menit dari satu
alamat, 15 dalam 15 menit dari semua alamat); kata sandi baru memerlukan kata sandi saat
ini dalam permintaan yang sama; mengaktifkan atau menonaktifkan autentikasi dua faktor dan
membuat kode pemulihan baru memerlukan kata sandi (atau kode) yang dimasukkan dalam 15
menit terakhir. Setiap login dan peristiwa akun masuk ke log audit, yang ditampilkan
halaman Audit log, begitu pula setiap perubahan yang dibuat `shieldon admin` (create,
password, reset-2fa), dicatat sebagai perubahan dari baris perintah: `SqlAuditStore`
menyimpannya di tabel `panel_audit` (dibuat oleh `PanelSqlSchema`), `InMemoryAuditStore`
di memori proses ini, 10 000 entri terbaru. Opsi `audit` dan tipenya masih eksperimental
hingga log audit panel lengkap: keduanya dapat berubah dalam rilis minor. Dengan
`Shieldon.create()`, `panelOptions()` memberikan setiap store ini dari konfigurasi,
beserta `ArrangedPipeline` milik firewall dan `visitors`-nya, sehingga halaman Edge
menampilkan preset dari `trustedProxies`. Halaman-halaman panel membicarakan paket ini
dalam ke-15 bahasa (pengaturan statis dan alur inspeksi aplikasi, perintah `npx shieldon`,
Node.js), bukan `config/shieldon.php`, `.env`, atau `php artisan` milik paket PHP, dengan
tiga pengecualian yang ditulis frontend di komponennya alih-alih di pesannya, yang akan
diselesaikan kontrak di tahap berikutnya: selama Owner pertama belum ada, petunjuk
penyiapan di halaman login berbunyi `php artisan shieldon:admin create` (jalankan `npx
shieldon admin create` di atas sebagai gantinya); serta path konfigurasi cadangan di
halaman System dan perintah instalasi MCP di halaman API keys (halaman atau state yang
belum disajikan port ini) menyebut `config/shieldon.php` dan `composer require
laravel/mcp`. [PANEL.md](../PANEL.md) mencantumkannya. [PANEL.md](../PANEL.md) menjelaskan
cara frontend disalin dari repositori PHP dan di-build, serta di mana server ini berbeda
dari server PHP.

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

Situs dokumentasi berada di `docs/`: `npm run docs:dev` di sana akan menyajikannya,
dan `npm run docs:check -- <code>` memeriksa sebuah terjemahan.

## Penulis

Dibuat oleh **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Bahasa Indonesia)](https://terryl.in/id/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Lisensi

MIT, lihat [LICENSE](../LICENSE).
