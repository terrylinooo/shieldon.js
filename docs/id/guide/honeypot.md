# Honeypot

[Semua dokumentasi](README.md)

Pemindai mengekstrak endpoint API dari skrip suatu situs lalu mencobanya.
Honeypot memberi mereka umpan untuk ditemukan: URL umpan yang tampak seperti
endpoint pembayaran, pesanan, dan akun, disembunyikan di dalam JavaScript hasil
build Anda, yang tidak akan pernah diminta oleh manusia. Halaman ini membahas
apa yang terjadi ketika salah satunya diminta, permintaan yang ditolak tanpa
pemblokiran, cara menyiapkan perangkap, dan cara menjaganya tetap bekerja.

![Honeypot: TrapGenerator menulis jalur umpan ke shieldon-honeypot.json; proses build Anda menaruh kode umpan yang menyebut jalur tersebut di dalam JavaScript hasil build; pemindai yang meminta umpan akan ditolak dan diblokir, sementara permintaan browser lintas situs ditolak tetapi tidak diblokir secara bawaan.](../../images/honeypot.svg)

## Apa yang dilakukan perangkap {#what-a-trap-does}

Permintaan ke sebuah perangkap, dengan metode apa pun, ditolak dan alamatnya
diblokir selama `banSeconds` (86.400, satu hari; `null` berarti selamanya, yang
juga mendorongnya ke [firewall edge](edge-firewalls.md); pemblokiran yang
kedaluwarsa tetap berada di aplikasi). Alasan putusannya adalah `honeypot`, dan
pemblokirannya memicu [peringatan](alerts.md) sebagai `honeypot_ban`.

Tahap ini hanya meminta pemblokiran: berikan `RequestedBans` kepada `Firewall`
untuk menyimpannya. Tanpanya, setiap permintaan ke perangkap hanya ditolak,
tidak lebih.

## Hit yang tidak memicu pemblokiran {#hits-that-do-not-ban}

Beberapa hit ditolak tanpa pemblokiran, agar tidak ada yang bisa membalikkan
honeypot untuk menjebak pengunjung Anda sendiri:

- Permintaan browser yang bukan berasal dari fetch skrip situs sendiri: hanya
  `Sec-Fetch-Site` bernilai `same-origin` (atau `none`), `Sec-Fetch-Dest`
  bernilai `empty`, `Sec-Fetch-Mode` bernilai `cors` (atau `same-origin`), dan
  tanpa `Sec-Purpose` yang diblokir. Tag `<img>` di situs lain yang mengarah ke
  perangkap, tautan ke sana, serta `<a ping>` atau `<link rel=prefetch>` dalam
  HTML yang diposting pengguna Anda tidak akan memblokir siapa pun. Permintaan
  tanpa satu pun header tersebut (pemindai, skrip, klien baris perintah) tetap
  diblokir, kecuali jika mengirimkan `Sec-Purpose` (prefetch atau prerender).

  Header tersebut adalah klaim dari klien: pemindai yang mengirim
  `Sec-Fetch-Site: cross-site` pada setiap permintaan akan lolos dari
  pemblokiran. Setiap permintaannya ke perangkap tetap ditolak, tetapi
  alamatnya tidak diblokir untuk bagian situs lainnya. Untuk tetap
  memblokirnya, berikan `banCrossSite: true`: permintaan yang menyatakan
  `Sec-Fetch-Site: cross-site` atau `same-site` kemudian akan memicu
  pemblokiran apa pun nilai header lainnya. Konsekuensinya adalah serangan yang
  dicegah oleh pengaturan bawaan: halaman apa pun yang dibuka pengunjung Anda dapat
  menaruh perangkap di dalam `<img>` dan membuat mereka terblokir. Perangkap
  disembunyikan di skrip Anda, sehingga halaman tersebut harus membaca bundle
  Anda untuk menemukannya; lihat
  [Pemblokiran lintas situs](cross-site-bans.md).

