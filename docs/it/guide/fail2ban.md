# Blocco sul server con fail2ban

[Tutta la documentazione](README.md)

Shieldon non modifica il firewall del server stesso (iptables, nftables).
Questa pagina mostra come un singolo server raggiunto direttamente dai
visitatori possa comunque scartare gli indirizzi bannati prima che
arrivino a Node.js: un tuo listener scrive ogni ban permanente in un log e
[fail2ban](https://github.com/fail2ban/fail2ban) lo legge.

## Quando usarlo {#when-to-use-it}

Modificare il firewall del server richiede i privilegi di root, che Node.js
non deve mai avere, e dietro una CDN, un load balancer o un reverse proxy
il server vede solo l'indirizzo del proxy, quindi un ban applicato lì
bloccherebbe il proxy e, con esso, ogni visitatore. Dietro un edge, usa
invece [Firewall edge](edge-firewalls.md).

fail2ban gira autonomamente come root e legge un log. Scrivi una riga per
ciascun ban permanente in un log dedicato. I ban temporanei vengono
esclusi di proposito: risolvere il CAPTCHA li rimuove, cosa che una
connessione scartata non potrebbe mai fare.

## Scrivere i ban in un log {#write-the-bans-to-a-log}

Ascolta gli eventi di ban sull'`EventDispatcher` che passi al `Firewall`
e alle azioni:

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

`DesiredBlocklist.pushes()` è il controllo usato dalla
[sincronizzazione edge](edge-firewalls.md#what-is-pushed): lascia passare
i ban manuali e i ban richiesti da una fase senza scadenza, ed esclude i
ban temporanei e i ban di una fase che scadono da soli, come la durata di
un giorno dell'[honeypot](honeypot.md) e delle
[sonde degli scanner](scanner-probes.md). Altrimenti questi durerebbero
quanto il `bantime` di fail2ban (una settimana nell'esempio sotto) invece
di un giorno. Un ban promosso tramite escalation arriva come
`BanEscalated`. Passa lo stesso `events` anche a `BanIp`, così vengono
scritti pure i ban manuali.

## Configurare fail2ban {#configure-fail2ban}

Sul server, `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

e `/etc/fail2ban/jail.d/shieldon.local`:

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

- fail2ban rimuove dalla riga l'orario trovato con `datepattern` prima di
  applicare `failregex`, quindi la regex inizia dopo di esso.
- `logtimezone = UTC` corrisponde agli orari scritti dal listener
  (`toISOString()` è in UTC).
- `backend = auto` legge il file; sulle distribuzioni in cui il valore
  predefinito è `systemd`, senza questa impostazione la jail non vede mai
  il log.
- `maxretry = 1`: una riga equivale a un ban. `bantime` è quello di
  fail2ban: un'eventuale scadenza impostata in Shieldon non viene
  propagata, e revocare un ban in Shieldon non lo revoca in fail2ban.
  Revocalo anche lì:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Inserisci i tuoi indirizzi e quelli del monitoraggio in `ignoreip`.
- Verifica il filtro con
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` e la
  configurazione con `sudo fail2ban-client --test`.
- Ruota il log con logrotate come qualsiasi altro; fail2ban segue il file.

## Vedi anche {#see-also}

- [Firewall edge](edge-firewalls.md): gli stessi ban inviati a una CDN o
  a un WAF cloud.
- [Eventi](how-it-works.md#events): gli eventi emessi da Shieldon.
