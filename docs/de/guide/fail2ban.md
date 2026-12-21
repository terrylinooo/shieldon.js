# Auf dem Server mit fail2ban blockieren

[Gesamte Dokumentation](README.md)

Shieldon verändert die eigene Firewall des Servers (iptables, nftables)
nicht. Diese Seite zeigt, wie ein einzelner, für Besucher direkt
erreichbarer Server gesperrte Adressen dennoch verwerfen kann, noch bevor
sie Node.js erreichen: Ein Listener von Ihnen schreibt jede dauerhafte
Sperre in ein Log, und [fail2ban](https://github.com/fail2ban/fail2ban)
liest es aus.

## Wann es sinnvoll ist {#when-to-use-it}

Das Ändern der Server-Firewall erfordert Root-Rechte, die Node.js niemals
haben darf; und hinter einem CDN, einem Load Balancer oder einem
Reverse-Proxy sieht der Server nur die Adresse des Proxys, sodass eine
Sperre dort den Proxy und damit jeden Besucher blockieren würde. Nutzen
Sie hinter einem Edge stattdessen [Edge-Firewalls](edge-firewalls.md).

fail2ban läuft eigenständig als root und liest eine Logdatei. Schreiben
Sie eine Zeile pro dauerhafter Sperre in ein eigenes Log. Temporäre
Sperren bleiben bewusst außen vor: Das Lösen des CAPTCHAs hebt sie auf,
was bei einer verworfenen Verbindung niemals möglich wäre.

## Sperren in ein Log schreiben {#write-the-bans-to-a-log}

Hören Sie auf die Sperr-Events am `EventDispatcher`, den Sie der
`Firewall` und den Aktionen übergeben:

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

`DesiredBlocklist.pushes()` ist dieselbe Prüfung, die auch die
[Edge-Synchronisation](edge-firewalls.md#what-is-pushed) verwendet: Sie
lässt manuelle Sperren und von einer Stufe angeforderte Sperren ohne
Ablaufzeit durch und lässt temporäre Sperren sowie Sperren einer Stufe,
die von selbst ablaufen, außen vor – etwa die eintägigen Sperren von
[Honeypot](honeypot.md) und [Scanner-Probes](scanner-probes.md). Diese
würden sonst für die `bantime` von fail2ban (im Beispiel unten eine
Woche) statt für einen Tag bestehen bleiben. Eine eskalierte Sperre trifft
als `BanEscalated` ein. Übergeben Sie dieselben `events` auch an `BanIp`,
damit manuelle Sperren ebenfalls geschrieben werden.

## fail2ban konfigurieren {#configure-fail2ban}

Auf dem Server `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

und `/etc/fail2ban/jail.d/shieldon.local`:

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

- fail2ban schneidet die mit `datepattern` gefundene Zeitangabe aus der
  Zeile heraus, bevor es `failregex` anwendet; der reguläre Ausdruck
  beginnt also erst danach.
- `logtimezone = UTC` entspricht den Zeitstempeln, die der Listener
  schreibt (`toISOString()` liefert UTC).
- `backend = auto` liest die Datei aus; auf Distributionen, auf denen
  `systemd` der Standard ist, sieht die Jail das Log ohne diese Angabe
  nicht.
- `maxretry = 1`: Eine Zeile bedeutet eine Sperre. `bantime` gehört
  fail2ban allein: Eine in Shieldon gesetzte Ablaufzeit wird nicht
  übernommen, und das Aufheben einer Sperre in Shieldon hebt sie in
  fail2ban nicht auf. Heben Sie sie auch dort auf:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Tragen Sie Ihre eigenen Adressen sowie die Ihres Monitorings in
  `ignoreip` ein.
- Prüfen Sie den Filter mit
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` und die
  Konfiguration mit `sudo fail2ban-client --test`.
- Rotieren Sie das Log wie jedes andere mit logrotate; fail2ban folgt der
  Datei.

## Siehe auch {#see-also}

- [Edge-Firewalls](edge-firewalls.md): dieselben Sperren an ein CDN oder
  eine Cloud-WAF übertragen.
- [Events](how-it-works.md#events): die Events, die Shieldon auslöst.
