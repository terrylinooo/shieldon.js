# Bloqueo en el servidor con fail2ban

[Toda la documentación](README.md)

Shieldon no modifica el firewall del propio servidor (iptables, nftables).
Esta página muestra cómo un único servidor al que los visitantes acceden
directamente puede, aun así, descartar las direcciones bloqueadas antes de
que lleguen a Node.js: un listener tuyo escribe cada bloqueo permanente en
un registro y [fail2ban](https://github.com/fail2ban/fail2ban) lo lee.

## Cuándo usarlo {#when-to-use-it}

Modificar el firewall del servidor requiere root, algo que Node.js nunca
debe tener; y detrás de un CDN, un balanceador de carga o un proxy inverso,
el servidor solo ve la dirección del proxy, por lo que un bloqueo ahí
bloquearía al proxy y, con él, a todos los visitantes. Detrás de una capa
perimetral, usa en su lugar [firewalls perimetrales](edge-firewalls.md).

fail2ban se ejecuta como root por su cuenta y lee un registro. Escribe una
línea por cada bloqueo permanente en un registro propio. Los bloqueos
temporales se omiten a propósito: resolver el CAPTCHA los levanta, algo que
una conexión descartada nunca permitiría.

## Escribir los bloqueos en un registro {#write-the-bans-to-a-log}

Escucha los eventos de bloqueo en el `EventDispatcher` que pasas al
`Firewall` y a las acciones:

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

`DesiredBlocklist.pushes()` es la misma comprobación que usa la
[sincronización con la capa perimetral](edge-firewalls.md#what-is-pushed):
deja pasar los bloqueos manuales y los bloqueos que una etapa solicitó sin
caducidad, y omite los bloqueos temporales y los bloqueos de una etapa que
caducan por sí solos, como los de un día del [honeypot](honeypot.md) y de
las [sondas de escáneres](scanner-probes.md). De lo contrario, estos durarían
el `bantime` de fail2ban (una semana, más abajo) en lugar de un día. Un
bloqueo escalado llega como `BanEscalated`. Pasa el mismo `events` a
`BanIp`, para que también se escriban los bloqueos manuales.

## Configurar fail2ban {#configure-fail2ban}

En el servidor, `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

y `/etc/fail2ban/jail.d/shieldon.local`:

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

- fail2ban recorta de la línea la hora que encontró con `datepattern`
  antes de probar `failregex`, así que la expresión regular empieza
  después de ella.
- `logtimezone = UTC` coincide con las horas que escribe el listener
  (`toISOString()` está en UTC).
- `backend = auto` lee el archivo; en las distribuciones cuyo valor
  predeterminado es `systemd`, sin él la jail nunca ve el registro.
- `maxretry = 1`: una línea es un bloqueo. El `bantime` es propio de
  fail2ban: una caducidad fijada en Shieldon no se transmite, y levantar un
  bloqueo en Shieldon no lo levanta en fail2ban. Levántalo también allí:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Pon tus propias direcciones y las de tu monitorización en `ignoreip`.
- Comprueba el filtro con
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` y la configuración
  con `sudo fail2ban-client --test`.
- Rota el registro con logrotate como cualquier otro; fail2ban sigue el
  archivo.

## Consulta también {#see-also}

- [Firewalls perimetrales](edge-firewalls.md): los mismos bloqueos
  enviados a un CDN o a un WAF en la nube.
- [Eventos](how-it-works.md#events): los eventos que emite Shieldon.
