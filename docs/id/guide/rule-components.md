# Komponen aturan

[Semua dokumentasi](README.md)

Pada paket PHP, halaman Komponen aturan di panel admin mengurutkan tahap
inspeksi, menyalakan dan mematikannya, menilai setiap urutan sebelum disimpan,
membangun komponen baru tanpa kode, dan menguji sebuah permintaan terhadap
alur inspeksi. Panelnya tidak di-port, tetapi setiap bagian di baliknya
di-port. Halaman ini membahas id tahap, pengecekan urutan, komponen yang
dibangun dari data, menguji permintaan, dan menyimpan urutan sebagai pengaturan
runtime. Untuk tahap-tahapnya sendiri, lihat [Cara kerja](how-it-works.md).

## Id tahap {#stage-ids}

Setiap tahap yang mendeskripsikan dirinya sendiri (`static describe()`, lihat
[Memperluas Shieldon](extending.md#describing-your-stage)) memiliki id, jenis
(aturan, filter, atau kustom), putusan yang dapat diberikannya, dan biayanya
pada sebuah permintaan (diperiksa di memori, satu kali pencarian di
store, penulisan penghitung, atau pencarian DNS). Id bawaannya adalah
`ip`, `rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`,
`header`, `rdns`, `frequency`, `cookie`, `referer`, `multi_session`, dan
`session_limit`; id sebuah komponen adalah `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## Pengecekan urutan {#the-order-check}

`OrderJudge` menilai sebuah urutan dan mendaftar temuannya, masing-masing
berupa `OrderFinding` dengan `problem`, `stage` yang bermasalah, dan tahap
`other` yang terlibat; `isError()` menyatakan apakah temuan itu error atau
peringatan. Nilai urutan alur inspeksi Anda di dalam pengujian atau saat
aplikasi dimulai. Sebuah `PipelineLayout` menyimpan tahap-tahap secara
berurutan, masing-masing dalam keadaan nyala atau mati:

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

Sebagian aturan berlaku untuk tahap apa pun, berdasarkan apa yang
dinyatakan tahap tersebut tentang dirinya:

| Temuan                                                                                                        | Jenis                                                                                   | Alasan                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tahap yang dapat mengizinkan berjalan di bawah sebuah filter                                                  | error untuk tahap milik Shieldon sendiri, peringatan untuk komponen atau tahap aplikasi | Pengunjung yang diloloskannya sudah dihitung, dan mungkin ditantang, lebih dulu. Sebuah komponen mungkin memang sengaja begitu (hitung semua orang, lalu loloskan API melewati pengecekan cookie). |
| Tahap yang menolak atau menantang (bukan filter, dan tidak dapat mengizinkan) berjalan di bawah sebuah filter | peringatan                                                                              | Permintaan dihitung lebih dulu, dan filter mungkin malah menantang atau memblokirnya.                                                                                                              |
| Pencarian DNS yang tidak dapat mengizinkan berjalan sebelum tahap lebih murah yang menolak                    | peringatan                                                                              | Permintaan yang seharusnya ditolak oleh tahap murah itu memakan satu pencarian.                                                                                                                    |
| Semua tahap mati                                                                                              | peringatan                                                                              | Setiap permintaan diloloskan.                                                                                                                                                                      |

Aturan lainnya menjaga apa yang diharapkan administrator dari tahap milik
Shieldon sendiri, berdasarkan id-nya:

| Temuan                                                                                                                                                                      | Jenis                                                                        | Alasan                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Aturan tersimpan (`rule_list`) berjalan di bawah tahap yang memblokir (bukan filter), selain aturan IP dan tahap yang dapat mengizinkan (baris berikutnya)                  | error                                                                        | Alamat yang diizinkan dengan `AllowIp` masih bisa diblokir.                                 |
| Tahap yang dapat mengizinkan, selain aturan IP, berjalan di atas aturan tersimpan                                                                                           | error untuk crawler tepercaya, peringatan untuk komponen atau tahap aplikasi | Siapa pun yang diloloskannya melewati pemblokiran manual dan pemblokiran sementara.         |
| Aturan IP (`ip`) berjalan di bawah tahap yang memblokir, selain aturan tersimpan                                                                                            | error                                                                        | Daftar izinnya tidak lagi menang.                                                           |
| Aturan tersimpan berjalan di atas aturan IP                                                                                                                                 | peringatan                                                                   | Pemblokiran menang atas daftar izin IP.                                                     |
| Komponen atau tahap aplikasi yang dapat mengizinkan berjalan di atas aturan IP                                                                                              | peringatan                                                                   | Siapa pun yang diloloskannya melewati daftar tolak IP.                                      |
| Tahap yang memblokir (bukan filter) dan tidak dapat mengizinkan, selain aturan IP, aturan tersimpan, dan tahap yang meminta pemblokiran, berjalan di atas crawler tepercaya | peringatan                                                                   | Mesin pencari asli yang cocok dengannya terblokir sebelum diverifikasi.                     |
| Tahap yang meminta pemblokiran (honeypot, probe pemindai) berjalan di atas tahap yang dapat mengizinkan, selain aturan IP dan aturan tersimpan                              | peringatan                                                                   | Siapa pun yang seharusnya diloloskan tahap itu, misalnya crawler tepercaya, malah diblokir. |
| Batas pengguna online berjalan tanpa filter frekuensi di atasnya                                                                                                            | peringatan                                                                   | Bot yang membuang cookie-nya menempati satu slot pada setiap permintaan.                    |
| Aturan tersimpan mati sementara pemblokiran sementara aktif                                                                                                                 | peringatan                                                                   | Pemblokiran disimpan tetapi tidak ada yang menindaklanjutinya.                              |

Jadi, letakkan [honeypot](honeypot.md#where-it-sits-in-the-order) dan
[probe pemindai](scanner-probes.md#hits-that-do-not-ban) di bawah aturan IP,
aturan tersimpan, dan crawler tepercaya, seperti urutan bawaan Shieldon.
`orderProblemNeedsConfirmation(problem)` menyebutkan temuan yang melonggarkan
firewall (semua tahap mati, aturan tersimpan mati sementara pemblokiran
sementara aktif, komponen atau tahap aplikasi yang dapat mengizinkan
diletakkan di atas aturan tersimpan atau aturan IP), agar layar admin buatan
Anda dapat meminta kata sandi sekali lagi sebelum menyimpan urutan semacam itu.

## Komponen yang dibangun dari data {#components-built-from-data}

Komponen adalah tahap yang dibangun dari data, bukan dari kode: sebuah nama,
tujuannya, satu hingga 20 kondisi, dan apakah permintaan harus memenuhi semua
atau salah satunya, lalu mengizinkan, menolak, atau menantangnya. Sebuah
kondisi membaca jalur, metode, header (dikirim, sama dengan, mengandung), user
agent (mengandung, sama dengan), atau alamat (dalam rentang IPv4 atau IPv6),
dan dapat dinegasikan. Simpan komponen di store milik Anda sendiri
(bentuknya sama dengan tabel `shieldon_components` pada paket PHP) dan
jalankan masing-masing sebagai `ComponentStage`:

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

`Component.fromArray()` melempar `InvalidComponentError` yang menyebutkan field
yang bermasalah (`conditions.2.value`) ketika datanya tidak sesuai, sehingga
baris yang disunting secara manual tidak pernah diam-diam menjadi aturan yang
lebih lemah. Permintaan yang diblokir sebuah komponen mendapat alasan
`custom_rule`, dengan nama komponen sebagai detailnya.

### Cara jalur dicocokkan {#how-a-path-is-matched}

- Jalur sebuah permintaan dibaca dengan dua cara, keduanya didekode satu kali:
  seperti yang dicocokkan router (`visitor.routerPath`: `/` di akhir dipangkas,
  sedangkan `//` di awal, `.`, `..`, dan `/` yang di-encode dipertahankan), dan
  dalam bentuk yang sudah di-resolve (`visitor.normalizedPath`, dengan semua itu
  diringkas). Jadi `/%61dmin` dan `/admin/` sama-sama menjadi `/admin`,
  sedangkan `/x/../admin`, `//admin`, dan `/admin%2F` adalah rute lain bagi
  router dan menjadi `/admin` setelah di-resolve. "Diawali dengan" tidak pernah
  menganggap segmen kosong berada di bawah jalur, sehingga `/webhooks//x` tidak
  berada di bawah `/webhooks`.
- Komponen yang menolak atau menantang cocok jika kondisinya terpenuhi pada
  salah satu cara baca, sehingga `/x/../admin` tetap diblokir oleh aturan tolak
  pada `/admin`; komponen yang mengizinkan hanya cocok jika kondisinya terpenuhi
  pada kedua cara baca, sehingga `/x/../webhooks` atau `/webhooks/../admin`
  tidak dapat meminjam izin yang ditulis untuk `/webhooks`. Kondisi jalur yang
  dinegasikan mengikuti aturan yang sama: aturan tolak pada "POST dan bukan
  `/api`" memblokir `POST /login/../api`.
- Jalur dalam sebuah kondisi ditulis dalam bentuk yang sudah di-resolve
  (`%`-escape, `//`, `.`, `..`, dan `/` di akhir ditolak).
- "Sama dengan" membandingkan seluruh jalur; "diawali dengan" berhenti di batas
  segmen, sehingga `/webhooks` cocok dengan `/webhooks` dan `/webhooks/github`
  tetapi tidak dengan `/webhooksevil`; `*` dalam pola mewakili rangkaian
  karakter apa pun, termasuk `/`.
- Metode `GET` juga cocok dengan `HEAD`.

Tidak ada ekspresi reguler, sehingga sebuah kondisi tidak dapat dibuat lambat;
sebuah pola berisi paling banyak 8 `*`. Komponen tidak dapat membaca query
string maupun body (sebuah `Visitor` tidak menyimpan keduanya). Untuk apa pun
yang tidak dapat dinyatakan dengan kondisi, tulis
[tahap milik Anda sendiri](extending.md#your-own-stage).

## Menguji permintaan {#try-a-request}

`PipelineTrial` menjalankan contoh permintaan melalui sebuah layout dan
menyatakan tahap mana yang akan memutuskannya serta alasannya. Hanya tahap yang
diperiksa di memori yang berjalan (aturan IP, user agent, dan header, komponen,
serta tahap aplikasi yang menyatakan demikian): aturan tersimpan, crawler
tepercaya, aturan reverse DNS, honeypot, probe, dan filter dilewati, sehingga
sebuah uji coba tidak menghitung, menyimpan, maupun mencari apa pun. Anda
memberinya fungsi yang membangun tahap dari sebuah entri:

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

`result.steps` mendaftar setiap tahap beserta hasilnya: `passed`, `decided`,
`skipped`, `off`, atau `not_reached`.

## Menyimpan urutan {#storing-an-order}

Agar administrator dapat mengubah urutan tanpa deploy, simpan urutan sebagai
pengaturan runtime di atas urutan yang Anda konfigurasi. `ArrangePipeline` menilai
urutan baru dan menolak urutan yang memiliki error (`PipelineRefusedError`,
beserta temuannya); jika tidak, ia hanya menyimpan apa yang berbeda dari
konfigurasi (`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`)
melalui `UpdateSettings`:

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

Di setiap server, bangun layout dengan pengaturan tersimpan sebagai argumen
keempat (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) dan bangun alur inspeksi dari
`layout.enabled()`, lalu ulangi setiap kali `SettingsUpdated` menyatakan
pengaturannya berubah. Tahap yang mati tidak pernah dibangun, sehingga
konstruktornya tidak memakan biaya apa pun.

## Lihat juga {#see-also}

- [Cara kerja](how-it-works.md): tahap-tahap dan putusannya.
- [Memperluas Shieldon](extending.md): tahap milik Anda sendiri, yang
  mendeskripsikan dirinya kepada pengecekan urutan.
- [Konfigurasi](configuration.md#run-time-settings): pengaturan tempat urutan
  disimpan.
