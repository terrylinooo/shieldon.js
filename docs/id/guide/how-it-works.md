# Cara kerja

[Semua dokumentasi](README.md)

Halaman ini menjelaskan apa yang dilakukan Shieldon terhadap sebuah permintaan: istilah yang digunakan, lapisan pertahanan yang diterapkan, alur inspeksi yang dilalui setiap permintaan, putusan yang dapat dihasilkan, aturan dan filter yang menghasilkan putusan tersebut, serta pemblokiran yang menyusul. Halaman-halaman yang ditautkan dari sini membahas setiap bagian secara lengkap.

## Istilah {#terms}

| Istilah                                              | Arti                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tahap (_Stage_)                                      | Satu langkah dalam alur inspeksi: berupa aturan atau filter.                                                                                                                                                                                                                                                                                    |
| Aturan (_Rule_)                                      | Tahap yang memutuskan berdasarkan ciri permintaan (alamat, user agent, header, jalur).                                                                                                                                                                                                                                                          |
| Filter                                               | Tahap yang memutuskan berdasarkan perilaku klien dari waktu ke waktu (jumlah permintaannya).                                                                                                                                                                                                                                                    |
| Komponen (_Component_)                               | Tahap yang dibangun dari data, tanpa kode; lihat [Komponen aturan](rule-components.md).                                                                                                                                                                                                                                                         |
| Putusan (_Verdict_)                                  | Keputusan yang dihasilkan suatu tahap: allow (izinkan), deny (tolak), challenge (tantangan), atau queue (antre).                                                                                                                                                                                                                                |
| Diblokir (_Blocked_)                                 | Permintaan yang mendapat putusan apa pun selain allow.                                                                                                                                                                                                                                                                                          |
| Crawler tepercaya (_Trusted crawler_)                | Crawler mesin pencari (Google, Bing, dan lainnya) yang diverifikasi melalui DNS.                                                                                                                                                                                                                                                                |
| Pemblokiran sementara (_Temporary ban_)              | Pemblokiran yang dimulai ketika suatu tahap (biasanya filter) memberikan tantangan kepada pengunjung; berakhir setelah jangka waktu tertentu, atau ketika pengunjung menyelesaikan CAPTCHA.                                                                                                                                                     |
| Pemblokiran permanen (_Permanent ban_)               | Pemblokiran yang tidak pernah berakhir sendiri dan tidak dapat diangkat oleh CAPTCHA: pemblokiran hasil eskalasi, pemblokiran manual tanpa kedaluwarsa, atau pemblokiran yang diminta oleh suatu tahap tanpa kedaluwarsa. Pemblokiran ini, beserta pemblokiran manual dengan kedaluwarsa, dapat didorong ke [firewall edge](edge-firewalls.md). |
| Pemblokiran manual (_Manual ban_)                    | Pemblokiran yang dibuat oleh administrator (`BanIp`), dengan atau tanpa kedaluwarsa. CAPTCHA tidak dapat mengangkatnya.                                                                                                                                                                                                                         |
| Pemblokiran permintaan tahap (_Stage-requested ban_) | Pemblokiran yang diminta oleh suatu tahap saat menolak permintaan, seperti honeypot: secara bawaan selama satu hari, atau tanpa kedaluwarsa.                                                                                                                                                                                                    |

## Lapisan pertahanan {#layers}

![Lapisan Shieldon: permintaan melewati daftar blokir edge (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) yang menjatuhkan klien terblokir, lalu lapisan server opsional yang menjalankan fail2ban, kemudian middleware firewall dan alur inspeksi aplikasi JavaScript / TypeScript (Node.js) Anda yang mengembalikan allow, deny 403, challenge CAPTCHA, atau queue 503; pemblokiran yang kedaluwarsa tetap di aplikasi, sedangkan pemblokiran permanen (melalui eskalasi, mati secara bawaan) dan pemblokiran manual didorong ke edge dan ditulis ke log untuk fail2ban.](../../images/layers.svg)

Shieldon bertahan secara berlapis. Dari luar ke dalam, sebuah permintaan akan bertemu dengan:

