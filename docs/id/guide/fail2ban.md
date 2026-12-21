# Pemblokiran dengan fail2ban

[Semua dokumentasi](README.md)

Shieldon tidak mengubah firewall milik server sendiri (iptables, nftables).
Halaman ini menunjukkan cara agar satu server yang diakses langsung oleh
pengunjung tetap dapat menjatuhkan alamat yang diblokir sebelum mencapai Node.js:
sebuah listener milik Anda menulis setiap pemblokiran permanen ke sebuah log, dan
[fail2ban](https://github.com/fail2ban/fail2ban) membacanya.

## Kapan menggunakannya {#when-to-use-it}

Mengubah firewall server memerlukan akses root, yang tidak boleh dimiliki Node.js,
dan di balik CDN, load balancer, atau reverse proxy, server hanya melihat
alamat proxy tersebut, sehingga pemblokiran di sana akan memblokir proxy, dan
bersamanya seluruh pengunjung. Di balik edge, gunakan
[Firewall edge](edge-firewalls.md) sebagai gantinya.

fail2ban berjalan sebagai root secara terpisah dan membaca sebuah log. Tulis
satu baris per pemblokiran permanen ke log tersendiri. Pemblokiran sementara
sengaja tidak disertakan: menyelesaikan CAPTCHA akan mengangkatnya, hal yang
tidak akan pernah bisa dilakukan jika koneksi sudah dijatuhkan.

## Menulis pemblokiran ke log {#write-the-bans-to-a-log}

Dengarkan event pemblokiran pada `EventDispatcher` yang Anda berikan kepada `Firewall`
dan aksi-aksinya:

```ts
import { appendFile } from 'node:fs/promises';
import { BanEscalated, DesiredBlocklist, EventDispatcher, IpBanned, listen } from 'shieldon';

const LOG = '/var/log/myapp/fail2ban.log';

// "[2026-12-12 08:30:00] Shieldon ban 203.0.113.7", in UTC.
const logBan = async (ip: string): Promise<void> => {
  const time = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await appendFile(LOG, `[${time}] Shieldon ban ${ip}\n`);
};

const events = new EventDispatcher([
  listen(IpBanned, async (event) => {
    if (DesiredBlocklist.pushes(event.rule)) {
      await logBan(event.rule.ip);
    }
  }),
  listen(BanEscalated, async (event) => {
    await logBan(event.visitor.ip);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
```

`DesiredBlocklist.pushes()` adalah pengujian yang sama yang dipakai
[sinkronisasi edge](edge-firewalls.md#what-is-pushed): pengujian ini meloloskan pemblokiran manual
dan pemblokiran yang diminta sebuah tahap tanpa masa kedaluwarsa, serta mengecualikan pemblokiran
sementara dan pemblokiran tahap yang kedaluwarsa dengan sendirinya, seperti pemblokiran sehari dari
[honeypot](honeypot.md) dan [probe pemindai](scanner-probes.md).
Jika tidak, pemblokiran tersebut akan bertahan selama `bantime` fail2ban (seminggu di bawah)
alih-alih sehari. Pemblokiran hasil eskalasi datang sebagai `BanEscalated`. Berikan `events`
yang sama kepada `BanIp`, agar pemblokiran manual juga ikut ditulis.

## Mengonfigurasi fail2ban {#configure-fail2ban}

Di server, `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

dan `/etc/fail2ban/jail.d/shieldon.local`:

```ini
[shieldon]
enabled     = true
filter      = shieldon
logpath     = /var/log/myapp/fail2ban.log
backend     = auto
logtimezone = UTC
maxretry    = 1
bantime     = 1w
port        = http,https
banaction   = nftables-multiport
ignoreip    = 127.0.0.1/8 ::1
```

- fail2ban memotong waktu yang ditemukannya dengan `datepattern` dari baris
  sebelum mencoba `failregex`, sehingga regex dimulai setelahnya.
- `logtimezone = UTC` mencocokkan waktu yang ditulis listener
  (`toISOString()` menggunakan UTC).
- `backend = auto` membaca berkasnya; pada distribusi yang bawaannya
  `systemd`, tanpa opsi ini jail tidak akan pernah melihat log.
- `maxretry = 1`: satu baris adalah satu pemblokiran. `bantime` adalah milik fail2ban sendiri:
  masa kedaluwarsa yang diatur di Shieldon tidak diteruskan, dan mengangkat pemblokiran di Shieldon
  tidak mengangkatnya di fail2ban. Angkat juga di sana:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Masukkan alamat Anda sendiri dan alamat sistem pemantauan Anda ke `ignoreip`.
- Periksa filter dengan
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` dan penyiapannya
  dengan `sudo fail2ban-client --test`.
- Rotasi log dengan logrotate seperti log lainnya; fail2ban akan mengikuti berkasnya.

## Lihat juga {#see-also}

- [Firewall edge](edge-firewalls.md): pemblokiran yang sama didorong ke CDN atau
  WAF cloud.
- [Event](how-it-works.md#events): event yang dikirimkan Shieldon.