- Alamat internal (loopback, privat, CGNAT). Di balik proxy yang tidak
  dipercayai oleh `VisitorFactory`, semua klien tampak sebagai proxy;
  memblokirnya akan memblokir semua orang. Percayakan proxy Anda terlebih
  dahulu (lihat
  [Instalasi](installation.md#behind-a-cdn-or-a-load-balancer)).

## Penyiapan {#setting-it-up}

1. Buat berkas perangkap sekali, lalu simpan bersama aplikasi (commit, atau
   tulis di server dan pertahankan di setiap deploy):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Kode ini menulis jalur seperti `/api/v2/orders/8507519/refund` atau
   `/api/internal/invoices/9447806/pdf`, dalam format yang sama dengan
   `shieldon-honeypot.json` milik paket PHP. Berikan
   `allowed: (path) => boolean` ke `generate()` untuk menolak jalur yang
   ditangani oleh rute aplikasi Anda.

2. Letakkan `HoneypotRule` di alur inspeksi, di bawah aturan IP dan aturan
   tersimpan, lalu berikan `RequestedBans` kepada `Firewall`:

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. Masukkan perangkap ke dalam skrip hasil build Anda, tempat pemindai mencari
   endpoint. `(await traps.load())?.traps` mendaftar perangkap tersebut
   (`null` jika berkasnya tidak ada atau tidak dapat digunakan); setiap `Trap`
   memiliki `path`, dan `name` yang terlihat seperti nama endpoint
   (`ordersRefund`). Tulis perangkap ke dalam modul yang diimpor front end Anda
   demi efek sampingnya, agar bundler mempertahankannya:

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   Kode tersebut tidak pernah dipanggil: tidak menjalankan apa pun dan tidak
   mengirim permintaan apa pun.

4. Lakukan deploy, dan lewatkan setiap permintaan melalui firewall, dengan
   metode apa pun: perangkap tidak cocok dengan rute Anda mana pun, sehingga
   middleware harus berjalan sebelum 404 dari router Anda.

## Mengelola perangkap {#managing-the-traps}

`await traps.problem()` menyatakan mengapa berkas perangkap tidak dapat
digunakan, atau `null`; `await traps.exists()` menyatakan apakah berkasnya ada.
Untuk merotasi perangkap, tulis berkas baru, bangun ulang front end, dan deploy
keduanya bersamaan. Tahap ini membaca berkas perangkap baru atau yang disunting
pada permintaan berikutnya (satu `stat()` per permintaan, dan satu parse ketika
berkasnya berubah). Tanpa berkas perangkap, tahap ini meloloskan semua orang.

Berkasnya berupa JSON biasa, sehingga Anda juga dapat menyunting jalurnya
secara manual; sebuah jalur harus terdiri dari dua hingga dua belas segmen
berisi huruf, angka, `.`, `_`, `~`, dan `-`. Permintaan dicocokkan dalam huruf
kecil, sehingga `/API/V2/...` adalah perangkap `/api/v2/...`.

## Posisinya dalam urutan {#where-it-sits-in-the-order}

Pertahankan `HoneypotRule` di bawah aturan IP, aturan tersimpan, dan crawler
tepercaya ([pengecekan urutan](rule-components.md#the-order-check) akan
memperingatkan jika tidak): alamat yang diizinkan dan crawler tepercaya, yang
merender skrip dan mungkin mengikuti URL yang ditemukannya, akan melewatinya.

Klien yang mengklaim user agent crawler namun tidak dapat diverifikasi oleh
tahap crawler tepercaya (kuota pencariannya habis, atau DNS gagal) diblokir
paling lama 10 menit jika Anda memberikan `crawlers`; tanpanya, atau tanpa
tahap crawler tepercaya di atasnya yang menolak peniru, tidak ada yang memeriksa
klaim tersebut, dan klien diblokir seperti siapa pun. Pengunjung yang sudah
berada dalam pemblokiran sementara akan menerima halaman tantangan pada
perangkap, sebagaimana di halaman mana pun: pemblokiran baru berlaku setelah
pemblokiran sementara. Izinkan sistem pemantau dan pemindai keamanan milik Anda
sendiri sebelum mengarahkannya ke situs.

## Lihat juga {#see-also}

- [Probe pemindai](scanner-probes.md): tahap lain yang memblokir berdasarkan
  URL yang tidak pernah diminta pengunjung.
- [Pemblokiran lintas situs](cross-site-bans.md).
