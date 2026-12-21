# 허니팟

[전체 문서](README.md)

스캐너는 사이트의 스크립트에서 API 엔드포인트를 추출해 요청해 봅니다. 허니팟은 스캐너가 찾아낼 미끼를 제공합니다. 즉, 결제, 주문, 계정 엔드포인트처럼 보이지만 실제 사람은 절대 요청하지 않는 미끼 URL을 빌드된 JavaScript 안에 숨겨 둡니다. 이 페이지는 미끼 URL이 요청되었을 때 일어나는 일, 차단 없이 거부만 되는 요청, 트랩을 설정하는 방법, 그리고 트랩이 계속 제대로 동작하게 유지하는 방법을 다룹니다.

![허니팟: TrapGenerator가 미끼 경로를 shieldon-honeypot.json에 쓰고, 빌드 과정에서 이 경로를 담은 미끼 코드가 빌드된 JavaScript에 들어갑니다. 미끼를 요청하는 스캐너는 거부되고 차단되는 반면, 브라우저가 다른 사이트를 위해 보낸 요청은 기본적으로 거부되지만 차단되지는 않습니다.](../../images/honeypot.svg)

## 트랩의 동작 {#what-a-trap-does}

어떤 메서드로든 트랩에 요청이 들어오면 거부되고, 해당 주소는 `banSeconds`(86,400, 즉 하루. `null`이면 영구 차단이며 [엣지 방화벽](edge-firewalls.md)으로도 푸시되고, 만료되는 차단은 앱 안에만 머뭅니다) 동안 차단됩니다. 판정 사유는 `honeypot`이며, 차단은 `honeypot_ban`으로 [알림](alerts.md)이 전송됩니다.

이 스테이지는 차단을 요청만 합니다. 차단을 저장하려면 `Firewall`에 `RequestedBans`를 전달하세요. 이것이 없으면 트랩 요청은 매번 거부될 뿐 그 이상은 아무 일도 일어나지 않습니다.

## 차단되지 않는 요청 {#hits-that-do-not-ban}

누구도 허니팟을 여러분의 방문자에게 악용하지 못하도록, 일부 요청은 차단 없이 거부만 됩니다.

- 사이트 자체 스크립트의 fetch가 아닌 브라우저 요청: `Sec-Fetch-Site`가 `same-origin`(또는 `none`), `Sec-Fetch-Dest`가 `empty`, `Sec-Fetch-Mode`가 `cors`(또는 `same-origin`)이면서 `Sec-Purpose`가 없는 요청만 차단됩니다. 다른 사이트에서 트랩을 가리키는 `<img>`, 트랩으로 이어지는 링크, 사용자가 게시한 HTML 안의 `<a ping>` 또는 `<link rel=prefetch>`는 누구도 차단하지 않습니다. 이러한 헤더가 전혀 없는 요청(스캐너, 스크립트, 명령줄 클라이언트)은 `Sec-Purpose`(프리페치 또는 프리렌더)를 보내지 않는 한 차단됩니다.

  헤더는 클라이언트가 스스로 보내는 값에 불과하므로, 매 요청마다 `Sec-Fetch-Site: cross-site`를 보내는 스캐너는 차단을 피할 수 있습니다. 트랩에 보낸 각 요청은 여전히 거부되지만, 사이트의 나머지 영역에 대해 그 주소가 차단되지는 않습니다. 그래도 차단하려면 `banCrossSite: true`를 전달하세요. 그러면 `Sec-Fetch-Site: cross-site` 또는 `same-site`라고 보낸 요청은 다른 헤더와 상관없이 차단됩니다. 대신 기본값이 막아 주던 공격이 가능해집니다. 즉, 방문자가 여는 어떤 페이지든 `<img>`에 트랩을 넣어 방문자를 차단시킬 수 있습니다. 트랩은 스크립트 안에 숨겨져 있으므로, 그런 페이지는 먼저 여러분의 번들을 읽어 트랩을 찾아내야 합니다. [다른 사이트를 위해 보낸 요청 차단](cross-site-bans.md)을 참고하세요.

