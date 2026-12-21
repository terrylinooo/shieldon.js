# Peringatan

[Semua dokumentasi](README.md)

Shieldon memberi tahu Anda ketika memblokir suatu alamat: melalui Slack,
Discord, atau Telegram, lewat `fetch` global, tanpa paket tambahan. Halaman ini
membahas cara menghubungkan saluran ke event firewall, mengujinya, memilih
jenis pemblokiran, perlindungan terhadap banjir pesan, mengirim peringatan
setelah respons, serta saluran lain.

## Menyiapkan saluran {#setting-up-the-channels}

Bangun saluran dari konfigurasi Anda, lalu berikan listener-nya kepada
`EventDispatcher` yang digunakan oleh `Firewall` dan aksi:

<!-- test/plain-node-alerts.test.ts runs this wiring. -->

```ts
import {
  AlertChannels,
  AlertComposer,
  AlertKind,
  AlertThrottle,
  BanIp,
  EventDispatcher,
  FetchWebhookPoster,
  SendBanAlerts,
  VisitorBlocked,
  listen,
} from 'shieldon';

// A short timeout: the request that caused the ban waits for the channels.
const poster = new FetchWebhookPoster({ timeout: 3000 });

// Only the channels you configured: an empty or missing setting leaves its
// channel out. A malformed one (a token with a typo) costs its own channel,
// reported, not the request. Telegram needs both its token and the chat id.
const channels = AlertChannels.fromSettings(poster, {
  slack_webhook_url: process.env['SHIELDON_SLACK_WEBHOOK_URL'] ?? null,
  discord_webhook_url: process.env['SHIELDON_DISCORD_WEBHOOK_URL'] ?? null,
  telegram_bot_token: process.env['SHIELDON_TELEGRAM_BOT_TOKEN'] ?? null,
  telegram_chat_id: process.env['SHIELDON_TELEGRAM_CHAT_ID'] ?? null,
});

const alerts = SendBanAlerts.throttled(
  channels,
  // One alert per kind every 10 minutes, then "N more bans during this period".
  new AlertThrottle(counters, clock, { window: 600 }),
  {
    writer: new AlertComposer({ site: 'example.com', timezone: 'Asia/Taipei' }),
    kinds: [AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan],
  },
);

// The alerts' listeners and your own, such as a log of blocked visitors.
const events = new EventDispatcher(alerts.listeners(), [
  listen(VisitorBlocked, (event) => {
    console.log(`Shieldon blocked ${event.visitor.ip}`);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
const ban = new BanIp(rules, clock, events); // manual bans alert too
```

- Simpan URL webhook dan token bot di konfigurasi Anda: semuanya adalah
  rahasia. Pengirim menyimpannya di dalam sebuah `Secret`, sehingga nilai
  tersebut tidak pernah muncul di apa pun yang dilempar atau dilaporkan oleh
  pengirim, di `console.log()` terhadapnya, maupun di `JSON.stringify()`, yang
  menolaknya.
- `AlertChannels.fromSettings()` mengabaikan saluran yang pengaturannya
  keliru formatnya dan melaporkannya (ke standard error, atau ke argumen
  ketiganya, sebuah callback `report`); saluran lain dan permintaan tetap
  berjalan. `AlertComposer`, `AlertThrottle`, dan `SendBanAlerts` melempar
  `InvalidAlertSettingError` untuk opsi yang keliru formatnya, dengan
  sengaja, agar salah ketik tidak pernah diganti diam-diam: berikan konstanta.

## Menguji saluran {#testing-the-channels}

