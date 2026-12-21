# 설정

[전체 문서](README.md)

Shieldon에는 설정 파일이 없습니다. 각 스테이지, 저장소, 액션을 옵션과 함께 코드에서 시작할 때 한 번 생성합니다. 이 페이지는 각 스테이지의 옵션을 나열하고, 런타임에 변경할 수 있는 설정과 이를 정적 구성 위에 덧씌우는 방법을 설명하며, 차단·허용·초기화를 수행하는 액션과 방문자용 페이지 및 그 번역을 다룹니다. 미들웨어 자체의 옵션은 [미들웨어](middleware.md#options)에 있습니다.

## 스테이지 {#the-stages}

각 스테이지는 옵션을 객체로 받습니다. 모든 옵션에는 기본값이 있으므로, 스테이지에 필요한 저장소와 리졸버만 넘기면 `{}`(또는 아무것도 넘기지 않아도) 동작합니다.

| 스테이지             | 생성 방법                                                | 옵션(기본값)                                                                                                                                                                                      |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: 주소와 CIDR 대역(없음); `denyAll`: 허용되지 않은 모든 대상을 거부(`false`).                                                                                                      |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | 차단 격상을 켜는 `Escalation`(없음): `attempts`(10), `within`(5), `resetAfter`(1,800).                                                                                                            |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots`(`TrustedBot.defaults()`), `denyImpostors`(`true`), `lookupsPerClient`(10), `lookupsTotal`(100; 제한 없음은 `null`), `rememberVerified`(3,600), `rememberImpostors`(300), `ipv6Prefix`(64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds`(86,400; 영구는 `null`), `crawlers`(없음), `banCrossSite`(`false`). [허니팟](honeypot.md)을 참고하세요.                                                                               |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds`(86,400; 영구는 `null`), `banAfter`(3), `banWindow`(600), `crawlers`(없음), `banCrossSite`(`false`), `routes`(없음). [스캐너 프로브](scanner-probes.md)를 참고하세요.                 |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: 사용자 에이전트의 일부 문자열(없음); `denyEmpty`(`false`).                                                                                                                                |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: 헤더 이름에 대응하는 하나 이상의 일부 문자열(없음); `require`: 모든 요청이 보내야 하는 헤더(없음).                                                                                        |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: 도메인(없음); `requireHostname`(`false`); `requireForwardMatch`(`false`).                                                                                                                 |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay`(생략하거나 `null`이면 각각 꺼짐); `ipv6Prefix`(64).                                                                                                 |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name`(`ssjd`), `value`(`1`), `limit`(5), `window`(3,600), `ipv6Prefix`(64). [JavaScript 쿠키](javascript-cookie.md)를 참고하세요.                                                                |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit`(10), `window`(3,600), `ipv6Prefix`(64).                                                                                                                                                   |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit`(5), `window`(3,600), `ipv6Prefix`(64).                                                                                                                                                    |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit`(1,000), `period`(마지막 요청 후 접속 중으로 보는 300초), `ipv6Prefix`(64).                                                                                                                |

`TrustedBotRule`과 `RdnsRule`의 리졸버는 `HostnameResolver`입니다. `new CachedResolver(new SystemResolver(), cache)`는 타임아웃을 두고 `node:dns`로 DNS를 조회하며, 응답을 임의의 `Cache`에 캐시합니다. `Firewall`은 `temporaryBans`(`new TemporaryBans(rules, clock, 3600)`), `requestedBans`(`new RequestedBans(rules, clock, { counters })`), `events`, `clock`을 받습니다. 범위를 벗어난 옵션은 스테이지를 생성할 때 `InvalidArgumentError`를 던지므로, 오타는 요청 처리 중이 아니라 시작 시점에 실패로 드러납니다.

## 런타임 설정 {#run-time-settings}

PHP 패키지의 관리자 패널은 배포 없이 일부 옵션을 변경합니다. 패널은 Laravel 통합의 일부라 포팅되지 않았지만, 패널이 호출하는 설정, 설정 스키마, 액션은 포팅되었습니다. 이를 바탕으로 직접 관리 화면, CLI 또는 API를 만드세요.

`Settings.resolve(staticConfig, stored, schema)`는 저장된 설정(`SettingsRepository`)을 정적 구성 위에 키 세그먼트별로 중첩하여 덧씌우고, 스키마가 아는 모든 키에 타입을 부여합니다. `"60"` 같은 환경 변수 문자열은 `60`이 되고, `"false"`는 `false`가 됩니다. 설정에 맞지 않는 값은 건너뛰지 않고 해당 설정의 이름(`error.key`)을 담은 `InvalidSettingError`로 거부되므로, 손으로 수정한 저장소가 방화벽을 조용히 약화시키는 일은 없습니다.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()`는 관리자가 변경할 수 있는 키를 나열합니다(IP 목록, 필터 제한값, 차단, 허니팟과 프로브의 차단, CAPTCHA 드라이버 이름, 페이지, 로그 보존 기간, 알림 종류, 엣지 설정, 파이프라인 순서). 클래스, 연결, 파일을 가리키는 값은 의도적으로 정적으로 유지됩니다. 직접 키를 추가할 수 있습니다. [확장하기](extending.md#your-own-settings)를 참고하세요.
- `UpdateSettings`는 아무것도 쓰기 전에 전체 결과를 검사하고(잘못 입력된 범위, 순서가 뒤바뀐 차단 격상 시간 창 등), 여러분의 앱만 판단할 수 있는 부분은 `check` 콜백에 넘깁니다. 값이 거부되면 아무것도 쓰거나 알리지 않습니다.
- 설정은 스테이지에 반영됩니다. 스테이지를 생성할 때 설정을 읽고(`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`), `SettingsUpdated`가 변경을 알리면 파이프라인을 다시 생성하세요.
- **자격 증명.** 엣지 공급자의 시크릿(`edge.providers.cloudflare.api_token` 등)은 `UpdateSettings`에 `secrets`로 전달한 `SecretBox`로 봉인한 경우에만 저장할 수 있으며, 없으면 거부됩니다. `await settings.secret(key, box)`는 하나를 열어 `Secret`으로 돌려줍니다. `SecretBox`는 `seal()`과 `open()` 두 메서드로 이루어지며, 예를 들어 `node:crypto`의 AES-256-GCM과 시크릿 관리 도구의 키로 구현할 수 있습니다. 값을 인증하지 못한 `open()`은 `UnreadableSecretError.sealedElsewhere()`를 던지며, 그 메시지에는 값이 아니라 설정 이름만 담깁니다.

## 액션 {#actions}

각 액션은 `run()` 메서드 하나를 가진 클래스로, 저장소와 선택적으로 수행한 일을 받아 보는 `EventDispatcher`를 전달받습니다.

| 액션               | 하는 일                                                                                       | 이벤트            |
| ------------------ | --------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | 주소를 `seconds` 동안 또는 영구 차단합니다. CAPTCHA로 해제할 수 없습니다. 허용을 대체합니다.  | `IpBanned`        |
| `UnbanIp`          | 주소의 임시 또는 영구 차단을 해제합니다. 허용은 그대로 둡니다.                                | `IpUnbanned`      |
| `AllowIp`          | 주소를 `seconds` 동안 또는 영구 허용합니다. `RuleListRule` 이후의 모든 스테이지를 건너뜁니다. | `IpAllowed`       |
| `RevokeAllow`      | 주소의 허용을 철회합니다. 차단은 그대로 둡니다.                                               | `AllowRevoked`    |
| `ResetCounters`    | CAPTCHA를 풀었을 때처럼 주소의 필터 카운트를 초기화합니다.                                    | `CountersReset`   |
| `PruneExpired`     | 만료된 규칙과 보존 기간이 지난 로그를 삭제합니다. 예약 작업입니다.                            | `ExpiredPruned`   |
| `ResolveChallenge` | 챌린지를 받은 방문자의 답을 검사합니다(미들웨어가 호출).                                      | `CaptchaPassed`   |
| `UpdateSettings`   | 스키마로 검사한 런타임 설정을 저장합니다.                                                     | `SettingsUpdated` |
| `ArrangePipeline`  | 스테이지의 새 순서를 저장합니다. `OrderJudge`가 오류를 찾으면 거부됩니다.                     | `SettingsUpdated` |
| `KeepOffEdge`      | 주소를 `edge.never_block` 설정에 추가하여 다음 엣지 동기화 때 제거되게 합니다.                | `SettingsUpdated` |
| `SyncEdge`         | 영구 차단을 엣지 방화벽으로 푸시하고 실행 기록을 남깁니다.                                    | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

주소는 어떤 표기로든 받아들이며 정규 형식으로 저장됩니다(`2001:DB8::1`은 `2001:db8::1`로). 잘못된 주소나 1초에서 100년 범위를 벗어난 기간은 `InvalidArgumentError`로 거부됩니다.

## 페이지와 번역 {#pages-and-translations}

챌린지, 거부, 대기열 페이지는 미들웨어가 만드는 일반 HTML이며 기본적으로 영어입니다. 미들웨어의 옵션으로 번역하세요.

- `locale`: 페이지와 CAPTCHA의 언어(값 하나, 또는 요청마다 `(req, res) => value`)로, `<html lang>`에 들어갑니다. 오른쪽에서 왼쪽으로 쓰는 언어(아랍어, 히브리어, 페르시아어 등)는 `dir="rtl"`도 설정합니다.
- `texts`: `PAGE_TEXTS`의 키(`challenge.heading`, `rejection.message`, `queue.position` 등)로 지정하는 페이지 문구. 생략한 키는 영어 문구를 유지합니다.
- `captchaTexts`: CAPTCHA 드라이버의 문구(`image.label`, `pow.working`, `slider.hint` 등; `FormOptions` 참고).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl`은 실수로 차단된 사람을 위한 링크를 추가합니다. `http(s)` 또는 `mailto` URL이나 경로를 쓸 수 있습니다. `showReason: true`는 페이지와 JSON에 `minutely_limit` 같은 사유 코드를 추가합니다. [판정](how-it-works.md#verdicts)을 참고하세요. 페이지를 직접 만들려면 `Firewall`을 직접 호출하고 그 판정에 응답하세요. [미들웨어](middleware.md#answering-the-verdict-yourself)를 참고하세요.

## 참고 {#see-also}

- [설치](installation.md).
- [미들웨어](middleware.md): 미들웨어의 옵션.
- [확장하기](extending.md#your-own-settings): 자체 설정 추가하기.
