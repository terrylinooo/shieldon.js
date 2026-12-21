# fail2ban으로 서버에서 차단하기

[전체 문서](README.md)

Shieldon은 서버 자체의 방화벽(iptables, nftables)을 변경하지 않습니다. 이 페이지에서는 방문자가 직접 접속하는 단일 서버에서도 차단된 주소가 Node.js에 도달하기 전에 드롭하는 방법을 설명합니다. 직접 작성한 리스너가 각 영구 차단을 로그에 기록하면 [fail2ban](https://github.com/fail2ban/fail2ban)이 이를 읽습니다.

## 사용해야 하는 경우 {#when-to-use-it}

서버 방화벽을 변경하려면 root 권한이 필요하지만 Node.js에는 절대 root 권한을 주어서는 안 됩니다. 또한 CDN, 로드 밸런서 또는 리버스 프록시 뒤에서는 서버에 프록시의 주소만 보이므로, 서버에서 차단하면 프록시가 막히고 그와 함께 모든 방문자가 차단됩니다. 엣지 뒤에서는 대신 [엣지 방화벽](edge-firewalls.md)을 사용하세요.

fail2ban은 별도로 root 권한으로 실행되며 로그를 읽습니다. 영구 차단마다 전용 로그에 한 줄씩 기록하세요. 임시 차단은 의도적으로 제외합니다. 임시 차단은 CAPTCHA를 풀면 해제되는데, 연결을 끊어 버리면 그럴 수 없기 때문입니다.

## 로그에 차단 기록하기 {#write-the-bans-to-a-log}

`Firewall`과 액션에 전달하는 `EventDispatcher`에서 차단 이벤트를 수신합니다:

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

`DesiredBlocklist.pushes()`는 [엣지 동기화](edge-firewalls.md#what-is-pushed)에서 사용하는 것과 동일한 판별 로직입니다. 수동 차단과 만료 기간 없이 스테이지가 요청한 차단은 통과시키고, 임시 차단과 [허니팟](honeypot.md)이나 [스캐너 프로브](scanner-probes.md)의 하루짜리 차단처럼 스스로 만료되는 스테이지 차단은 제외합니다. 그렇지 않으면 이런 차단이 하루가 아니라 fail2ban의 `bantime`(아래 예시에서는 1주) 동안 유지됩니다. 격상된 차단은 `BanEscalated`로 전달됩니다. 수동 차단도 기록되도록 `BanIp`에도 같은 `events`를 전달하세요.

## fail2ban 구성하기 {#configure-fail2ban}

서버의 `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

그리고 `/etc/fail2ban/jail.d/shieldon.local`:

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

- fail2ban은 `failregex`를 적용하기 전에 `datepattern`으로 찾은 시각을 줄에서 잘라 내므로, 정규식은 그 뒤부터 시작합니다.
- `logtimezone = UTC`는 리스너가 기록하는 시각과 일치합니다(`toISOString()`은 UTC 기준).
- `backend = auto`는 파일을 직접 읽도록 합니다. 기본값이 `systemd`인 배포판에서는 이 설정이 없으면 jail이 로그를 전혀 읽지 못합니다.
- `maxretry = 1`: 로그 한 줄이 곧 차단 1회입니다. `bantime`은 fail2ban 자체의 기간이므로 Shieldon에서 설정한 만료 기간은 전달되지 않으며, Shieldon에서 차단을 해제해도 fail2ban에서는 풀리지 않습니다. fail2ban에서도 함께 해제하세요:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- `ignoreip`에 본인의 주소와 모니터링 서버의 주소를 넣으세요.
- `fail2ban-regex /var/log/myapp/fail2ban.log shieldon`으로 필터를 확인하고 `sudo fail2ban-client --test`로 전체 설정을 검증하세요.
- 로그는 다른 로그와 마찬가지로 logrotate로 순환시키면 됩니다. fail2ban은 파일을 계속 따라갑니다.

## 참고 {#see-also}

- [엣지 방화벽](edge-firewalls.md): 동일한 차단을 CDN 또는 클라우드 WAF로 푸시하기.
- [이벤트](how-it-works.md#events): Shieldon이 디스패치하는 이벤트.
