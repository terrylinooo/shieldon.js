# Блокировка через fail2ban

[Вся документация](README.md)

Shieldon не изменяет собственный файрвол сервера (iptables, nftables).
На этой странице показано, как один сервер, к которому посетители
обращаются напрямую, всё же может отсекать заблокированные адреса ещё до
того, как они доберутся до Node.js: ваш слушатель событий записывает
каждую постоянную блокировку в журнал, а
[fail2ban](https://github.com/fail2ban/fail2ban) его читает.

## Когда это нужно {#when-to-use-it}

Для изменения файрвола сервера нужны права root, которых у Node.js не
должно быть никогда, а за CDN, балансировщиком нагрузки или обратным
прокси сервер видит только адрес прокси, так что блокировка на нём
заблокировала бы прокси, а вместе с ним и всех посетителей. Если перед
сервером стоит периферия, используйте вместо этого
[Периферийные файрволы](edge-firewalls.md).

fail2ban сам работает от root и читает журнал. Записывайте по одной строке
на каждую постоянную блокировку в отдельный журнал. Временные блокировки
намеренно не попадают туда: их снимает решение CAPTCHA, чего никогда не
смогло бы сделать отброшенное соединение.

## Запись блокировок в журнал {#write-the-bans-to-a-log}

Подпишитесь на события блокировки в `EventDispatcher`, который вы
передаёте `Firewall` и действиям:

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

`DesiredBlocklist.pushes()` — это та же проверка, которую использует
[синхронизация с периферией](edge-firewalls.md#what-is-pushed): она
пропускает ручные блокировки и блокировки без срока действия, запрошенные
этапом, и отсеивает временные блокировки и истекающие сами по себе
блокировки этапов, например суточные блокировки [honeypot](honeypot.md) и
[запросов сканеров](scanner-probes.md). Иначе они длились бы весь
`bantime` fail2ban (ниже — неделя), а не сутки. Эскалированная блокировка
приходит как `BanEscalated`. Передайте те же `events` в `BanIp`, чтобы
ручные блокировки тоже записывались.

## Настройка fail2ban {#configure-fail2ban}

На сервере создайте `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

и `/etc/fail2ban/jail.d/shieldon.local`:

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

- fail2ban вырезает из строки время, найденное по `datepattern`, прежде чем
  применить `failregex`, поэтому регулярное выражение начинается после него.
- `logtimezone = UTC` соответствует времени, которое записывает слушатель
  (`toISOString()` возвращает время в UTC).
- `backend = auto` читает файл; в дистрибутивах, где по умолчанию
  используется `systemd`, без этой строки jail так и не увидит журнал.
- `maxretry = 1`: одна строка — одна блокировка. `bantime` задаётся
  самим fail2ban: срок, установленный в Shieldon, не передаётся, а снятие
  блокировки в Shieldon не снимает её в fail2ban. Снимите её и там:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Добавьте свои адреса и адреса вашего мониторинга в `ignoreip`.
- Проверьте фильтр командой
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon`, а всю настройку —
  командой `sudo fail2ban-client --test`.
- Ротируйте журнал через logrotate, как любой другой; fail2ban следит за
  файлом.

## См. также {#see-also}

- [Периферийные файрволы](edge-firewalls.md): те же блокировки,
  отправленные в CDN или облачный WAF.
- [События](how-it-works.md#events): события, которые генерирует Shieldon.
