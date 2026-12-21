# JavaScript 쿠키

[전체 문서](README.md)

`CookieFilter`는 JavaScript를 실행하지 않는 클라이언트에 챌린지를 보냅니다. 이 페이지에서는 필터를 켜는 방법, 쿠키를 설정하는 스크립트, 어떤 요청에 쿠키가 실리는지(AJAX, SPA, 다른 호스트, API 클라이언트), 그리고 이 필터가 막지 못하는 것을 설명합니다.

## 활성화하기 {#turning-it-on}

1. 필터를 다른 필터들과 함께 파이프라인에 넣습니다.

   ```ts
   import { CookieFilter } from 'shieldon';

   const cookieFilter = new CookieFilter(counters, clock); // { name: 'ssjd', value: '1', limit: 5, window: 3600 }

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // ... the other rules and filters
     cookieFilter,
   ]);
   ```

2. 렌더링하는 모든 페이지의 `<head>` 안에, 여러분의 스크립트보다 먼저 필터의 스크립트를 출력합니다.

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   이것은 쿠키를 30일 동안 설정하는 인라인 스크립트 하나입니다.

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

그러면 브라우저는 같은 호스트로 보내는 모든 요청(페이지에서 호출하는 `fetch`와 XHR 포함)에 이 쿠키를 함께 보내므로 요청이 통과됩니다. 쿠키가 없는 요청은 클라이언트별로 집계됩니다. 첫 방문에는 아직 쿠키가 없으므로 `window`초(1시간) 안에 `limit`회(5회)까지는 통과되고, 그다음 요청에서 챌린지가 발생하며, 그 클라이언트는 다른 챌린지 대상 방문자와 마찬가지로 차단됩니다.

## AJAX와 API {#ajax-and-apis}

중요한 것은 요청이 AJAX인지가 아니라 클라이언트가 스크립트를 실행했는지입니다.

| 요청                                                                   | 쿠키 포함 여부                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------- |
| 스크립트를 출력한 페이지에서 보낸 `fetch` / XHR                        | 예 (같은 호스트인 경우).                       |
| 서버가 HTML을 렌더링하지 않는, 같은 호스트의 SPA                       | 앱이 직접 쿠키를 설정한 경우에만(아래 참고).   |
| 다른 호스트의 프론트엔드(`app.example.com`에서 `api.example.com` 호출) | 아니요. 쿠키는 페이지의 호스트에만 설정됩니다. |
| curl, 모바일 앱, 웹훅, 다른 서버, API 클라이언트                       | 아니요.                                        |

쿠키가 없는 클라이언트는 `limit`회 요청 후 챌린지를 받습니다. JSON을 요청하는 클라이언트는 403 `{"message", "action": "challenge"}`를 받는데, API 클라이언트는 이를 풀 수 없습니다. 따라서 이런 클라이언트를 위한 라우트는 이 필터를 실행하는 방화벽에서 제외하세요. 미들웨어를 페이지에만 마운트하거나, API에는 이 필터를 뺀 파이프라인을 가진 두 번째 `Firewall`을 두면 됩니다. 미들웨어의 `skip` 옵션(`(req) => boolean`)을 사용하면 요청을 모든 스테이지에서 제외할 수 있습니다.

## 서버가 렌더링하지 않는 프론트엔드 {#a-front-end-your-server-does-not-render}

서버가 렌더링하지 않는 프론트엔드(정적 SPA)는 첫 요청 전에 필터의 `name`과 `value`로 같은 쿠키를 설정합니다.

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## 막지 못하는 것 {#what-it-does-not-stop}

이 쿠키에는 비밀 값이 없고, JavaScript가 쓰는 쿠키이므로 `HttpOnly`일 수도 없습니다. 쿠키를 직접 설정하는 봇은 통과합니다. 이 필터는 스크립트를 전혀 실행하지 않는 클라이언트만 걸러 낼 뿐이며, 빈도 필터는 여전히 모든 클라이언트를 집계합니다.

## 참고 {#see-also}

- [동작 방식](how-it-works.md#filters): 다른 필터들.
- [CAPTCHA 드라이버](captcha.md): 챌린지를 받은 클라이언트가 보게 되는 화면.
