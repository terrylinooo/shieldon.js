# Berjalan di beberapa server

[Semua dokumentasi](README.md)

Shieldon berjalan sama saja di satu proses maupun di beberapa proses: cluster, PM2,
beberapa container, atau beberapa server di balik load balancer, asalkan
semuanya berbagi state di bawah ini. Halaman ini mencantumkan state apa saja yang disimpan di mana, apa yang
harus dibagikan, apa yang rusak jika tidak dibagikan, serta cara menjalankan tugas
terjadwal dan memercayai proxy di seluruh server.

Satu proses tidak memerlukan semua ini: store in-memory dan SQLite sudah
berfungsi di sana.

## Ringkasnya {#in-short}

Setiap proses yang melayani permintaan harus berbagi satu store aturan dan satu
store penghitung, dan driver CAPTCHA self-hosted memerlukan secret yang sama
di setiap proses. Jika tidak, setiap proses menghitung sendiri-sendiri, dan klien yang menyebar
permintaannya ke proses-proses itu bisa lolos di bawah batas. Jalankan pembersihan, ringkasan
peringatan, dan sinkronisasi edge dari satu tugas terjadwal, bukan di jalur
permintaan.

## State apa disimpan di mana {#what-state-lives-where}

| State                                                                                                                                                                                                                                                                        | Lokasi                                                                      | Dibagikan melalui                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Aturan (pemblokiran, izin, pemblokiran sementara dan percobaan eskalasinya)                                                                                                                                                                                                  | `RuleRepository`: `SqlRuleRepository`, tabel `shieldon_rules`               | basis data                                                                                       |
| Log                                                                                                                                                                                                                                                                          | `LogRepository`: `SqlLogRepository`, tabel `shieldon_logs`                  | basis data                                                                                       |
| Pengaturan runtime, urutan alur inspeksi, dan sakelar                                                                                                                                                                                                                        | `SettingsRepository`: `SqlSettingsRepository`, tabel `shieldon_settings`    | basis data; cache milik Anda sendiri atas pengaturan ini harus disegarkan saat `SettingsUpdated` |
| State sinkronisasi edge (eksekusi terakhir, entri yang disimpan)                                                                                                                                                                                                             | `EdgeStateRepository`: `SqlEdgeStateRepository`                             | basis data                                                                                       |
| Penghitung filter (frekuensi, cookie, referer, multi-sesi), probe yang dihitung sebelum pemblokiran, pool batas sesi, token CAPTCHA yang sudah dipakai, batas kegagalan teka-teki geser, batas formulir tantangan, anggaran pencarian crawler tepercaya, throttle peringatan | `CounterStore`: `SqlCounterStore`, atau `CacheCounterStore` di atas `Cache` | basis data, atau cache yang dapat dijangkau setiap proses                                        |
| Jawaban DNS untuk aturan crawler tepercaya dan rDNS                                                                                                                                                                                                                          | `Cache` milik `CachedResolver`                                              | tidak perlu: cache per proses hanya akan mencari ulang                                           |
| Token CAPTCHA                                                                                                                                                                                                                                                                | formulir pengunjung, ditandatangani dengan secret milik driver              | secret yang sama di setiap proses                                                                |
| Salinan latar belakang teka-teki geser yang sudah diskalakan                                                                                                                                                                                                                 | proses, dan `cacheDirectory` di disk masing-masing server                   | tidak perlu: setiap proses mendekode gambar sekali                                               |
| Berkas perangkap honeypot                                                                                                                                                                                                                                                    | jalur milik `TrapFile`                                                      | proses deploy: setiap server mendapatkan berkas yang sama                                        |

CAPTCHA gambar, proof of work, dan teka-teki geser tidak menyimpan apa pun di sesi:
tokennya ditandatangani untuk IP pengunjung dan ditandai sebagai sudah dipakai di
store penghitung, sehingga token yang diterbitkan oleh satu proses diterima oleh proses lain
hanya jika keduanya memiliki secret yang sama dan store penghitung yang sama. Batas
kegagalan teka-teki geser juga disimpan di store penghitung. reCAPTCHA dan
Turnstile diverifikasi oleh penyedianya.

## Apa yang harus dibagikan {#what-must-be-shared}