- 내부 주소(루프백, 사설, CGNAT). `VisitorFactory`가 신뢰하지 않는 프록시 뒤에서는 모든 클라이언트가 프록시처럼 보이므로, 이를 차단하면 모든 사용자가 차단됩니다. 먼저 프록시를 신뢰하도록 설정하세요([설치](installation.md#behind-a-cdn-or-a-load-balancer) 참고).

## 설정 방법 {#setting-it-up}

1. 트랩 파일을 한 번 만들고 앱과 함께 보관합니다(커밋하거나, 서버에서 생성해 배포 간에 유지합니다).

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   이 코드는 `/api/v2/orders/8507519/refund`나 `/api/internal/invoices/9447806/pdf` 같은 경로를 PHP 패키지의 `shieldon-honeypot.json`과 같은 형식으로 기록합니다. 앱의 라우트가 응답하는 경로를 거르려면 `generate()`에 `allowed: (path) => boolean`을 전달하세요.

2. `HoneypotRule`을 파이프라인에서 IP 규칙과 저장된 규칙보다 아래에 두고, `Firewall`에 `RequestedBans`를 전달합니다.

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. 스캐너가 엔드포인트를 찾는 곳인 빌드된 스크립트에 트랩을 넣습니다. `(await traps.load())?.traps`가 트랩 목록을 돌려줍니다(파일이 없거나 사용할 수 없으면 `null`). 각 `Trap`에는 `path`와, 엔드포인트 이름처럼 보이는 `name`(`ordersRefund`)이 있습니다. 이를 프론트엔드가 부수 효과(side effect)를 위해 import하는 모듈에 써 넣어, 번들러가 그 모듈을 제거하지 않도록 하세요.

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   이 코드는 호출되지 않습니다. 아무것도 실행하지 않고 아무것도 요청하지 않습니다.

4. 배포한 뒤, 모든 요청을 메서드와 관계없이 방화벽에 통과시키세요. 트랩은 여러분의 어떤 라우트에도 일치하지 않으므로, 미들웨어는 라우터의 404보다 먼저 실행되어야 합니다.

## 트랩 관리 {#managing-the-traps}

`await traps.problem()`은 트랩 파일을 사용할 수 없는 이유를 알려 주거나 `null`을 돌려주고, `await traps.exists()`는 파일이 있는지 알려 줍니다. 트랩을 교체하려면 새 파일을 쓰고, 프론트엔드를 다시 빌드한 뒤 둘을 함께 배포하세요. 이 스테이지는 새로 만들거나 수정한 트랩 파일을 다음 요청에서 읽습니다(요청마다 `stat()` 1회, 파일이 바뀌었을 때 파싱 1회). 트랩 파일이 없으면 이 스테이지는 모든 요청을 통과시킵니다.

파일은 평범한 JSON이므로 경로를 직접 수정할 수도 있습니다. 경로는 문자, 숫자, `.`, `_`, `~`, `-`로 이루어진 세그먼트 2~12개여야 합니다. 요청은 소문자로 비교되므로 `/API/V2/...`는 트랩 `/api/v2/...`와 같습니다.

## 순서상의 위치 {#where-it-sits-in-the-order}

`HoneypotRule`은 IP 규칙, 저장된 규칙, 신뢰할 수 있는 크롤러보다 아래에 두세요(그렇지 않으면 [순서 검사](rule-components.md#the-order-check)가 경고합니다). 허용된 주소와, 스크립트를 렌더링하고 찾아낸 URL을 따라갈 수도 있는 신뢰할 수 있는 크롤러는 이 스테이지를 건너뜁니다.

신뢰할 수 있는 크롤러 스테이지가 검증하지 못한(조회 예산을 다 썼거나 DNS가 실패한) 크롤러의 사용자 에이전트를 주장하는 클라이언트는, `crawlers`를 전달한 경우 최대 10분 동안만 차단됩니다. `crawlers`가 없거나 위쪽에 사칭자를 거부하는 신뢰할 수 있는 크롤러 스테이지가 없으면 그 주장을 확인하는 것이 없으므로 다른 클라이언트와 똑같이 차단됩니다. 이미 임시 차단 중인 방문자는 다른 페이지와 마찬가지로 트랩에서도 챌린지 페이지를 받습니다. 이 차단은 임시 차단 다음에 적용되기 때문입니다. 자체 모니터링 도구와 보안 스캐너는 사이트를 대상으로 실행하기 전에 먼저 허용해 두세요.

## 참고 {#see-also}

- [스캐너 프로브](scanner-probes.md): 방문자가 요청하지 않는 URL을 이유로 차단하는 또 다른 스테이지.
- [다른 사이트를 위해 보낸 요청 차단](cross-site-bans.md).