- **Edge.** Cloudflare, AWS WAF, Google Cloud Armor, atau Azure WAF, di depan server. Pemblokiran permanen dapat didorong ke sana, sehingga klien yang diblokir langsung dijatuhkan sebelum membebani server sedikit pun. Di balik edge, Shieldon membaca alamat asli klien dari header edge tersebut. Lihat [Firewall edge](edge-firewalls.md).
- **Server** (opsional). fail2ban, di antara edge dan aplikasi. Shieldon tidak pernah mengubah firewall milik server itu sendiri, tetapi beberapa baris kode Anda sendiri dapat menulis setiap pemblokiran permanen ke log yang dibaca fail2ban, sehingga firewall server menjatuhkan klien sebelum Node.js berjalan. Ini cocok untuk server tunggal yang diakses langsung oleh pengunjung; di balik edge, server hanya melihat alamat edge. Lihat [fail2ban](fail2ban.md).
- **Aplikasi.** Shieldon berjalan di depan kode Anda. Aturannya menilai dari tampilan permintaan, filternya menilai dari perilaku klien; klien yang mencurigakan mendapat CAPTCHA dan pemblokiran sementara, dan klien yang terus membandel dapat diblokir selamanya.

## Alur inspeksi {#the-inspection-pipeline}

![Cara permintaan bergerak melalui alur inspeksi: tahap-tahap berjalan berurutan, aturan IP dan aturan tersimpan terlebih dahulu, lalu crawler tepercaya, honeypot, probe pemindai, dan aturan lainnya, kemudian filter; tahap pertama yang mengembalikan putusan menjadi penentu; allow meloloskan permintaan ke aplikasi, deny menjawab 403, challenge menampilkan CAPTCHA dan memulai pemblokiran sementara, queue menjawab 503; permintaan yang tidak diputuskan tahap mana pun akan diizinkan.](../../images/pipeline.svg)

Setiap permintaan menjadi sebuah `Visitor` (IP, user agent, header, sesi, metode, jalur), yang dibangun oleh `VisitorFactory`. `Firewall` menjalankannya melalui `InspectionPipeline`: tahap-tahap yang Anda berikan, secara berurutan. Tahap pertama yang mengembalikan putusan akan menjadi penentu; pengunjung yang melewati semua tahap akan diizinkan.

Urutan yang disediakan Shieldon (`BuiltinStages.CLASSES`, yaitu urutan konfigurasi bawaan paket PHP):

| Tahap                | Dasar keputusannya                                                        |
| -------------------- | ------------------------------------------------------------------------- |
| `IpRule`             | Daftar izin dan daftar tolak IP.                                          |
| `RuleListRule`       | Izin dan pemblokiran yang tersimpan di store aturan.                      |
| `TrustedBotRule`     | Crawler tepercaya: mesin pencari, diverifikasi melalui DNS.               |
| `HoneypotRule`       | Permintaan ke [URL umpan](honeypot.md).                                   |
| `ProbeRule`          | Jalur yang dicoba oleh [pemindai kerentanan](scanner-probes.md).          |
| `UserAgentRule`      | User agent.                                                               |
| `HeaderRule`         | Header permintaan.                                                        |
| `RdnsRule`           | Nama reverse DNS klien.                                                   |
| `FrequencyFilter`    | Seberapa banyak permintaan yang dikirim klien.                            |
| `CookieFilter`       | Apakah klien menjalankan skrip [cookie JavaScript](javascript-cookie.md). |
| `RefererFilter`      | Permintaan tanpa `Referer`.                                               |
| `MultiSessionFilter` | Jumlah sesi per klien.                                                    |
| `SessionLimitFilter` | Pengunjung yang sedang online secara bersamaan.                           |

