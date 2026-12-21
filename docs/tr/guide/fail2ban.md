# fail2ban ile sunucuda engelleme

[Tüm dokümantasyon](README.md)

Shieldon sunucunun kendi güvenlik duvarını (iptables, nftables)
değiştirmez. Bu sayfa, ziyaretçilerin doğrudan ulaştığı tek bir
sunucunun yasaklı adresleri daha Node.js'e ulaşmadan nasıl
düşürebileceğini gösterir: sizin yazdığınız bir dinleyici her kalıcı
yasaklamayı bir günlüğe yazar ve
[fail2ban](https://github.com/fail2ban/fail2ban) bu günlüğü okur.

## Ne zaman kullanılır? {#when-to-use-it}

Sunucunun güvenlik duvarını değiştirmek root yetkisi gerektirir ve
Node.js'in bu yetkiye asla sahip olmaması gerekir; ayrıca bir CDN, yük
dengeleyici veya ters proxy arkasında sunucu yalnızca proxy'nin adresini
görür, dolayısıyla orada yapılacak bir yasaklama proxy'yi ve onunla
birlikte tüm ziyaretçileri engeller. Bir uç katmanın arkasında bunun
yerine [Uç güvenlik duvarları](edge-firewalls.md) kullanın.

fail2ban kendi başına root olarak çalışır ve bir günlüğü okur. Her
kalıcı yasaklama için kendine ait bir günlük dosyasına bir satır yazın.
Geçici yasaklamalar bilerek dışarıda bırakılır: CAPTCHA'yı çözmek onları
kaldırır, ancak düşürülen bir bağlantı bunu hiçbir zaman yapamaz.

## Yasaklamaları bir günlüğe yazma {#write-the-bans-to-a-log}

`Firewall`'a ve eylemlere verdiğiniz `EventDispatcher` üzerinde
yasaklama olaylarını dinleyin:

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

`DesiredBlocklist.pushes()`, [uç senkronizasyonunun](edge-firewalls.md#what-is-pushed)
kullandığı testin aynısıdır: manuel yasaklamaları ve bir aşamanın süre
sınırı olmadan istediği yasaklamaları geçirir; geçici yasaklamaları ve
bir aşamanın kendiliğinden sona eren yasaklamalarını, örneğin
[honeypot'un](honeypot.md) ve [tarayıcı yoklamalarının](scanner-probes.md)
bir günlük yasaklamalarını dışarıda bırakır. Aksi halde bunlar bir gün
yerine fail2ban'ın `bantime` süresi kadar (aşağıda bir hafta) sürerdi.
Yükseltilmiş bir yasaklama `BanEscalated` olarak gelir. Aynı `events`'i
`BanIp`'ye de verin, böylece manuel yasaklamalar da yazılır.

## fail2ban'ı yapılandırma {#configure-fail2ban}

Sunucuda, `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

ve `/etc/fail2ban/jail.d/shieldon.local`:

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

- fail2ban, `failregex`'i denemeden önce `datepattern` ile bulduğu
  zamanı satırdan keser, bu yüzden düzenli ifade bu zamandan sonra
  başlar.
- `logtimezone = UTC`, dinleyicinin yazdığı zamanlarla eşleşir
  (`toISOString()` UTC'dir).
- `backend = auto` dosyayı okur; varsayılanın `systemd` olduğu
  dağıtımlarda bu ayar olmadan jail günlüğü hiç görmez.
- `maxretry = 1`: bir satır bir yasaklamadır. `bantime` fail2ban'ın
  kendi ayarıdır: Shieldon'da belirlenen bir süre sonu aktarılmaz ve
  Shieldon'da bir yasaklamayı kaldırmak onu fail2ban'da kaldırmaz.
  Orada da kaldırın:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Kendi adreslerinizi ve izleme sisteminizin adreslerini `ignoreip`
  içine ekleyin.
- Filtreyi
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` ile, kurulumu
  ise `sudo fail2ban-client --test` ile denetleyin.
- Günlüğü diğerleri gibi logrotate ile döndürün; fail2ban dosyayı
  izlemeye devam eder.

## Ayrıca bkz. {#see-also}

- [Uç güvenlik duvarları](edge-firewalls.md): aynı yasaklamaların bir
  CDN'e veya bir bulut WAF'ına gönderilmesi.
- [Olaylar](how-it-works.md#events): Shieldon'un yaydığı olaylar.