- **Satu store aturan** untuk setiap proses: store SQL di satu basis data.
  Buat tabel sekali per deploy (`SqlSchema.create()` bersifat idempoten).
- **Satu store penghitung** untuk setiap proses: `SqlCounterStore` di basis data
  yang sama (atomik), atau `CacheCounterStore` di atas cache yang dapat dijangkau
  setiap proses: `FileCache` di direktori yang dibagikan oleh proses-proses dalam satu
  host, atau adaptor buatan Anda di atas Redis atau Memcached antar-host.
- **`counters` milik middleware.** Batas laju formulir tantangan
  dihitung di store milik middleware sendiri, yang berada di dalam proses kecuali Anda
  memberikan store bersama sebagai `counters`.
- **Secret CAPTCHA yang sama** di setiap proses (dan store penghitung
  yang sama, seperti di atas).
- **ID sesi.** Filter sesi (`MultiSessionFilter`,
  `SessionLimitFilter`) menghitung berdasarkan ID sesi yang diberikan `sessionId`
  milik middleware, tidak pernah berdasarkan isi sesi. Setiap proses harus
  membaca ID yang sama dari cookie pengunjung; yang diperlukan adalah store penghitung
  bersama, bukan store sesi bersama atau sticky session.

## Apa yang rusak jika tidak dibagikan {#what-breaks-when-it-is-not}

- **Penghitung di memori masing-masing proses** (`InMemoryCounterStore`,
  `MapCache`). Setiap proses menghitung sendiri-sendiri. Penyerang yang menyebar
  permintaan ke N proses dapat mengirim N kali batas sebelum filter
  terpicu; token CAPTCHA yang sudah dipakai di satu proses diterima lagi
  di proses lain, dan setiap proses menghabiskan anggaran pencarian crawler tepercayanya
  sendiri.
- **Aturan di memori masing-masing proses** (`InMemoryRuleRepository`). Pemblokiran
  yang dibuat di satu proses tidak diketahui oleh proses lain.
- **`node:sqlite` yang dipakai bersama oleh beberapa proses.** Pemanggilannya
  sinkron, sehingga selama sebuah statement menunggu lock milik proses lain,
  seluruh event loop ikut menunggu; lihat [Penyimpanan](storage.md). Gunakan
  `timeout` yang pendek dan WAL, atau MySQL atau PostgreSQL.
- **Secret CAPTCHA yang berbeda di setiap proses.** Token yang ditandatangani di satu
  proses ditolak di proses lain.

## Penjadwalan {#scheduling}

Jalankan tugas yang bekerja pada store bersama atau pada penyedia sekali per
cluster: dari cron di satu server, atau di bawah lock buatan Anda sendiri.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- Sinkronisasi edge (`EdgeSync.run()`, [Firewall edge](edge-firewalls.md))
  setiap lima menit, satu eksekusi pada satu waktu per daftar.
- Rentang edge yang disegarkan (`EdgeRanges.write()`) adalah berkas di disk
  lokal: segarkan di setiap server, atau simpan direktorinya di penyimpanan
  yang dibagikan oleh server-server tersebut.

## Proxy tepercaya di balik load balancer dan edge {#trusted-proxies-behind-a-load-balancer-and-an-edge}

Alamat klien harus bertahan melewati setiap hop:

- **Hanya load balancer.** Cantumkan alamat atau subnet-nya:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Edge (Cloudflare, CloudFront, Google, Azure Front Door) di depan
  load balancer.** Buat visitor untuk edge tersebut dan cantumkan subnet load
  balancer sebagai `proxies`:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Shieldon kemudian memercayai rentang alamat edge dan load balancer Anda, lalu
  menelusuri `X-Forwarded-For` dari kanan melewati keduanya. Lihat
  [Firewall edge](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Pastikan server hanya dapat dijangkau melalui load balancer, atau klien
  dapat terhubung langsung dan mencantumkan alamat apa pun yang diinginkannya di header.
- Cantumkan alamat server, load balancer, dan NAT gateway
  di `neverBlock` milik sinkronisasi edge serta di daftar izin IP, agar alamat-alamat tersebut
  tidak pernah didorong ke edge atau diblokir.

## Lihat juga {#see-also}

- [Penyimpanan](storage.md).
- [Instalasi](installation.md).