Masukkan hanya tahap yang Anda inginkan: tahap yang tidak Anda sertakan tidak memakan biaya apa pun. Pertahankan aturan sebelum filter: IP yang diizinkan atau crawler tepercaya akan melewati setiap tahap setelah aturannya. `OrderJudge` memeriksa sebuah urutan dan menyebutkan apa yang salah dengannya (filter di atas daftar izin, aturan tersimpan tidak disertakan padahal pemblokiran sementara aktif, ...); lihat [Komponen aturan](rule-components.md#the-order-check). Permintaan yang tidak diputuskan oleh tahap mana pun mendapatkan `Verdict.undecided()`, yaitu izin: uji putusan dengan `isAllowed()` atau `action`-nya, jangan pernah dengan membandingkannya dengan `Verdict.allow()`.

## Putusan {#verdicts}

| Putusan   | Apa yang diterima pengunjung dari middleware                                                                                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| allow     | Aplikasi Anda.                                                                                                                                                                                      |
| deny      | Halaman penolakan 403.                                                                                                                                                                              |
| challenge | Halaman 403 dengan [CAPTCHA](captcha.md). Menyelesaikannya akan mengangkat pemblokiran sementara pengunjung, mengulang hitungannya dari awal, dan mengembalikannya ke halaman yang tadi dimintanya. |
| queue     | Halaman 503 yang menyatakan situs sedang sibuk (batas pengunjung online).                                                                                                                           |

Klien yang meminta JSON (tipe `Accept` pertamanya adalah JSON) akan mendapat `{"message", "action"}` sebagai gantinya, dengan `retry_after` dan header `Retry-After` jika pemblokirannya berakhir, atau `position` antrean. `Retry-After` juga dikirim bersama halaman 403, dengan sengaja: pemblokiran sementara akan berakhir, dan header inilah yang sudah dibaca klien untuk arti "kembali lagi nanti".

Kode alasan internal (seperti `minutely_limit`) tidak pernah ditampilkan kecuali Anda memberikan `showReason: true` ke middleware: berguna untuk dukungan, tetapi memberi tahu scraper batas mana yang dilanggarnya. Detail putusan tidak pernah ditampilkan. Teks halaman dapat diterjemahkan; lihat [Konfigurasi](configuration.md#pages-and-translations).

## Aturan {#rules}

**Aturan** memutuskan berdasarkan ciri permintaan:

- `IpRule`: alamat IPv4 dan IPv6 serta rentang CIDR. Daftar izin selalu menang; `denyAll` menolak semua yang tidak diizinkan.
- `RuleListRule`: izin dan pemblokiran di store aturan (izin dan pemblokiran manual, pemblokiran sementara, pemblokiran yang diminta tahap), serta eskalasi.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook, dan Twitter, serta crawler apa pun yang Anda tambahkan, diverifikasi melalui reverse DNS dan forward DNS. Crawler tepercaya diizinkan; penyamar yang memakai user agent mereka akan ditolak. Setiap hasil diingat per alamat, dan alamat baru diverifikasi dalam batas kuota lookup per klien dan secara keseluruhan (`lookupsPerClient`, `lookupsTotal`), sehingga banjir crawler palsu tidak dapat membuat resolver terus sibuk.
- `HoneypotRule`: memblokir klien yang meminta URL umpan; lihat [Honeypot](honeypot.md).
- `ProbeRule`: menolak jalur yang dicoba pemindai kerentanan, seperti `/.env` atau `/wp-login.php`, dan memblokir klien yang terus mencoba; lihat [Probe pemindai](scanner-probes.md).
- `UserAgentRule`: potongan user agent yang ditolak, dan secara opsional user agent kosong.
- `HeaderRule`: nilai header yang ditolak, serta header yang dikirim setiap browser dan wajib ada pada permintaan.
- `RdnsRule`: menolak hostname di bawah domain yang Anda cantumkan, dan secara opsional klien tanpa hostname atau yang hostname-nya tidak dapat di-resolve kembali. Aturan ini melakukan lookup DNS pada setiap permintaan (di-cache per alamat) tanpa kuota lookup, jadi gunakan hanya di balik sesuatu yang membatasinya, seperti CDN atau rate limit pada proxy.

[Konfigurasi](configuration.md#the-stages) mencantumkan opsi setiap tahap.

## Filter {#filters}

**Filter** menghitung apa yang dilakukan setiap klien di `CounterStore`, dan memberikan tantangan kepada klien yang melampaui batas:

- `FrequencyFilter`: permintaan per detik, menit, jam, dan hari; setiap batas yang tidak Anda sertakan (atau diatur ke `null`) dinonaktifkan. Nilai bawaan paket PHP adalah 5, 60, 1.000, dan 5.000.
- `CookieFilter`: cookie yang diatur oleh JavaScript; lihat [Cookie JavaScript](javascript-cookie.md).
- `RefererFilter`: permintaan tanpa `Referer`.
- `MultiSessionFilter`: jumlah sesi berbeda per klien. Filter ini memerlukan opsi `sessionId` pada middleware.
- `SessionLimitFilter`: pengunjung yang online secara bersamaan. Alih-alih diberi tantangan, pengunjung yang melampaui batas dimasukkan ke antrean (503). Pengunjung dihitung per sesi, sehingga bot yang membuang cookie sesinya akan mengambil kursi baru di setiap permintaan: pertahankan filter frekuensi di depannya.

Satu klien adalah satu alamat IPv4 atau satu `/64` IPv6 (`ipv6Prefix`). Setiap proses yang melayani permintaan harus berbagi store penghitung yang sama; lihat [Berjalan di beberapa server](several-servers.md).

## Pemblokiran {#bans}

- **Pemblokiran sementara.** Jika `TemporaryBans` diberikan ke `Firewall`, pengunjung yang diberi tantangan oleh suatu tahap akan diblokir selama `seconds` (3.600, satu jam) dan melihat CAPTCHA di setiap permintaan sampai ia menyelesaikannya atau pemblokirannya berakhir. Tanpanya, tantangan hanya berlangsung selama jendela waktu yang memicunya.
- **Eskalasi** (mati secara bawaan). `RuleListRule` dengan `Escalation` akan memblokir selamanya pengunjung terblokir yang terus mengirim permintaan secara beruntun dengan cepat: `attempts` (10) permintaan, masing-masing paling lama `within` (5) detik setelah yang sebelumnya; jeda yang lebih lama dari `resetAfter` (1.800) detik akan memulai hitungan dari awal. Ini memerlukan satu operasi tulis ke store aturan untuk setiap permintaan dari pengunjung yang terblokir. Aktifkan dengan hati-hati: pemblokiran permanen tidak pernah kedaluwarsa, dan manusia pun bisa memicunya (seseorang yang memuat ulang halaman tantangan, aplikasi satu halaman yang mengirim beberapa permintaan per tampilan, banyak pengguna di balik satu IP bersama, crawler media sosial yang mengambil sebuah tautan beberapa kali).
- **Pemblokiran manual** dibuat dengan `BanIp`; lihat [Konfigurasi](configuration.md#actions). CAPTCHA tidak dapat mengangkatnya.
- **Pemblokiran yang diminta tahap.** [Honeypot](honeypot.md) dan [probe pemindai](scanner-probes.md) meminta `Firewall` untuk memblokir klien, secara bawaan selama satu hari; berikan `RequestedBans` untuk menyimpannya. [Tahap buatan Anda sendiri](extending.md#asking-for-a-ban) juga dapat memintanya.

Pemblokiran dibaca oleh `RuleListRule`: tanpanya, pemblokiran sementara tetap disimpan tetapi tidak ada yang menindaklanjutinya. Pemblokiran permanen dapat didorong ke [firewall edge](edge-firewalls.md) dan ke [fail2ban](fail2ban.md).

## Event {#events}

Berikan `EventDispatcher` ke `Firewall` dan ke aksi untuk mengetahui apa yang mereka lakukan: `IpBanned`, `BanEscalated`, dan `VisitorBlocked` dari firewall, `CaptchaPassed` dari `ResolveChallenge`, serta event dari [aksi](configuration.md#actions). [Peringatan](alerts.md) adalah listener dari event-event ini, demikian pula log [fail2ban](fail2ban.md).

## Lihat juga {#see-also}

- [Komponen aturan](rule-components.md): pengecekan urutan dan tahap yang dibangun dari data.
- [Konfigurasi](configuration.md): setiap opsi aturan, filter, dan pemblokiran.
- [Batasan yang diketahui](known-limitations.md).
