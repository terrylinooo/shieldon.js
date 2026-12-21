# 알림

[전체 문서](README.md)

Shieldon은 주소를 차단할 때 별도의 추가 패키지 없이 전역 `fetch`를 통해 Slack, Discord 또는 Telegram으로 알려줍니다. 이 페이지에서는 채널을 방화벽 이벤트에 연결하는 방법, 채널 테스트, 알림을 보낼 차단 종류 선택, 폭주 방지(flood protection), 응답 후 알림 전송, 그리고 다른 채널을 다룹니다.

## 채널 설정하기 {#setting-up-the-channels}

구성에서 채널을 만들고, 그 리스너를 `Firewall`과 액션이 사용하는 `EventDispatcher`에 전달하세요:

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

- 웹훅 URL과 봇 토큰은 시크릿이므로 구성에 보관하세요. 발송기는 이를 `Secret`에 담아 두므로, 발송기가 던지거나 보고하는 내용, 발송기에 대한 `console.log()` 출력, `JSON.stringify()`(직렬화를 거부합니다) 어디에도 나타나지 않습니다.
- `AlertChannels.fromSettings()`는 설정이 잘못된 채널을 제외하고 이를 보고합니다(표준 에러, 또는 세 번째 인수인 `report` 콜백으로). 다른 채널과 요청은 계속 진행됩니다. `AlertComposer`, `AlertThrottle`, `SendBanAlerts`는 잘못된 옵션에 대해 의도적으로 `InvalidAlertSettingError`를 던집니다. 오타가 조용히 다른 값으로 대체되는 일이 없도록 하기 위해서이니, 상수를 전달하세요.

## 채널 테스트하기 {#testing-the-channels}

모든 채널로 테스트 메시지를 보냅니다:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

결과는 각 채널의 실패 내용으로 resolve되며, 메시지가 전달되었으면 `null`입니다. 실패 내용은 서비스의 응답("Telegram answered with HTTP 400: Bad Request: chat not found")이거나 잘못된 설정 항목입니다.

## 종류 {#kinds}

`kinds`에는 알림을 보낼 차단의 종류를 `AlertKind` 값으로 나열합니다:

| 종류            | 발생 시점                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | 임시 차단이 영구 차단으로 격상되었을 때([차단 격상](how-it-works.md#bans)).                                                       |
| `temporary_ban` | 챌린지를 받은 방문자가 일정 시간 차단되었을 때. 트래픽이 많은 사이트에서는 자주 발생합니다.                                       |
| `manual_ban`    | 관리자가 주소를 차단했을 때(`BanIp`).                                                                                             |
| `honeypot_ban`  | 클라이언트가 [미끼 URL](honeypot.md)을 요청해 차단되었을 때.                                                                      |
| `probe_ban`     | 클라이언트가 [스캐너가 시도하는 경로](scanner-probes.md)를 계속 탐색해 차단되었을 때. 공개된 사이트라면 어디서든 자주 발생합니다. |
| `stage_ban`     | [직접 만든 스테이지](extending.md#asking-for-a-ban)가 방문자를 거부하고 차단을 요청했을 때.                                       |

기본값은 `ban_escalated`뿐입니다. Shieldon 2.x와 마찬가지로 영구 차단만 알립니다.

## 알림 전송 방식 {#how-alerts-are-sent}

- **지연시키지 않는 한 요청 처리 중에 전송됩니다.** 차단 알림은 리스너가 보내며, 그동안 차단을 일으킨 요청은 기다립니다. 스로틀을 사용하면 한 번의 차단이 채널당 최대 두 개의 메시지(이전 시간 창의 요약, 그다음 자체 알림)를 보내므로, 해당 요청은 최악의 경우 약 2 x 채널 수 x 타임아웃만큼 기다립니다. 방문자가 전혀 기다리지 않게 하려면 대신 응답 후에 알림을 보내세요([아래](#sending-alerts-after-the-response) 참고).
- **폭주 방지.** 시간 창(기본값 10분)마다 종류별로 알림을 하나만 보냅니다. 그 뒤의 차단은 집계되며, 시간 창이 끝나면 요약 하나가 그 수를 알려줍니다("example.com: 37 more temporary bans during this period"). 요약은 이후 시간 창의 첫 알림과 함께 전송되며, `lookback`(시간 창 여섯 개, 기본값 1시간) 안에 알림이 오지 않으면 버려집니다. 뒤따르는 차단이 없어도 요약을 보내려면, 시간 창마다 최소 한 번 예약 작업에서 `alerts.flush()`를 호출하세요. 이때 요청 측과 똑같이 구성해야 합니다(같은 저장소, `window`, `scope`, `kinds`). 집계는 `CounterStore`에 저장되므로 이를 공유하는 모든 프로세스가 제한도 공유합니다. 시간 창은 첫 차단이 아니라 시계를 기준으로 합니다(10:00, 10:10, ...). `SendBanAlerts.unthrottled()`는 모든 알림을 보냅니다.
- **재시도는 하지 않으며**, 요청에 예외를 던지지도 않습니다. 실패한 채널은 보고되고 나머지 채널은 계속 진행됩니다.
- **문구.** 메시지는 일반 텍스트이며, `AlertComposer`에 직접 `messages`(키 기준, `AlertComposer.MESSAGES` 참고, 누락된 키는 영어로 남음)를 전달하지 않으면 영어로 작성됩니다. 요약에는 `plural` 규칙을 함께 지정합니다. `timezone`은 시각을 표기할 시간대입니다(기본값 UTC).

## 응답 후 알림 보내기 {#sending-alerts-after-the-response}

`DeferredAlerts`로 차단 이벤트를 보류했다가, 응답이 전송된 뒤 알림을 보냅니다:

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

@BotFather로 봇을 만들고, 그룹이나 채널에 추가한 뒤(또는 봇과 대화를 시작한 뒤), 채팅의 숫자 ID(그룹과 채널은 `-100...`)나 공개 채널의 `@name`을 사용하세요. `telegram_api_base`는 직접 운영하는 Bot API 서버를 가리킵니다. Telegram은 메시지의 멘션 알림을 막을 수 없으므로, 사이트 이름에 `@username`이 들어 있으면 해당 멤버에게 알림이 갑니다. Discord는 아무에게도 멘션 알림을 보내지 않습니다.

## 다른 채널 {#other-channels}

`AlertSender`는 메서드 하나, `send(alert)`로 이루어지며, 알림이 전달되면 resolve되고 전달되지 않으면 reject됩니다. 직접 만든 발송기를 이름과 함께 `AlertChannels`에 전달하세요. 내장 채널과 함께 써도 되고 단독으로 써도 됩니다:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

그 밖의 경우에는 모든 차단마다 리스닝할 수 있는 이벤트가 디스패치됩니다. [이벤트](how-it-works.md#events)와 [fail2ban](fail2ban.md) 예제를 참고하세요.

## 참고 {#see-also}

- [다중 서버 운영](several-servers.md): 공유 카운터 저장소.
- [설정](configuration.md#run-time-settings): 런타임 설정으로 지정하는 알림 종류.