Kirim pesan uji coba ke setiap saluran:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Hasilnya adalah kegagalan setiap saluran, atau `null` jika pesan berhasil
terkirim: apa jawaban layanan tersebut ("Telegram answered with HTTP 400:
Bad Request: chat not found") atau pengaturan mana yang formatnya keliru.

## Jenis {#kinds}

`kinds` mencantumkan jenis pemblokiran yang memicu pengiriman peringatan,
sebagai nilai `AlertKind`:

| Jenis           | Kapan                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Pemblokiran sementara berubah menjadi permanen ([eskalasi](how-it-works.md#bans)).                                            |
| `temporary_ban` | Pengunjung yang ditantang diblokir untuk sementara; sering terjadi pada situs yang ramai.                                     |
| `manual_ban`    | Administrator memblokir suatu alamat (`BanIp`).                                                                               |
| `honeypot_ban`  | Klien meminta [URL umpan](honeypot.md) lalu diblokir.                                                                         |
| `probe_ban`     | Klien terus memeriksa [jalur yang dicoba pemindai](scanner-probes.md) lalu diblokir; sering terjadi di situs publik mana pun. |
| `stage_ban`     | [Tahap milik Anda sendiri](extending.md#asking-for-a-ban) menolak pengunjung dan meminta pemblokiran.                         |

Nilai bawaannya hanya `ban_escalated`: pemblokiran permanen, seperti di
Shieldon 2.x.

## Cara peringatan dikirim {#how-alerts-are-sent}

- **Selama permintaan berlangsung, kecuali Anda menundanya.** Peringatan
  sebuah pemblokiran dikirim oleh listener, sementara permintaan yang memicu
  pemblokiran itu menunggu. Dengan throttle, satu pemblokiran mengirim paling
  banyak dua pesan per saluran (ringkasan dari jendela waktu sebelumnya, lalu
  peringatannya sendiri), sehingga permintaan tersebut menunggu paling lama
  sekitar 2 x jumlah saluran x batas waktu. Kirim peringatan setelah respons
  ([lihat di bawah](#sending-alerts-after-the-response)) agar pengunjung sama
  sekali tidak perlu menunggu.
- **Perlindungan terhadap banjir pesan.** Satu peringatan untuk setiap jenis
  per jendela waktu, secara bawaan 10 menit. Pemblokiran setelahnya dihitung,
  dan setelah jendela waktu berakhir, satu ringkasan menyebutkan jumlahnya
  ("example.com: 37 more temporary bans during this period"). Ringkasan
  dikirim bersama peringatan pertama pada jendela waktu berikutnya, dan
  dibuang jika tidak ada yang datang dalam `lookback` (enam jendela waktu,
  secara bawaan satu jam). Untuk tetap mengirimnya meski tidak ada
  pemblokiran berikutnya, panggil `alerts.flush()` dari tugas terjadwal
  setidaknya sekali per jendela waktu, yang dibangun sama seperti yang
  dibangun oleh permintaan (store, `window`, `scope`, dan `kinds` yang sama).
  Hitungannya disimpan di `CounterStore`, sehingga setiap proses yang
  berbagi store tersebut juga berbagi batasnya. Jendela waktu mengikuti jam
  (10:00, 10:10, ...), bukan pemblokiran pertama.
  `SendBanAlerts.unthrottled()` mengirim setiap peringatan.
- **Tidak ada yang dicoba ulang**, dan tidak ada yang dilempar ke dalam
  permintaan: saluran yang gagal dilaporkan dan saluran lain tetap berjalan.
- **Kata-kata.** Pesannya berupa teks biasa, dalam bahasa Inggris kecuali Anda
  memberikan `messages` milik Anda sendiri kepada `AlertComposer` (per kunci,
  lihat `AlertComposer.MESSAGES`; kunci yang tidak ada tetap berbahasa
  Inggris), dengan aturan `plural` untuk ringkasan. `timezone` adalah zona
  waktu yang digunakan untuk menuliskan waktu (secara bawaan UTC).

## Mengirim peringatan setelah respons {#sending-alerts-after-the-response}

Tahan event pemblokiran dengan `DeferredAlerts` dan kirim peringatannya
setelah respons terkirim:

```ts
import { DeferredAlerts } from 'shieldon';

const deferred = new DeferredAlerts(alerts);
const events = new EventDispatcher(deferred.listeners());

// In your listener, or in a middleware of your own:
res.on('finish', () => {
  void deferred.send();
});
```

## Telegram {#telegram}

Buat bot dengan @BotFather, tambahkan ke grup atau channel (atau mulai
obrolan dengannya), lalu gunakan id numerik obrolan tersebut (`-100...` untuk
grup dan channel) atau `@name` dari channel publik. `telegram_api_base`
mengarah ke server Bot API milik Anda sendiri. Telegram tidak dapat mencegah
pesan memicu notifikasi mention, sehingga `@username` di nama situs Anda akan
memberi notifikasi kepada anggota tersebut; Discord tidak me-mention siapa
pun.

## Saluran lain {#other-channels}

Sebuah `AlertSender` hanya memiliki satu metode, `send(alert)`, yang resolve
ketika peringatan berhasil terkirim dan reject ketika gagal. Berikan milik
Anda kepada `AlertChannels` berdasarkan nama, dengan atau tanpa saluran
bawaan:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Untuk keperluan lain, setiap pemblokiran memicu event yang dapat Anda
dengarkan; lihat [Event](how-it-works.md#events) dan contoh
[fail2ban](fail2ban.md).

## Lihat juga {#see-also}

- [Berjalan di beberapa server](several-servers.md): store penghitung yang
  dibagikan.
- [Konfigurasi](configuration.md#run-time-settings): jenis peringatan sebagai
  pengaturan runtime.
