# 미들웨어

[전체 문서](README.md)

Shieldon에는 Node.js 외에 아무것도 필요하지 않습니다. 스테이지, 저장소, `Firewall`을 직접 생성하고([설치](installation.md)), 미들웨어로 서버 앞에 둡니다. 이 페이지는 미들웨어의 세 가지 형태, 모든 옵션, 차단된 요청과 챌린지 폼을 미들웨어가 어떻게 처리하는지, 저장소에 장애가 났을 때 일어나는 일, 그리고 판정에 직접 응답하는 방법을 다룹니다. Express, Fastify, Koa 등은 [프레임워크](frameworks.md)를 참고하세요.

## 세 가지 형태 {#three-forms}

- `shieldonHandler(options, listener)`는 `node:http` 요청 리스너를 감쌉니다.
- `shieldonMiddleware(options)`는 같은 기능을 connect / Express 미들웨어(`(req, res, next)`)로 제공합니다.
- `new Shield(options).handle(req, res)`는 위 두 형태가 호출하는 것으로, Node의 `req`와 `res`를 넘겨주는 모든 프레임워크에서 쓸 수 있습니다. 요청에 직접 응답했으면 `true`로, 요청이 애플리케이션으로 넘어가면 `false`로 resolve됩니다.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## 옵션 {#options}

| 옵션             | 기본값                          | 하는 일                                                                                                                                                                                                                         |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (필수)                          | 모든 요청을 검사하는 `Firewall`.                                                                                                                                                                                                |
| `visitors`       | `new VisitorFactory()`          | `Visitor`를 생성합니다: 신뢰할 수 있는 프록시, 또는 `VisitorFactory.forEdge()`.                                                                                                                                                 |
| `captcha`        | 없음                            | 챌린지를 받은 방문자가 푸는 CAPTCHA. `resolve`와 함께 지정하거나 둘 다 생략하세요(하나만 지정하면 예외 발생). 둘 다 없으면 챌린지를 받은 방문자는 차단이 끝날 때까지 거부 페이지를 받습니다.                                    |
| `resolve`        | 없음                            | `ResolveChallenge`: 답을 검사하고, 임시 차단을 해제하고, 카운트를 초기화합니다.                                                                                                                                                 |
| `challengePath`  | `'/shieldon/challenge'`         | 챌린지 폼이 전송되는 경로. 미들웨어가 그곳으로 오는 POST에 직접 응답합니다.                                                                                                                                                     |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | 한 클라이언트(IPv4 주소 하나 또는 IPv6 /64; 비트 수는 `ipv6Prefix`로 설정)가 시간 창마다 보낼 수 있는 챌린지 POST 수로, PHP 패키지의 `throttle:10,1`과 같습니다. 넘으면 Retry-After와 함께 429를 받습니다. `null`이면 꺼집니다. |
| `counters`       | 프로세스 내부 저장소            | 챌린지 제한을 카운트하는 `CounterStore`. 앱이 여러 프로세스로 실행되면 공유 저장소(`SqlCounterStore` 등)를 전달하세요.                                                                                                          |
| `clock`          | `new SystemClock()`             | 챌린지 제한의 시계.                                                                                                                                                                                                             |
| `sessionId`      | 없음                            | `(req) => string \| null`: 세션 필터용 방문자 세션.                                                                                                                                                                             |
| `locale`         | `'en'`                          | 페이지와 CAPTCHA의 언어(값 또는 `(req, res) => value`). 아랍어, 히브리어, 페르시아어 등에는 `dir="rtl"`도 설정합니다.                                                                                                           |
| `nonce`          | 없음                            | 페이지의 Content-Security-Policy nonce(값 또는 함수). 페이지의 `<style>`과 CAPTCHA 스크립트에 붙습니다.                                                                                                                         |
| `texts`          | 영어                            | `PAGE_TEXTS`의 키로 지정하는 번역된 페이지 문구(값 또는 함수).                                                                                                                                                                  |
| `captchaTexts`   | 영어                            | 번역된 CAPTCHA 문구(`image.label`, `pow.working` 등; `FormOptions` 참고).                                                                                                                                                       |
| `contactUrl`     | 없음                            | 차단이 실수라고 생각하는 방문자를 위한 링크: http(s) 또는 mailto URL이나 경로. 그 외의 값은 예외를 던집니다.                                                                                                                    |
| `showReason`     | `false`                         | 페이지와 JSON에 사유 코드(`minutely_limit` 등)를 표시합니다.                                                                                                                                                                    |
| `maxBodyBytes`   | `65536`                         | 읽을 수 있는 챌린지 폼의 최대 크기. 더 크면 413을 받습니다.                                                                                                                                                                     |
| `skip`           | 없음                            | `(req) => boolean`: 헬스 체크처럼 방화벽이 건드리지 않을 요청.                                                                                                                                                                  |
| `onError`        | 단순 500                        | `shieldonHandler` 전용: 방화벽이나 저장소에 장애가 났을 때 할 일. `shieldonMiddleware`는 대신 `next(error)`를 호출합니다.                                                                                                       |

