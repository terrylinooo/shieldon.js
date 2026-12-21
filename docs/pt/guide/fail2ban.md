# Bloqueando no servidor com fail2ban

[Toda a documentação](README.md)

O Shieldon não altera o próprio firewall do servidor (iptables, nftables).
Esta página mostra como um único servidor que os visitantes acessam
diretamente ainda pode descartar endereços banidos antes que cheguem ao
Node.js: um listener seu grava cada banimento permanente em um log, e o
[fail2ban](https://github.com/fail2ban/fail2ban) o lê.

## Quando usar {#when-to-use-it}

Alterar o firewall do servidor exige privilégios de root, que o Node.js
nunca deve ter, e atrás de um CDN, de um balanceador de carga ou de um
proxy reverso o servidor enxerga apenas o endereço do proxy, de modo que
um banimento ali bloquearia o proxy e, com ele, todos os visitantes. Atrás
de uma borda, use [Firewalls de borda](edge-firewalls.md).

O fail2ban roda como root por conta própria e lê um arquivo de log. Grave
uma linha por banimento permanente em um log exclusivo para ele.
Banimentos temporários ficam de fora de propósito: resolver o CAPTCHA os
suspende, o que uma conexão descartada nunca permitiria.

## Gravando os banimentos em um log {#write-the-bans-to-a-log}

Escute os eventos de banimento no `EventDispatcher` que você passa ao
`Firewall` e às ações:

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

`DesiredBlocklist.pushes()` é o mesmo teste que a
[sincronização de borda](edge-firewalls.md#what-is-pushed) usa: ele deixa
passar os banimentos manuais e os banimentos que um estágio pediu sem
data de expiração, e deixa de fora os banimentos temporários e os
banimentos de um estágio que expiram sozinhos, como o dia do
[honeypot](honeypot.md) e das [sondas de scanner](scanner-probes.md).
Caso contrário, eles durariam o `bantime` do fail2ban (uma semana, abaixo)
em vez de um dia. Um banimento escalado chega como `BanEscalated`.
Passe o mesmo `events` para `BanIp`, para que os banimentos manuais
também sejam gravados.

## Configurando o fail2ban {#configure-fail2ban}

No servidor, `/etc/fail2ban/filter.d/shieldon.conf`:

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

- O fail2ban remove da linha a data encontrada com `datepattern` antes de
  aplicar o `failregex`, então a regex começa depois dela.
- `logtimezone = UTC` corresponde aos horários que o listener grava
  (`toISOString()` está em UTC).
- `backend = auto` lê o arquivo; em distribuições cujo padrão é
  `systemd`, sem ele a jail nunca enxerga o log.
- `maxretry = 1`: uma linha é um banimento. O `bantime` é do próprio
  fail2ban: uma expiração definida no Shieldon não é repassada, e suspender
  um banimento no Shieldon não o suspende no fail2ban. Suspenda-o lá também:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Coloque os seus endereços e os do seu monitoramento em `ignoreip`.
- Verifique o filtro com
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` e a configuração
  com `sudo fail2ban-client --test`.
- Faça a rotação do log com o logrotate como qualquer outro; o fail2ban
  acompanha o arquivo.

## Veja também {#see-also}

- [Firewalls de borda](edge-firewalls.md): os mesmos banimentos enviados
  para um CDN ou um WAF na nuvem.
- [Eventos](how-it-works.md#events): os eventos que o Shieldon dispara.
