# Dokumentasi Shieldon for JavaScript

Panduan untuk memasang, mengonfigurasi, dan menjalankan Shieldon for
JavaScript / TypeScript (Node.js), port dari Core firewall aplikasi web
Shieldon 3.x. Mulailah dengan [Instalasi](installation.md) dan
[Cara kerja](how-it-works.md); selebihnya dapat dibaca dalam urutan mana pun. Halaman
utama proyek ini ada di [README](../../../readmes/README.id.md).

Panduan di bawah ini ditujukan bagi pengguna yang memasang dan menjalankan Shieldon. Panduan
yang lebih panjang dari 400 baris diawali dengan daftar bagiannya.

## Memulai {#getting-started}

| Dokumen                         | Cakupan                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [Instalasi](installation.md)    | Persyaratan, paket, tabel, middleware, alamat klien di balik CDN atau load balancer, tugas terjadwal, pembaruan Shieldon.                       |
| [Cara kerja](how-it-works.md)   | Istilah, lapisan pertahanan, alur inspeksi, putusan, aturan, filter, pemblokiran, dan event.                                                    |
| [Konfigurasi](configuration.md) | Opsi setiap tahap, pengaturan runtime, aksi untuk memblokir dan mengizinkan, serta halaman untuk pengunjung dan terjemahannya.                  |
| [Middleware](middleware.md)     | `shieldonHandler`, `shieldonMiddleware`, dan `Shield`: setiap opsi, formulir tantangan, kegagalan, dan putusan atas permintaan yang diloloskan. |
| [Framework](frameworks.md)      | Express, Fastify, Koa, Hono, NestJS, dan Next.js.                                                                                               |

## Perlindungan {#protection}

| Dokumen                                        | Cakupan                                                                                                               |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| [Komponen aturan](rule-components.md)          | Urutan tahap dan pengecekan urutan, komponen yang dibuat dari data tanpa kode, menguji sebuah permintaan.             |
| [Honeypot](honeypot.md)                        | URL umpan yang disembunyikan di dalam JavaScript Anda yang akan memblokir siapa pun yang memintanya.                  |
| [Probe pemindai](scanner-probes.md)            | Menolak jalur yang sering dicoba pemindai kerentanan, dan memblokir klien yang terus mencoba.                         |
| [Pemblokiran lintas situs](cross-site-bans.md) | Mengapa permintaan yang dibuat browser untuk situs lain tidak diblokir secara bawaan, dan opsi untuk memblokirnya.    |
| [Cookie JavaScript](javascript-cookie.md)      | Memberikan tantangan kepada klien yang tidak menjalankan JavaScript, serta menjaga klien AJAX dan API tetap berjalan. |
| [Driver CAPTCHA](captcha.md)                   | Gambar, proof of work, teka-teki geser, reCAPTCHA, dan Turnstile: apa yang dibuktikan dan biaya masing-masing.        |

## Operasi {#operations}

| Dokumen                                           | Cakupan                                                                                                                             |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [Penyimpanan](storage.md)                         | SQLite, MySQL, PostgreSQL, dan cache: store, tabelnya, dan transaksinya.                                                            |
| [Peringatan](alerts.md)                           | Peringatan pemblokiran melalui Slack, Discord, dan Telegram, serta perlindungan dari banjir notifikasi.                             |
| [Firewall edge](edge-firewalls.md)                | Mengirim pemblokiran permanen ke Cloudflare, AWS WAF, Google Cloud Armor, atau Azure WAF, serta membaca alamat klien di balik edge. |
| [Pemblokiran dengan fail2ban](fail2ban.md)        | Menjatuhkan alamat yang diblokir pada satu server yang diakses secara langsung.                                                     |
| [Berjalan di beberapa server](several-servers.md) | State apa saja yang disimpan di mana dan apa yang harus dibagikan oleh setiap proses dan server.                                    |
| [Batasan yang diketahui](known-limitations.md)    | Kompromi yang perlu diketahui.                                                                                                      |

## Di luar tahap bawaan {#beyond-the-built-in-stages}

| Dokumen                             | Cakupan                                                          |
| ----------------------------------- | ---------------------------------------------------------------- |
| [Memperluas Shieldon](extending.md) | Tahap, driver CAPTCHA, pengaturan, dan store milik Anda sendiri. |

## Untuk kontributor {#for-contributors}

[PORTING.md](../../../PORTING.md) memetakan setiap berkas PHP ke padanannya di TypeScript
dan mencantumkan setiap perbedaan yang disengaja dari paket PHP;
[CHANGELOG.md](../../../CHANGELOG.md) mencantumkan perubahan untuk setiap rilis.
