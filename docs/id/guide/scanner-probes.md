# Probe pemindai

[Semua dokumentasi](README.md)

Pemindai kerentanan mencoba jalur yang sama di setiap situs: `/.env`,
`/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, nama sebuah web shell. Tahap `ProbeRule`
menolak permintaan tersebut dan memblokir klien yang terus mencoba. Halaman ini
membahas pemblokirannya, katalog jalur, cara memilih grup dan menulis pola,
mengapa rute Anda sendiri selalu menang, dan bagaimana tahap ini melihat
permintaan yang tidak ditangani rute mana pun.

## Apa yang dilakukannya {#what-it-does}

`ProbeRule` menolak permintaan ke jalur probe, dengan metode apa pun, dengan
alasan `scan_probe`, dan memblokir klien setelah ia membuat `banAfter`
permintaan semacam itu dalam `banWindow` detik (3 kali dalam 10 menit secara
bawaan) selama `banSeconds` (satu hari; `null` berarti selamanya, yang juga
mendorongnya ke [firewall edge](edge-firewalls.md)). Setiap probe tetap ditolak
dalam kedua kasus: hitungan ini hanya melindungi orang yang mengikuti satu
tautan usang, sementara pemindai mencoba puluhan.

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- Tahap ini meminta pemblokiran; `RequestedBans` milik `Firewall`
  menyimpannya, dan menghitung probe di store penghitung yang Anda
  berikan. Tanpa `counters`, probe pertama langsung memblokir; tanpa
  `requestedBans`, tidak ada yang diblokir.
- Hitungannya disimpan di store penghitung, sehingga dibagi bersama oleh
  proses dan server Anda jika store tersebut juga dibagi bersama.
- Klien IPv6 dihitung berdasarkan jaringannya (`ipv6Prefix` milik
  `RequestedBans`, /64 secara bawaan), seperti yang dilakukan filter frekuensi;
  setiap alamat yang tertangkap hitungan tersebut diblokir.
- Pemblokirannya memicu [peringatan](alerts.md) sebagai `probe_ban`, yang tidak
  termasuk jenis peringatan bawaan, karena probe adalah kebisingan latar di
  situs publik mana pun.

## Katalog {#the-catalogue}

Jalur-jalurnya dikelompokkan dalam grup, disimpan di `DefaultCatalogue.GROUPS`
dan diperbarui bersama paket:

| Grup           | Contoh                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, di kedalaman mana pun                 |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (bukan `wp-content/uploads`) |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` di kedalaman mana pun; `/pma/`, `/adminer/` dari root                                            |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                      |
| `cms`          | Jalur Drupal, Joomla, Magento, TYPO3, dan CMS lainnya                                                                           |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; `/actuator/` dari root                                 |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                            |
| `backups`      | `*.sql` dan arsipnya, `backup.zip`, `site.tar.gz`, `*.php.bak` dan salinan editor lainnya; `/backup/`, `/backups/` dari root    |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                |
| `devices`      | Jalur router, gateway VPN, Exchange, Tomcat, WebLogic, dan Solr                                                                 |
| `php_files`    | URL `.php`, `.asp`, `.aspx`, atau `.jsp` apa pun; mati secara bawaan, untuk aplikasi yang tidak menyajikan satu pun             |

Pola yang berupa kata biasa (`backups`, `adminer`, `actuator`) hanya cocok dari
root, sehingga `/settings/backups` tetap milik Anda.

## Memilih grup dan pola {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` berisi semua grup kecuali yang ada di
  `DefaultCatalogue.OFF` (`php_files`). Sebagai gantinya, berikan nama grup
  yang ingin dikecualikan, seperti di atas. Bangun di atasnya alih-alih
  menyalin daftarnya, agar pembaruan membawa jalur yang mulai dicoba pemindai
  sejak saat itu.
- Aplikasi Node.js tidak menyajikan berkas `.php`, sehingga `php_files` sering
  layak dinyalakan: `DefaultCatalogue.groups([])` mempertahankan semua grup.
- Tambahkan grup milik Anda sendiri ke objek tersebut, sebelum atau sesudah
  grup katalog: grup dicoba secara berurutan, dan setiap kecocokan menyebutkan
  grupnya.
- Argumen kedua `ProbeCatalogue` mendaftar pengecualian: jalur yang tidak
  pernah dianggap probe, seperti jalur yang disajikan situs Anda tanpa melalui
  aplikasi, atau yang dulu pernah disajikan (situs yang sudah meninggalkan
  WordPress masih memiliki tautan lama ke `/wp-content/...`).

