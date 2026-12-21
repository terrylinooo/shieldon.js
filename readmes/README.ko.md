<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <strong>한국어</strong> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

JavaScript / TypeScript(Node.js)용 웹 애플리케이션 방화벽으로,
[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core의 포팅 버전입니다.

Shieldon은 애플리케이션이 요청을 처리하기 전에 모든 요청을 먼저 검사합니다. 원하지 않는 IP 주소와 크롤러를 거부하고, DNS 조회를 통해 검색 엔진을 검증하며, 각 클라이언트의 요청 속도와 비정상적인 탐색 패턴을 집계해 스크립트로 보이는 대상에게 CAPTCHA를 표시합니다. 이를 통과한 방문자는 계속 탐색할 수 있고, 지속적으로 공격을 가하는 스크립트는 영구 차단할 수 있으며, 영구 차단은 엣지 방화벽으로 푸시할 수 있습니다.

순수 Node.js에서 동작합니다. `node:http`용 요청 리스너와 connect / Express 미들웨어를 제공하며, Fastify, Koa, Hono, NestJS, Next.js용 예제도 함께 제공합니다. 런타임 의존성이 없고(`node:` 내장 모듈만 사용), 엄격한 TypeScript로 작성되어 타입 선언이 함께 배포됩니다. 또한 PHP 패키지의 탐지 로직, 기본값, 데이터 형식, 데이터베이스 스키마를 그대로 유지하므로 PHP 애플리케이션과 Node.js 애플리케이션이 하나의 데이터베이스를 공유할 수 있습니다.

## 방어 방식

![Shieldon의 계층: 요청은 먼저 차단된 클라이언트를 걸러내는 엣지 차단 목록(Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF)을 지나고, 이어서 fail2ban을 실행하는 선택적 서버 계층을 거친 뒤, JavaScript / TypeScript(Node.js) 앱의 방화벽 미들웨어와 검사 파이프라인에 도달해 허용, 403 거부, CAPTCHA 챌린지 또는 503 대기열 판정을 받습니다. 만료되는 차단은 앱 안에 머물고, 영구 차단(격상에 의한 것으로 기본적으로 꺼져 있음)과 수동 차단은 엣지로 푸시되며 fail2ban용 로그에 기록됩니다.](../docs/images/layers.svg)

모든 요청은 앱 안에서 스테이지로 구성된 파이프라인을 거칩니다. 규칙은 요청의 모습을 보고, 필터는 클라이언트의 행동을 보고 판단합니다. 의심스러운 클라이언트는 CAPTCHA와 함께 임시 차단을 받고, 계속 시도하는 클라이언트는 영구 차단될 수 있습니다. 영구 차단은 엣지 방화벽으로 푸시할 수 있어 해당 클라이언트는 서버에 도달하기 전에 차단됩니다. 앞단에 엣지가 없는 단일 서버라면
[fail2ban](https://terrylinooo.github.io/shieldon.js/ko/guide/fail2ban.html)으로
서버 자체의 방화벽에서 차단할 수 있습니다.
[동작 방식](https://terrylinooo.github.io/shieldon.js/ko/guide/how-it-works.html)을 참고하세요.

## 기능

- **[규칙](https://terrylinooo.github.io/shieldon.js/ko/guide/how-it-works.html#rules)**:
  IP 허용 및 거부 목록, 저장된 차단, 사용자 에이전트, 헤더, 역방향 DNS.
- **[신뢰할 수 있는 크롤러](https://terrylinooo.github.io/shieldon.js/ko/guide/how-it-works.html#rules)**:
  Google, Bing 등을 DNS로 검증하고, 사칭하는 크롤러는 거부합니다.
- **[행동 필터](https://terrylinooo.github.io/shieldon.js/ko/guide/how-it-works.html#filters)**:
  요청 빈도, JavaScript 쿠키, 리퍼러, 클라이언트별 세션 수, 동시 접속 방문자 수.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/ko/guide/captcha.html)**:
  서드파티 없이 동작하는 이미지, 작업 증명(proof of work), 슬라이더 퍼즐, 또는
  reCAPTCHA와 Turnstile.
- **[허니팟](https://terrylinooo.github.io/shieldon.js/ko/guide/honeypot.html)**:
  JavaScript에 숨겨진 미끼 URL을 요청하는 스캐너를 차단합니다.
- **[스캐너 프로브](https://terrylinooo.github.io/shieldon.js/ko/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` 등 스캐너가 시도하는 경로를 거부하고,
  계속 시도하는 스캐너는 차단합니다.
- **[규칙 컴포넌트](https://terrylinooo.github.io/shieldon.js/ko/guide/rule-components.html)**:
  파이프라인의 순서 검사, 그리고 코드 없이 데이터로 만드는 스테이지.
- **[엣지 방화벽](https://terrylinooo.github.io/shieldon.js/ko/guide/edge-firewalls.html)**:
  영구 차단을 Cloudflare, AWS WAF, Google Cloud Armor 또는
  Azure WAF로 푸시합니다.
- **[알림](https://terrylinooo.github.io/shieldon.js/ko/guide/alerts.html)**:
  Slack, Discord, Telegram 알림과 폭주 방지.
- **[런타임 설정과 액션](https://terrylinooo.github.io/shieldon.js/ko/guide/configuration.html#run-time-settings)**:
  배포 없이 주소를 차단·허용·차단 해제하고 제한값을 변경합니다.
- **[저장소](https://terrylinooo.github.io/shieldon.js/ko/guide/storage.html)**:
  SQLite 내장, 사용 중인 드라이버 위에 몇 줄만 추가하면 MySQL과 PostgreSQL,
  카운터에는 어떤 캐시든 사용 가능.
- **[다중 서버 운영](https://terrylinooo.github.io/shieldon.js/ko/guide/several-servers.html)**:
  공유 저장소, 하나의 예약 동기화, 프로세스별 상태 없음.

## 요구 사항

- Node.js 22.13 이상(ESM 전용).
- 런타임 의존성 없음.
- 규칙용 저장소: `node:sqlite`를 통한 SQLite, 또는 사용 중인 드라이버를 통한 MySQL, MariaDB,
  PostgreSQL. 그리고 모든 프로세스가 공유하는 카운터 저장소.

자세한 내용은
[설치](https://terrylinooo.github.io/shieldon.js/ko/guide/installation.html#requirements)를
참고하세요.

## 빠른 시작

패키지를 설치합니다:

```sh
npm install shieldon
```

`node:http` 서버 앞에 방화벽을 둡니다. 여기서는 `node:sqlite`를 통한 SQLite 저장소를 사용합니다. MySQL, PostgreSQL, 캐시는
[저장소](https://terrylinooo.github.io/shieldon.js/ko/guide/storage.html)를
참고하세요.

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

방화벽이 통과시킨 요청은 리스너에 도달합니다. 차단된 요청은 403 페이지(챌린지 대상이면 CAPTCHA 포함)나 503 대기열 페이지를 받고, 클라이언트가 JSON을 요청하면 JSON을 받습니다. CAPTCHA를 푼 방문자는 원래 요청한 페이지로 돌아갑니다.

Express나 connect에서는 대신 미들웨어를 라우트보다 앞에 등록합니다:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

CDN이나 로드 밸런서 뒤에서는 먼저 방화벽에 이를 알려 주세요
(`visitors: new VisitorFactory({ trustedProxies: [...] })` 또는
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`). 그렇지 않으면 모든 방문자가 프록시의 주소로 보여 프록시 자체가 차단됩니다.
[설치](https://terrylinooo.github.io/shieldon.js/ko/guide/installation.html#behind-a-cdn-or-a-load-balancer)를
참고하세요. 정리 작업(`PruneExpired`, `counters.prune()`)은 서버 한 대에서 예약 실행하세요.

[설치](https://terrylinooo.github.io/shieldon.js/ko/guide/installation.html)에서
각 단계를 자세히 다루고,
[프레임워크](https://terrylinooo.github.io/shieldon.js/ko/guide/frameworks.html)에서
Express, Fastify, Koa, Hono, NestJS, Next.js 사용법을 보여 줍니다.

## 문서

[문서 색인](https://terrylinooo.github.io/shieldon.js/ko/guide/)에서
각 문서를 소개합니다.

- **시작하기:** [설치](https://terrylinooo.github.io/shieldon.js/ko/guide/installation.html),
  [동작 방식](https://terrylinooo.github.io/shieldon.js/ko/guide/how-it-works.html),
  [설정](https://terrylinooo.github.io/shieldon.js/ko/guide/configuration.html),
  [미들웨어](https://terrylinooo.github.io/shieldon.js/ko/guide/middleware.html),
  [프레임워크](https://terrylinooo.github.io/shieldon.js/ko/guide/frameworks.html).
- **보안 기능:** [규칙 컴포넌트](https://terrylinooo.github.io/shieldon.js/ko/guide/rule-components.html),
  [허니팟](https://terrylinooo.github.io/shieldon.js/ko/guide/honeypot.html),
  [스캐너 프로브](https://terrylinooo.github.io/shieldon.js/ko/guide/scanner-probes.html),
  [다른 사이트를 위해 보낸 요청 차단](https://terrylinooo.github.io/shieldon.js/ko/guide/cross-site-bans.html),
  [JavaScript 쿠키](https://terrylinooo.github.io/shieldon.js/ko/guide/javascript-cookie.html),
  [CAPTCHA 드라이버](https://terrylinooo.github.io/shieldon.js/ko/guide/captcha.html).
- **운영:** [저장소](https://terrylinooo.github.io/shieldon.js/ko/guide/storage.html),
  [알림](https://terrylinooo.github.io/shieldon.js/ko/guide/alerts.html),
  [엣지 방화벽](https://terrylinooo.github.io/shieldon.js/ko/guide/edge-firewalls.html),
  [fail2ban으로 서버에서 차단하기](https://terrylinooo.github.io/shieldon.js/ko/guide/fail2ban.html),
  [다중 서버 운영](https://terrylinooo.github.io/shieldon.js/ko/guide/several-servers.html),
  [알려진 제한 사항](https://terrylinooo.github.io/shieldon.js/ko/guide/known-limitations.html).
- **내장 스테이지 그 이상:** [확장하기](https://terrylinooo.github.io/shieldon.js/ko/guide/extending.html).

[PORTING.md](../PORTING.md)는 모든 PHP 파일을 대응하는 TypeScript 파일과
연결하고, PHP와 의도적으로 다르게 만든 부분을 모두 나열합니다.
[CHANGELOG.md](../CHANGELOG.md)에는 릴리스별 변경 사항이 정리되어 있습니다.

## 다른 언어 버전

- [PHP](https://github.com/terrylinooo/shieldon): 원본이며, 최고 수준의
  Laravel 통합과 관리자 패널을 제공합니다
  ([문서](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## 개발

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

문서 사이트는 `docs/`에 있습니다. 그 안에서 `npm run docs:dev`를 실행하면
사이트를 띄울 수 있고, `npm run docs:check -- <code>`로 번역을 검사할 수 있습니다.

## 제작자

**Terry Lin** 제작 — [terryl.in](https://terryl.in) · [Blog (한국어)](https://terryl.in/ko/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com/ko/)

## 라이선스

MIT, [LICENSE](../LICENSE)를 참고하세요.
