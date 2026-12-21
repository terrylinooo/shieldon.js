# Blocage sur le serveur avec fail2ban

[Toute la documentation](README.md)

Shieldon ne modifie pas le pare-feu du serveur lui-même (iptables, nftables).
Cette page montre comment un serveur unique que les visiteurs atteignent
directement peut tout de même rejeter les adresses bannies avant qu'elles
n'atteignent Node.js : un écouteur de votre cru écrit chaque bannissement
permanent dans un journal, et
[fail2ban](https://github.com/fail2ban/fail2ban) le lit.

## Quand l'utiliser {#when-to-use-it}

Modifier le pare-feu du serveur nécessite les droits root, que Node.js ne doit
jamais posséder, et derrière un CDN, un répartiteur de charge ou un proxy
inverse, le serveur ne voit que l'adresse du proxy ; un bannissement à ce niveau
bloquerait donc le proxy, et avec lui tous les visiteurs. Derrière une
périphérie, utilisez plutôt les [pare-feu en périphérie](edge-firewalls.md).

fail2ban s'exécute en tant que root de son côté et lit un journal. Écrivez une
ligne par bannissement permanent dans un journal dédié. Les bannissements
temporaires en sont exclus volontairement : résoudre le CAPTCHA les lève, ce
qu'une connexion rejetée ne permettrait jamais.

## Écrire les bannissements dans un journal {#write-the-bans-to-a-log}

Écoutez les événements de bannissement sur l'`EventDispatcher` que vous
fournissez au `Firewall` et aux actions :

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

`DesiredBlocklist.pushes()` est le test qu'utilise la
[synchronisation en périphérie](edge-firewalls.md#what-is-pushed) : il accepte
les bannissements manuels et les bannissements demandés par une étape sans
expiration, et exclut les bannissements temporaires ainsi que les
bannissements d'étape qui expirent d'eux-mêmes, comme la durée d'un jour du
[pot de miel](honeypot.md) et des [sondes de scanners](scanner-probes.md).
Ceux-ci dureraient sinon le `bantime` de fail2ban (une semaine ci-dessous) au
lieu d'un jour. Un bannissement escaladé arrive sous forme de `BanEscalated`.
Fournissez le même `events` à `BanIp`, afin que les bannissements manuels
soient eux aussi écrits.

## Configurer fail2ban {#configure-fail2ban}

Sur le serveur, `/etc/fail2ban/filter.d/shieldon.conf` :

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

et `/etc/fail2ban/jail.d/shieldon.local` :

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

- fail2ban retire de la ligne l'horodatage trouvé avec `datepattern` avant
  d'essayer `failregex`, si bien que l'expression régulière commence après
  lui.
- `logtimezone = UTC` correspond aux horodatages qu'écrit l'écouteur
  (`toISOString()` est en UTC).
- `backend = auto` lit le fichier ; sur les distributions où la valeur par
  défaut est `systemd`, la prison (jail) ne voit jamais le journal sans cette
  directive.
- `maxretry = 1` : une ligne équivaut à un bannissement. `bantime` est propre à
  fail2ban : une expiration définie dans Shieldon n'est pas transmise, et
  lever un bannissement dans Shieldon ne le lève pas dans fail2ban. Levez-le
  aussi là-bas : `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Placez vos propres adresses et celles de votre supervision dans `ignoreip`.
- Vérifiez le filtre avec
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` et la configuration
  avec `sudo fail2ban-client --test`.
- Faites tourner le journal avec logrotate comme n'importe quel autre ;
  fail2ban suit le fichier.

## Voir aussi {#see-also}

- [Pare-feu en périphérie](edge-firewalls.md) : les mêmes bannissements
  poussés vers un CDN ou un WAF cloud.
- [Événements](how-it-works.md#events) : les événements émis par Shieldon.
