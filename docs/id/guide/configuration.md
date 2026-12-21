# Konfigurasi

[Semua dokumentasi](README.md)

Shieldon tidak memiliki berkas konfigurasi: Anda membangun setiap tahap, store, dan aksi beserta opsinya di dalam kode, sekali saja saat aplikasi dimulai. Halaman ini mencantumkan opsi setiap tahap, menjelaskan pengaturan mana yang dapat diubah saat runtime dan cara menumpuknya di atas konfigurasi statis Anda, menguraikan aksi untuk memblokir, mengizinkan, dan mengatur ulang, serta membahas halaman yang dilihat pengunjung beserta terjemahannya. Opsi middleware itu sendiri ada di [Middleware](middleware.md#options).

## Tahap-tahap {#the-stages}

Setiap tahap menerima opsinya sebagai sebuah objek. Setiap opsi memiliki nilai bawaan, sehingga `{}` (atau tanpa argumen sama sekali) sudah berfungsi, kecuali untuk store dan resolver yang dibutuhkan suatu tahap.

| Tahap                | Dibangun dengan                                          | Opsi (nilai bawaan)                                                                                                                                                                                            |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: alamat dan rentang CIDR (tidak ada); `denyAll`: menolak semua yang tidak diizinkan (`false`).                                                                                                 |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Sebuah `Escalation` untuk mengaktifkan eskalasi (tidak ada): `attempts` (10), `within` (5), `resetAfter` (1.800).                                                                                              |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` untuk tanpa batas), `rememberVerified` (3.600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86.400; `null` untuk selamanya), `crawlers` (tidak ada), `banCrossSite` (`false`). Lihat [Honeypot](honeypot.md).                                                                                |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86.400; `null` untuk selamanya), `banAfter` (3), `banWindow` (600), `crawlers` (tidak ada), `banCrossSite` (`false`), `routes` (tidak ada). Lihat [Probe pemindai](scanner-probes.md).           |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: potongan user agent (tidak ada); `denyEmpty` (`false`).                                                                                                                                                |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: nama header yang dipetakan ke satu atau beberapa potongan nilai (tidak ada); `require`: header yang wajib dikirim setiap permintaan (tidak ada).                                                       |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: domain (tidak ada); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                      |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (masing-masing nonaktif jika tidak disertakan atau `null`); `ipv6Prefix` (64).                                                                                   |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3.600), `ipv6Prefix` (64). Lihat [Cookie JavaScript](javascript-cookie.md).                                                                             |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                             |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                              |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1.000), `period` (300 detik dianggap online setelah permintaan terakhir), `ipv6Prefix` (64).                                                                                                          |

Resolver untuk `TrustedBotRule` dan `RdnsRule` adalah sebuah `HostnameResolver`: `new CachedResolver(new SystemResolver(), cache)` melakukan lookup DNS melalui `node:dns` dengan batas waktu dan menyimpan jawabannya di `Cache` apa pun. `Firewall` menerima `temporaryBans` (`new TemporaryBans(rules, clock, 3600)`), `requestedBans` (`new RequestedBans(rules, clock, { counters })`), `events`, dan `clock`. Opsi yang berada di luar rentang akan melempar `InvalidArgumentError` saat tahap dibangun, sehingga salah ketik langsung gagal saat aplikasi dimulai, bukan pada saat menangani permintaan.

## Pengaturan runtime {#run-time-settings}

Panel admin pada paket PHP dapat mengubah beberapa opsi tanpa deploy. Panel tersebut merupakan bagian dari integrasi Laravel dan tidak di-porting, tetapi apa yang dipanggilnya sudah di-porting: pengaturan, skemanya, dan aksi-aksinya. Bangun layar admin, CLI, atau API Anda sendiri di atasnya.

`Settings.resolve(staticConfig, stored, schema)` menumpuk pengaturan tersimpan (sebuah `SettingsRepository`) di atas konfigurasi statis Anda, bersarang per segmen kunci, dan memberi tipe pada setiap kunci yang dikenal skema: string dari environment seperti `"60"` menjadi `60`, `"false"` menjadi `false`. Nilai yang tidak sesuai dengan pengaturannya akan ditolak dengan `InvalidSettingError` yang menyebutkan nama pengaturan tersebut (`error.key`), alih-alih dilewati, sehingga store yang diedit secara manual tidak pernah diam-diam melemahkan firewall.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` mencantumkan kunci yang boleh diubah oleh administrator (daftar IP, batas filter, pemblokiran, pemblokiran dari honeypot dan probe, nama driver CAPTCHA, halaman, masa simpan log, jenis peringatan, pengaturan edge, dan urutan alur inspeksi). Apa pun yang menyebut nama kelas, koneksi, atau berkas sengaja dibiarkan statis. Tambahkan kunci Anda sendiri; lihat [Memperluas Shieldon](extending.md#your-own-settings).
- `UpdateSettings` memeriksa seluruh hasilnya sebelum ada yang ditulis (rentang yang tipenya salah, jendela eskalasi yang terbalik), lalu meneruskannya ke callback `check` Anda untuk hal-hal yang hanya bisa dinilai oleh aplikasi Anda. Tidak ada yang ditulis atau diumumkan jika sebuah nilai ditolak.
- Pengaturan tersebut menjadi masukan bagi tahap-tahap Anda: bacalah saat Anda membangun tahap (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`), dan bangun ulang alur inspeksi ketika `SettingsUpdated` memberi tahu bahwa pengaturannya berubah.
- **Kredensial.** Rahasia penyedia edge (`edge.providers.cloudflare.api_token`, ...) boleh disimpan, disegel oleh `SecretBox` yang Anda berikan ke `UpdateSettings` sebagai `secrets`; tanpanya, rahasia tersebut ditolak. `await settings.secret(key, box)` membuka satu rahasia menjadi sebuah `Secret`. `SecretBox` hanya terdiri dari dua metode, `seal()` dan `open()`, misalnya AES-256-GCM dengan `node:crypto` dan kunci dari secret manager Anda; `open()` yang tidak dapat mengautentikasi sebuah nilai akan melempar `UnreadableSecretError.sealedElsewhere()`, yang pesannya menyebutkan nama pengaturan, tidak pernah nilainya.

## Aksi {#actions}

Setiap aksi adalah sebuah kelas dengan satu metode `run()`, yang diberi store dan, secara opsional, sebuah `EventDispatcher` yang mendengar apa yang dilakukannya:

| Aksi               | Fungsinya                                                                                                            | Event             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Memblokir sebuah alamat, selama `seconds` atau selamanya. CAPTCHA tidak dapat mengangkatnya. Menggantikan izin.      | `IpBanned`        |
| `UnbanIp`          | Mengangkat pemblokiran sebuah alamat, sementara maupun permanen; tidak menyentuh izin.                               | `IpUnbanned`      |
| `AllowIp`          | Mengizinkan sebuah alamat, selama `seconds` atau selamanya: alamat itu melewati setiap tahap setelah `RuleListRule`. | `IpAllowed`       |
| `RevokeAllow`      | Mencabut izin sebuah alamat; tidak menyentuh pemblokiran.                                                            | `AllowRevoked`    |
| `ResetCounters`    | Mengulang hitungan filter sebuah alamat dari awal, seperti yang terjadi setelah CAPTCHA diselesaikan.                | `CountersReset`   |
| `PruneExpired`     | Menghapus aturan yang kedaluwarsa dan log yang lebih lama dari masa simpan. Sebuah tugas terjadwal.                  | `ExpiredPruned`   |
| `ResolveChallenge` | Memeriksa jawaban pengunjung yang diberi tantangan (dipanggil oleh middleware).                                      | `CaptchaPassed`   |
| `UpdateSettings`   | Menyimpan pengaturan runtime, diperiksa terhadap skema.                                                              | `SettingsUpdated` |
| `ArrangePipeline`  | Menyimpan urutan tahap yang baru, ditolak jika `OrderJudge` menemukan kesalahan.                                     | `SettingsUpdated` |
| `KeepOffEdge`      | Menambahkan alamat ke pengaturan `edge.never_block`, sehingga sinkronisasi edge berikutnya menghapusnya.             | `SettingsUpdated` |
| `SyncEdge`         | Mendorong pemblokiran permanen ke firewall edge dan mencatat jalannya proses tersebut.                               | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Sebuah alamat diterima dalam penulisan apa pun dan disimpan dalam bentuk kanonis (`2001:DB8::1` menjadi `2001:db8::1`); alamat yang tidak valid, atau durasi di luar rentang satu detik hingga seratus tahun, akan ditolak dengan `InvalidArgumentError`.

## Halaman dan terjemahan {#pages-and-translations}

Halaman tantangan, penolakan, dan antrean adalah HTML biasa yang dibangun oleh middleware, secara bawaan dalam bahasa Inggris. Terjemahkan dengan opsi-opsi middleware:

- `locale`: bahasa halaman dan CAPTCHA (sebuah nilai, atau `(req, res) => value` per permintaan), yang dimasukkan ke `<html lang>`. Bahasa yang ditulis dari kanan ke kiri (Arab, Ibrani, Persia, ...) juga mengatur `dir="rtl"`.
- `texts`: teks halaman, dengan kunci sesuai `PAGE_TEXTS` (`challenge.heading`, `rejection.message`, `queue.position`, ...); kunci yang tidak Anda sertakan tetap memakai teks bahasa Inggrisnya.
- `captchaTexts`: teks driver CAPTCHA (`image.label`, `pow.working`, `slider.hint`, ...; lihat `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` menambahkan tautan bagi orang yang terblokir karena kekeliruan: URL `http(s)` atau `mailto`, atau sebuah jalur. `showReason: true` menambahkan kode alasan, seperti `minutely_limit`, ke halaman dan JSON; lihat [Putusan](how-it-works.md#verdicts). Untuk halaman buatan Anda sendiri, panggil `Firewall` secara langsung dan tanggapi putusannya; lihat [Middleware](middleware.md#answering-the-verdict-yourself).

## Lihat juga {#see-also}

- [Instalasi](installation.md).
- [Middleware](middleware.md): opsi-opsi middleware.
- [Memperluas Shieldon](extending.md#your-own-settings): pengaturan buatan Anda sendiri.