Untuk melihat apa kata katalog tentang sebuah jalur, tanyakan kepadanya:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Menulis pola {#writing-a-pattern}

Pola ditulis dengan cara yang sama seperti pola di katalog, tanpa ekspresi
reguler:

| Pola            | Mencocokkan                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | Jalur tersebut, dari root.                                                                          |
| `/wp-admin/`    | `/` di akhir: jalur tersebut dan semua yang ada di bawahnya.                                        |
| `/*.sql`        | `*` mewakili karakter apa pun di dalam satu segmen.                                                 |
| `**/.env`       | Segmen pertama `**` cocok di kedalaman mana pun: `/.env`, `/api/.env`, maupun `/laravel/core/.env`. |

Huruf besar/kecil diabaikan. Sebuah pola membutuhkan setidaknya 3 karakter
selain `*` dan `/`, dan paling banyak 8 bintang, sehingga tidak ada pola yang
bisa menangkap semua jalur. Sebuah pola tidak boleh mengakhiri segmen dengan
titik, karena tidak ada jalur yang dibandingkan mempertahankannya. Pola yang
tidak sesuai melempar `InvalidProbePatternError` ketika katalog dibangun.

Jalur dibandingkan setelah didekode dan di-resolve, dengan `\` dibaca sebagai
`/`, setiap segmen dipotong pada byte NUL dan tanpa titik serta spasi di akhir,
sehingga `/%2eenv`, `//.env`, `/x/../.env`, `/.ENV`, dan `/.env.` semuanya
menjadi `/.env`.

## Rute aplikasi Anda selalu menang {#a-route-of-your-app-always-wins}

Jalur yang disajikan aplikasi Anda tidak pernah dianggap probe, apa pun kata
polanya: aplikasi yang menyajikan `/info.php` tetap mempertahankannya. Beri tahu
tahap ini jalur mana yang milik Anda melalui `routes`, sebuah `AppRoutes`: satu
metode, `answering(visitor)`, yang menyebutkan bagian aplikasi mana yang
menangani jalur pengunjung, atau mengembalikan `null`.

- `StaticAppRoutes` menerima daftar jalur yang disajikan aplikasi Anda, ditulis
  sebagai pola (`'/info.php'`, `'/admin/'`, `'**/status.json'`).
- Di atas router milik Anda sendiri, implementasikan `answering()` berdasarkan
  pencocokan router tersebut. Metode ini harus langsung menjawab (tahap ini
  memutuskan di memori) dan tidak pernah melempar error: jalur yang tidak dapat
  ditempatkannya bukan milik aplikasi.
- Rute catch-all (fallback aplikasi single-page, `app.get('*')`) menangani
  semua jalur, sehingga tidak boleh dihitung: kembalikan `null` untuknya, atau
  catch-all akan meloloskan setiap probe.

## Menjangkau probe yang tidak ditangani rute {#reaching-the-probes-no-route-answers}

![Bagaimana probe pemindai mencapai firewall: middleware berjalan sebelum router Anda pada setiap permintaan, sehingga jalur yang tidak ditangani rute mana pun, jalur yang diambil catch-all, dan jalur yang disajikan rute Anda semuanya mencapai tahap probe pemindai; probe ditolak dengan 403 yang dicatat sebagai scan_probe dan klien diblokir pada probe ketiga dalam 10 menit, sedangkan jalur yang disajikan aplikasi Anda (AppRoutes) diteruskan ke handler Anda.](../../images/probes.svg)

Sebagian besar probe tidak cocok dengan rute mana pun di aplikasi Anda.
Middleware Shieldon berjalan sebelum router Anda, pada setiap permintaan,
sehingga tetap melihatnya: letakkan paling awal, sebelum rute, berkas statis,
dan handler 404. Permintaan yang tidak pernah dilihat firewall tidak dapat
ditolak: halaman yang di-cache di depan aplikasi (CDN, berkas statis yang
disajikan web server) tidak pernah mencapai Node.js, begitu pula probe yang
dijawab sendiri oleh web server.

## Hit yang tidak memicu pemblokiran {#hits-that-do-not-ban}

Selebihnya bekerja seperti pada [honeypot](honeypot.md#hits-that-do-not-ban):

- Alamat internal ditolak tetapi tidak pernah diblokir.
- Pemblokiran manual tetap seperti adanya.
- Klien yang mengklaim user agent crawler tepercaya tanpa terverifikasi
  diblokir paling lama 10 menit, jika Anda memberikan `crawlers`.
- Permintaan browser yang dibuat untuk situs lain (`<img>` di halaman orang
  lain yang mengarah ke `/.env`) ditolak tetapi tidak diblokir kecuali Anda
  memberikan `banCrossSite: true`; lihat
  [Pemblokiran lintas situs](cross-site-bans.md)
  untuk mengetahui apa yang ditangkap sakelar tersebut dan apa yang tidak.

Pertahankan tahap ini di bawah aturan IP, aturan tersimpan, dan crawler
tepercaya; izinkan pemindai keamanan milik Anda sendiri sebelum mengarahkannya
ke situs.

## Lihat juga {#see-also}

- [Honeypot](honeypot.md).
- [Pemblokiran lintas situs](cross-site-bans.md).
- [Komponen aturan](rule-components.md): pengecekan urutan.
