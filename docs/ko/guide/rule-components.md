# 규칙 컴포넌트

[전체 문서](README.md)

PHP 패키지에서는 관리자 패널의 Rule components 페이지가 검사 스테이지의 순서를 정하고, 스테이지를 켜고 끄며, 모든 순서를 저장하기 전에 검사하고, 코드 없이 새 컴포넌트를 만들고, 파이프라인에 요청을 시험해 봅니다. 패널은 포팅되지 않았지만, 그 뒤에 있는 모든 기능은 포팅되었습니다. 이 페이지는 스테이지 ID, 순서 검사, 데이터로 만드는 컴포넌트, 요청 시험, 그리고 순서를 런타임 설정으로 저장하는 방법을 다룹니다. 스테이지 자체에 대해서는 [동작 방식](how-it-works.md)을 참고하세요.

## 스테이지 ID {#stage-ids}

자신을 설명하는 모든 스테이지(`static describe()`, [확장하기](extending.md#describing-your-stage) 참고)에는 ID, 종류(rule, filter 또는 custom), 내릴 수 있는 판정, 그리고 요청당 비용(메모리 내 확인, 저장소 조회 1회, 카운터 쓰기 또는 DNS 조회)이 있습니다. 내장 ID는 `ip`, `rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`, `rdns`, `frequency`, `cookie`, `referer`, `multi_session`, `session_limit`이며, 컴포넌트의 ID는 `component:<id>`입니다.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## 순서 검사 {#the-order-check}

`OrderJudge`는 순서를 검사하고 발견한 항목을 나열합니다. 각 항목은 `OrderFinding`이며 `problem`, 문제가 있는 스테이지 `stage`, 관련된 다른 스테이지 `other`를 가지고, `isError()`로 오류인지 경고인지 알 수 있습니다. 파이프라인의 순서는 테스트나 시작 시점에 검사하세요. `PipelineLayout`은 스테이지들을 순서대로 담고, 각 스테이지는 켜져 있거나 꺼져 있습니다.

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

일부 규칙은 스테이지가 스스로 선언한 동작에 따라 모든 스테이지에 적용됩니다.

| 검사 결과                                                                         | 유형                                                         | 이유                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 허용할 수 있는 스테이지가 필터 아래에서 실행됨                                    | Shieldon 기본 스테이지는 오류, 컴포넌트나 앱 스테이지는 경고 | 그 스테이지가 통과시키는 방문자도 먼저 카운트되고, 챌린지를 받을 수도 있습니다. 컴포넌트라면 의도한 설정일 수 있습니다(모두 카운트한 뒤 API는 쿠키 검사를 통과시키는 경우). |
| (필터가 아니면서 허용할 수 없는) 거부 또는 챌린지 스테이지가 필터 아래에서 실행됨 | 경고                                                         | 요청이 먼저 카운트되어 필터가 대신 챌린지하거나 차단할 수 있습니다.                                                                                                         |
| 허용할 수 없는 DNS 조회 스테이지가 비용이 더 적은 거부 스테이지보다 앞에서 실행됨 | 경고                                                         | 비용이 적은 스테이지가 거부했을 요청에도 DNS 조회 비용이 듭니다.                                                                                                            |
| 모든 스테이지가 꺼져 있음                                                         | 경고                                                         | 모든 요청이 통과됩니다.                                                                                                                                                     |

다른 규칙들은 ID를 기준으로, Shieldon 기본 스테이지에 대해 관리자가 기대하는 동작을 지켜 줍니다.

| 검사 결과                                                                                                                                    | 유형                                                        | 이유                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| 저장된 규칙(`rule_list`)이 IP 규칙과 허용할 수 있는 스테이지(다음 행)를 제외한 차단 스테이지(필터 제외)보다 아래에서 실행됨                  | 오류                                                        | `AllowIp`로 허용한 주소도 여전히 차단될 수 있습니다.                        |
| IP 규칙 외에 허용할 수 있는 스테이지가 저장된 규칙보다 위에서 실행됨                                                                         | 신뢰할 수 있는 크롤러는 오류, 컴포넌트나 앱 스테이지는 경고 | 이 스테이지가 통과시키는 대상은 수동 차단과 임시 차단을 건너뜁니다.         |
| IP 규칙(`ip`)이 저장된 규칙을 제외한 차단 스테이지보다 아래에서 실행됨                                                                       | 오류                                                        | IP 허용 목록이 더 이상 우선하지 않습니다.                                   |
| 저장된 규칙이 IP 규칙보다 위에서 실행됨                                                                                                      | 경고                                                        | 차단이 IP 허용 목록보다 우선합니다.                                         |
| 허용할 수 있는 컴포넌트나 앱 스테이지가 IP 규칙보다 위에서 실행됨                                                                            | 경고                                                        | 이 스테이지가 통과시키는 대상은 IP 거부 목록을 건너뜁니다.                  |
| IP 규칙, 저장된 규칙, 차단을 요청하는 스테이지를 제외하고, 허용할 수 없는 차단 스테이지(필터 제외)가 신뢰할 수 있는 크롤러보다 위에서 실행됨 | 경고                                                        | 이 스테이지에 걸리는 실제 검색 엔진이 검증되기도 전에 차단됩니다.           |
| 차단을 요청하는 스테이지(허니팟, 스캐너 프로브)가 IP 규칙과 저장된 규칙을 제외한 허용 가능 스테이지보다 위에서 실행됨                        | 경고                                                        | 그 스테이지가 통과시켰을 대상(예: 신뢰할 수 있는 크롤러)이 대신 차단됩니다. |
| 동시 접속자 제한이 그 위에 빈도 필터 없이 실행됨                                                                                             | 경고                                                        | 쿠키를 버리는 봇이 매 요청마다 자리를 하나씩 차지합니다.                    |
| 임시 차단이 켜져 있는데 저장된 규칙이 꺼져 있음                                                                                              | 경고                                                        | 차단은 저장되지만 이를 적용하는 스테이지가 없습니다.                        |

따라서 Shieldon이 제공하는 기본 순서처럼 [허니팟](honeypot.md#where-it-sits-in-the-order)과 [스캐너 프로브](scanner-probes.md#hits-that-do-not-ban)는 IP 규칙, 저장된 규칙, 신뢰할 수 있는 크롤러보다 아래에 두세요. `orderProblemNeedsConfirmation(problem)`은 방화벽을 느슨하게 만드는 검사 결과(모든 스테이지가 꺼짐, 임시 차단이 켜진 상태에서 저장된 규칙이 꺼짐, 허용할 수 있는 컴포넌트나 앱 스테이지가 저장된 규칙 또는 IP 규칙보다 위에 놓임)를 알려 줍니다. 직접 만든 관리 화면에서 이런 순서를 저장하기 전에 비밀번호를 다시 묻는 데 활용할 수 있습니다.

## 데이터로 만드는 컴포넌트 {#components-built-from-data}

컴포넌트는 코드가 아닌 데이터로 만드는 스테이지입니다. 이름, 용도, 1~20개의 조건, 요청이 조건을 모두 충족해야 하는지 하나만 충족하면 되는지, 그리고 그 요청을 허용, 거부, 챌린지 중 무엇으로 처리할지로 구성됩니다. 조건은 경로, 메서드, 헤더(전송됨, 일치, 포함), 사용자 에이전트(포함, 일치) 또는 주소(IPv4나 IPv6 범위 안에 있음)를 읽으며, 부정(negate)할 수도 있습니다. 컴포넌트는 직접 관리하는 저장소에 보관하고(형식은 PHP 패키지의 `shieldon_components` 테이블과 같습니다), 각각을 `ComponentStage`로 실행하세요.

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

데이터가 맞지 않으면 `Component.fromArray()`는 문제가 있는 필드(`conditions.2.value`)를 명시한 `InvalidComponentError`를 던집니다. 따라서 직접 손으로 수정한 행이 조용히 더 약한 규칙이 되는 일은 없습니다. 컴포넌트가 차단한 요청의 사유는 `custom_rule`이며, 컴포넌트 이름이 상세 정보로 붙습니다.

### 경로 일치 방식 {#how-a-path-is-matched}

- 요청 경로는 한 번 디코딩된 뒤 두 가지 방식으로 읽힙니다. 하나는 라우터가 일치시키는 방식(`visitor.routerPath`: 끝의 `/`는 제거하고, 앞쪽의 `//`, `.`, `..`, 인코딩된 `/`는 유지)이고, 다른 하나는 정규화된 방식(`visitor.normalizedPath`: 이들을 접어서 정리)입니다. 따라서 `/%61dmin`과 `/admin/`은 어느 쪽으로든 `/admin`이지만, `/x/../admin`, `//admin`, `/admin%2F`는 라우터에게는 다른 경로이고 정규화하면 `/admin`입니다. "시작함(starts with)"은 빈 세그먼트를 경로 하위로 보지 않으므로 `/webhooks//x`는 `/webhooks` 아래에 있지 않습니다.
- 거부하거나 챌린지하는 컴포넌트는 두 가지 읽기 중 어느 한쪽에서라도 조건이 성립하면 일치합니다. 따라서 `/x/../admin`도 `/admin`에 대한 거부에 여전히 막힙니다. 허용하는 컴포넌트는 두 가지 읽기 모두에서 조건이 성립할 때만 일치하므로, `/x/../webhooks`나 `/webhooks/../admin`이 `/webhooks`용으로 작성된 허용 규칙을 빌려 쓸 수 없습니다. 부정된 경로 조건도 같은 규칙을 따릅니다. "POST이면서 `/api`가 아님"에 대한 거부는 `POST /login/../api`를 차단합니다.
- 조건의 경로는 정규화된 형태로 작성합니다(`%` 이스케이프, `//`, `.`, `..`, 끝의 `/`는 거부됩니다).
- "일치(is)"는 경로 전체를 비교하고, "시작함(starts with)"은 세그먼트 단위로 끊기므로 `/webhooks`는 `/webhooks`와 `/webhooks/github`에는 일치하지만 `/webhooksevil`에는 일치하지 않습니다. 패턴의 `*`는 `/`를 포함한 임의의 문자열을 뜻합니다.
- 메서드 `GET`은 `HEAD`에도 일치합니다.

정규 표현식을 사용하지 않으므로 조건 때문에 처리가 느려질 수 없으며, 패턴에는 `*`를 최대 8개까지 쓸 수 있습니다. 컴포넌트는 쿼리 문자열이나 본문을 읽을 수 없습니다(`Visitor`는 둘 다 가지고 있지 않습니다). 조건으로 표현할 수 없는 것은 [직접 만든 스테이지](extending.md#your-own-stage)로 작성하세요.

## 요청 시험하기 {#try-a-request}

`PipelineTrial`은 샘플 요청을 레이아웃에 통과시켜, 어느 스테이지가 어떤 이유로 판정을 내리는지 알려 줍니다. 메모리 안에서 확인하는 스테이지(IP, 사용자 에이전트, 헤더 규칙, 컴포넌트, 그리고 스스로 그렇다고 선언한 앱 스테이지)만 실행됩니다. 저장된 규칙, 신뢰할 수 있는 크롤러, 역방향 DNS 규칙, 허니팟, 프로브, 필터는 건너뛰므로 시험은 아무것도 카운트하거나 저장하거나 조회하지 않습니다. 항목(entry)의 스테이지를 만드는 함수를 전달하세요.

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

`result.steps`는 모든 스테이지와 그 결과(`passed`, `decided`, `skipped`, `off`, `not_reached`)를 나열합니다.

## 순서 저장하기 {#storing-an-order}

관리자가 배포 없이 순서를 바꿀 수 있게 하려면, 구성된 순서 위에 런타임 설정으로 저장하세요. `ArrangePipeline`은 새 순서를 검사해 오류가 있으면 거부하고(검사 결과를 담은 `PipelineRefusedError`), 그렇지 않으면 구성과 다른 부분만(`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`) `UpdateSettings`를 통해 저장합니다.

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

각 서버에서는 저장된 설정을 네 번째 인수로 넘겨 레이아웃을 만들고(`PipelineLayout.arrange(configured, builtins, components, { order, enabled, disabled })`), `layout.enabled()`로 파이프라인을 구성하세요. `SettingsUpdated`가 설정이 바뀌었다고 알릴 때마다 다시 구성합니다. 꺼진 스테이지는 생성되지 않으므로 그 생성자에는 비용이 들지 않습니다.

## 참고 {#see-also}

- [동작 방식](how-it-works.md): 스테이지와 그 판정.
- [확장하기](extending.md): 순서 검사에 스스로를 설명하는, 직접 만든 스테이지.
- [설정](configuration.md#run-time-settings): 순서가 저장되는 설정.
