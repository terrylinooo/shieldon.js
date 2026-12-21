# Memperluas Shieldon

[Semua dokumentasi](README.md)

Bagian-bagian Shieldon berada di balik kontrak-kontrak kecil, sehingga Anda dapat menambahkan milik Anda sendiri:
tahap, driver CAPTCHA, pengaturan, store, saluran peringatan, dan resolver.
Halaman ini membahas masing-masing, beserta apa yang diharapkan firewall darinya.

## Tahap Anda sendiri {#your-own-stage}

Implementasikan `Stage`: `inspect(visitor)` mengembalikan `Verdict` untuk memutuskan, atau
`null` agar tahap berikutnya yang memutuskan, secara sinkron atau sebagai Promise. Berikan
`Reason.CustomRule` pada putusannya dan sebutkan aturan mana yang cocok di
detail. Tambahkan metode `reset(visitor)` jika tahap tersebut menghitung per pengunjung
(`Resettable`), agar CAPTCHA yang berhasil diselesaikan memulai hitungannya dari awal.

```ts
import { Reason, Verdict, type Stage, type Visitor } from 'shieldon';

export class BlockWpLoginProbes implements Stage {
  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/wp-login.php')
      ? Verdict.deny(Reason.CustomRule, { detail: 'probe for WordPress' })
      : null;
  }
}
```

Jika tidak ada tahap yang memutuskan, putusan alur inspeksi adalah `Verdict.undecided()`,
yang aksinya adalah `Action.Allow`: uji sebuah putusan dengan `isAllowed()` atau
`action`-nya, jangan pernah dengan membandingkannya dengan `Verdict.allow()`.

### Mendeskripsikan tahap Anda {#describing-your-stage}

Metode statis `describe()` yang mengembalikan `StageDescription` memberi tahap sebuah
id, nama, apa yang diputuskannya, dan berapa biayanya, yang dapat dibaca tanpa membangun
tahapnya; `OrderJudge` menilai sebuah urutan berdasarkan deskripsi ini:

```ts
import { Action, StageCost, StageDescription, StageKind } from 'shieldon';

export class BlockCountries {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'app.countries',
      name: 'Countries',
      description: 'Denies requests from the blocked countries. One GeoIP lookup in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  // inspect(visitor) { ... }
}
```

### Meminta pemblokiran {#asking-for-a-ban}

Sebuah tahap dapat meminta firewall untuk memblokir pengunjung, seperti yang dilakukan honeypot dan
probe pemindai: kembalikan `Verdict.deny(reason, { ban: BanRequest.for(3600) })`
(atau `BanRequest.forGood()`), dan deskripsikan dengan `bans: true`. Berikan
`RequestedBans` kepada `Firewall` untuk menyimpannya; alamat internal tidak pernah
diblokir. `BanRequest.for(3600).waitingFor(3, 600)` menunggu permintaan ketiga
semacam itu dari alamat yang sama dalam 600 detik; `RequestedBans` menghitungnya
di store penghitung yang Anda berikan (`{ counters }`), dan memblokir pada
permintaan pertama jika tidak ada store tersebut. Pemblokiran ini memicu [peringatan](alerts.md) sebagai `stage_ban`.

## CAPTCHA Anda sendiri {#your-own-captcha}

Implementasikan `CaptchaInterface`; lihat [Driver CAPTCHA](captcha.md#your-own-driver).

## Pengaturan Anda sendiri {#your-own-settings}

Tambahkan pengaturan milik Anda sendiri ke skema, agar `UpdateSettings` memeriksa dan
menyimpannya seperti pengaturan Shieldon dan `Settings.resolve()` memberinya tipe:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Sebuah pengaturan memiliki tipe (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) dan dapat memiliki
rentang (`min`, `max`), `pattern` yang harus dicocoki setiap string, atau daftar
`choices` yang diizinkan. Berikan skema yang sama kepada `UpdateSettings` dan
`Settings.resolve()`; lihat
[Konfigurasi](configuration.md#run-time-settings).

## Store Anda sendiri {#your-own-stores}

Implementasikan kontraknya (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): setiap metode yang melakukan I/O mengembalikan
Promise. Pengujian kontrak di bawah `test/contracts/` menunjukkan apa yang harus
dilakukan masing-masing.

- `Cache` di atas Redis atau Memcached memberi `CacheCounterStore` dan
  `CachedResolver` sebuah store yang dibagikan oleh setiap proses; lihat
  [Berjalan di beberapa server](several-servers.md).
- `AlertSender` adalah saluran peringatan buatan Anda sendiri; lihat
  [Peringatan](alerts.md#other-channels).
- `EdgeBlocklist` adalah firewall edge buatan Anda sendiri: berikan kepada
  `EdgeSync` berdasarkan nama, di samping yang bawaan.
- `AppRoutes` memberi tahu probe pemindai jalur mana saja yang dilayani router Anda;
  lihat [Probe pemindai](scanner-probes.md#a-route-of-your-app-always-wins).

## Lihat juga {#see-also}

- [Cara kerja](how-it-works.md): alur inspeksi tempat tahap Anda bergabung.
- [Komponen aturan](rule-components.md): pengecekan urutan yang menggunakan deskripsi
  tahap Anda, dan tahap yang dibuat dari data.
