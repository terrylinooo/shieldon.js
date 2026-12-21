# Batasan yang diketahui

[Semua dokumentasi](README.md)

Hal-hal yang tidak dilakukan Shieldon for JavaScript, atau dilakukan dengan kompromi yang perlu Anda ketahui
sebelum mengandalkannya.

- **Pemblokiran per alamat, penghitungan per jaringan.** Pemblokiran sementara dan
  eskalasi berlaku per alamat IP, sedangkan filter menghitung klien IPv6 per
  `/64` (`ipv6Prefix`). Klien yang berganti-ganti alamat di dalam `/64`-nya langsung
  memicu filter lagi, karena hitungannya dibagikan, tetapi setiap alamat
  baru mendapatkan pemblokirannya sendiri.
- **Firewall gagal tertutup (_fails closed_).** Jika sebuah store tidak tersedia, permintaan yang melewati
  middleware akan gagal (500, atau `next(error)`) alih-alih lolos tanpa
  diperiksa.
- **`node:sqlite` bersifat sinkron.** Selama sebuah statement menunggu lock milik proses
  lain, seluruh event loop ikut menunggu; lihat
  [Penyimpanan](storage.md). Gunakan MySQL atau PostgreSQL untuk beberapa proses.
- **Pencarian DNS menunggu resolver.** Aturan crawler tepercaya dan rDNS
  menunggu jawaban (hingga `timeout` milik `SystemResolver`, 2 detik
  secara bawaan, per percobaan) sebelum permintaan dilanjutkan. Anggaran pencarian dan
  `CachedResolver` membatasinya; jaga timeout tetap pendek, atau jalankan resolver
  caching lokal.
- **Tanpa panel admin, REST API, atau server MCP.** Semua itu adalah bagian dari
  integrasi Laravel di paket PHP, yang tidak di-port. Aksi,
  pengaturan, pengecekan urutan, dan komponen yang digunakannya sudah di-port: lihat
  [Konfigurasi](configuration.md) dan
  [Komponen aturan](rule-components.md).
- **Komponen** tidak dapat membaca query string atau body (sebuah `Visitor`
  tidak menyimpan keduanya).
- **Halamannya sudah bawaan.** Halaman milik middleware berupa HTML biasa dengan
  teks yang dapat diterjemahkan. Untuk halaman buatan Anda sendiri, panggil `Firewall` secara langsung
  dan tanggapi putusannya sendiri; lihat
  [Middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon tidak pernah mengubah firewall milik server sendiri.** Node.js tidak boleh
  berjalan sebagai root, sehingga nftables dan iptables memang sengaja tidak disentuh. Untuk menjatuhkan
  klien yang diblokir sebelum Node.js berjalan, gunakan
  [firewall edge](edge-firewalls.md), atau [fail2ban](fail2ban.md) pada
  satu server yang diakses secara langsung.

## Lihat juga {#see-also}

- [PORTING.md](../../../PORTING.md): setiap perbedaan yang disengaja dari PHP.
- [CHANGELOG.md](../../../CHANGELOG.md).