## 미들웨어가 하는 일 {#what-the-middleware-does}

- **방화벽은 실패 시 닫힘(fail closed) 방식입니다.** 저장소에 장애가 나도 요청은 검사 없이 통과하지 않습니다. `shieldonHandler`는 500으로 응답하고(오류의 이름과 메시지를 표준 오류에 기록하며, 비밀 값은 절대 기록하지 않습니다), connect 미들웨어는 오류를 `next(error)`에 넘기며, `Shield.handle()`은 아무것도 보내기 전에 reject됩니다.
- **챌린지 폼**은 요청했던 페이지를 담은 숨은 `return` 필드와 함께 `challengePath`로 전송됩니다. 사이트 밖으로 나갈 수 있는 값(`//host`, 스킴, 백슬래시)은 `/`로 바꿔 돌려보내므로, 이 폼은 오픈 리디렉트가 되지 않습니다. CAPTCHA를 풀면 그 페이지로 303 응답을 보내고(JSON 클라이언트에는 `{"passed": true, "redirect": ...}`), 틀리면 422와 새 CAPTCHA로 페이지를 다시 보여 주며, 영구 차단된 방문자는 CAPTCHA 검사 없이 거부 페이지를 받습니다. 폼은 요청 본문(`application/x-www-form-urlencoded`)에서 읽으며, 본문 파서가 먼저 실행되었다면 `req.body`에서 읽습니다.
- **챌린지 폼에는 속도 제한이 걸려 있습니다.** `challengePath`로 오는 모든 POST는 CAPTCHA 드라이버와 관계없이 클라이언트의 `challengeLimit`(기본값 분당 10회, PHP 패키지의 `throttle:10,1`과 같음)에 카운트됩니다. 이 제한이 없으면 스크립트로 된 풀이기가 CAPTCHA를 풀고, 카운트가 초기화된 채 다시 들어와 같은 일을 반복할 수 있으며, reCAPTCHA와 Turnstile 드라이버는 POST마다 Google이나 Cloudflare를 호출하게 됩니다. 제한을 넘은 클라이언트는 Retry-After와 함께 429를 받고, 그 POST는 검사되지 않습니다. 제한은 켜 두세요. 여러 프로세스로 실행한다면 함께 카운트되도록 공유 `counters`를 전달하세요.
- **페이지는 절대 캐시되지 않으며**(`Cache-Control: no-store, private`), `Verdict.visibleContext()`, 즉 차단이 지속되는 시간과 대기열 위치만 표시합니다.
- **요청당 한 번.** 두 계층에서 미들웨어를 사용하더라도 요청은 방화벽을 한 번만 거칩니다.
- **CAPTCHA 스타일.** 스타일이 있는 드라이버(슬라이더 퍼즐)는 스타일이 페이지의 `<style>`에 자동으로 들어갑니다.
- **가장 먼저 실행하세요.** 라우트와 정적 파일보다 먼저, 모든 요청에 대해 실행해야 합니다. 스캐너 프로브와 허니팟은 자신에게 도달한 요청만 볼 수 있습니다.

## 판정 읽기 {#reading-the-verdict}

`verdictOf(req)`는 방화벽이 통과시킨 요청의 판정을 돌려줍니다. 예를 들어 이를 로그에 남기거나 신뢰할 수 있는 크롤러에 대해 작업을 건너뛸 때 쓸 수 있습니다. 방화벽이 검사하지 않은 요청이면 `undefined`입니다.

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## 판정에 직접 응답하기 {#answering-the-verdict-yourself}

페이지를 직접 만들려면 미들웨어를 쓰지 마세요. `VisitorFactory`로 `Visitor`를 생성하고, `Firewall`에 물은 뒤, 판정에 응답하면 됩니다.

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

챌린지를 받은 방문자에게는 폼이 필요합니다. `captcha.form(visitor, options)`는 폼의 필드를 돌려주고, `resolve.run(visitor, captcha, input)`은 전송된 답을 검사하고 임시 차단을 해제하며 카운트를 초기화합니다. 이 경로의 속도 제한은 직접 걸어야 합니다. 미들웨어를 쓰면 이 모든 일을 대신 처리해 줍니다.

## 참고 {#see-also}

- [프레임워크](frameworks.md).
- [동작 방식](how-it-works.md): 스테이지와 판정.
- [설정](configuration.md#pages-and-translations): 페이지 번역.
