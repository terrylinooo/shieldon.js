# 확장하기

[전체 문서](README.md)

Shieldon의 각 부분은 작은 계약(인터페이스) 뒤에 있으므로 스테이지, CAPTCHA 드라이버, 설정, 저장소, 알림 채널, 리졸버를 직접 만들어 추가할 수 있습니다. 이 페이지에서는 각각에 대해 방화벽이 무엇을 기대하는지 설명합니다.

## 직접 만드는 스테이지 {#your-own-stage}

`Stage`를 구현합니다. `inspect(visitor)`는 판정을 내리려면 `Verdict`를, 다음 스테이지에 판정을 넘기려면 `null`을 동기적으로 또는 Promise로 반환합니다. 판정에는 `Reason.CustomRule`을 지정하고, 어떤 규칙에 해당했는지 detail에 적으세요. 방문자별로 횟수를 센다면(`Resettable`) `reset(visitor)` 메서드를 추가해, CAPTCHA를 풀었을 때 카운트가 처음부터 다시 시작되도록 하세요.

```ts
import { Reason, Verdict, type Stage, type Visitor } from 'shieldon';

export class BlockWpLoginProbes implements Stage {
  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/wp-login.php')
      ? Verdict.deny(Reason.CustomRule, { detail: 'probe for WordPress' })
      : null;
  }
}
```

어떤 스테이지도 판정하지 않으면 파이프라인의 판정은 `Verdict.undecided()`이며, 그 액션은 `Action.Allow`입니다. 판정은 `isAllowed()`나 `action`으로 확인하고, 절대 `Verdict.allow()`와 비교하지 마세요.

### 스테이지 설명하기 {#describing-your-stage}

`StageDescription`을 반환하는 정적 `describe()`는 스테이지에 ID, 이름, 판정 내용, 비용을 부여하며, 스테이지를 생성하지 않고도 읽을 수 있습니다. `OrderJudge`는 이를 바탕으로 순서를 평가합니다:

```ts
import { Action, StageCost, StageDescription, StageKind } from 'shieldon';

export class BlockCountries {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'app.countries',
      name: 'Countries',
      description: 'Denies requests from the blocked countries. One GeoIP lookup in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  // inspect(visitor) { ... }
}
```

### 차단 요청하기 {#asking-for-a-ban}

스테이지는 허니팟과 스캐너 프로브처럼 방화벽에 방문자 차단을 요청할 수 있습니다. `Verdict.deny(reason, { ban: BanRequest.for(3600) })`(또는 `BanRequest.forGood()`)를 반환하고, `bans: true`로 설명하세요. 이를 저장하려면 `Firewall`에 `RequestedBans`를 전달합니다. 내부 주소는 절대 차단되지 않습니다. `BanRequest.for(3600).waitingFor(3, 600)`은 해당 주소에서 600초 이내에 세 번째 요청이 올 때까지 기다립니다. `RequestedBans`는 전달받은 카운터 저장소(`{ counters }`)에서 이를 집계하며, 카운터 저장소가 없으면 첫 요청에서 차단합니다. 이 차단은 `stage_ban`으로 [알림](alerts.md)이 전송됩니다.

## 직접 만드는 CAPTCHA {#your-own-captcha}

`CaptchaInterface`를 구현합니다. [CAPTCHA 드라이버](captcha.md#your-own-driver)를 참고하세요.

## 직접 만드는 설정 {#your-own-settings}

스키마에 직접 만든 설정을 추가하면 `UpdateSettings`가 Shieldon의 설정과 똑같이 검사하고 저장하며, `Settings.resolve()`가 타입을 지정해 줍니다:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

설정에는 타입(`Bool`, `Int`, `NullableInt`, `String`, `NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`)이 있으며, 범위(`min`, `max`), 모든 문자열이 일치해야 하는 `pattern`, 또는 허용되는 값만 나열한 `choices`를 가질 수 있습니다. `UpdateSettings`와 `Settings.resolve()`에 같은 스키마를 전달하세요. [설정](configuration.md#run-time-settings)을 참고하세요.

## 직접 만드는 저장소 {#your-own-stores}

계약(`RuleRepository`, `CounterStore`, `LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`, `HostnameResolver`, `Clock`)을 구현합니다. I/O를 수행하는 모든 메서드는 Promise를 반환합니다. 각 구현이 해야 할 일은 `test/contracts/` 아래의 계약 테스트에서 확인할 수 있습니다.

- Redis나 Memcached 위의 `Cache`는 `CacheCounterStore`와 `CachedResolver`에 모든 프로세스가 공유하는 저장소를 제공합니다. [다중 서버 운영](several-servers.md)을 참고하세요.
- `AlertSender`는 직접 만드는 알림 채널입니다. [알림](alerts.md#other-channels)을 참고하세요.
- `EdgeBlocklist`는 직접 만드는 엣지 방화벽입니다. 내장 공급자와 나란히 이름으로 `EdgeSync`에 전달하세요.
- `AppRoutes`는 라우터가 제공하는 경로를 스캐너 프로브에 알려 줍니다. [스캐너 프로브](scanner-probes.md#a-route-of-your-app-always-wins)를 참고하세요.

## 참고 {#see-also}

- [동작 방식](how-it-works.md): 직접 만든 스테이지가 합류하는 파이프라인.
- [규칙 컴포넌트](rule-components.md): 스테이지 설명이 활용되는 순서 검사, 그리고 데이터로 만드는 스테이지.
