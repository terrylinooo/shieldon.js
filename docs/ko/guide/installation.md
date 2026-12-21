# 설치

[전체 문서](README.md)

이 가이드는 Node.js 애플리케이션에 Shieldon을 설치하는 과정을 다룹니다. 패키지와 테이블, 방화벽과 미들웨어, 프록시 뒤에서의 클라이언트 주소, 그리고 예약 정리 작업을 설명합니다. 마지막으로 설정을 점검하는 방법과 Shieldon을 업데이트한 뒤 해야 할 일을 안내합니다. Express, Fastify, Koa 등 다른 프레임워크는 [프레임워크](frameworks.md)를 참고하세요.

## 요구 사항 {#requirements}

- Node.js 22.13 이상. 패키지는 ESM 전용이며 strict TypeScript로 작성되었고 타입 선언을 함께 제공합니다.
- 런타임 의존성이 없습니다. Shieldon은 `node:` 내장 모듈과 전역 `fetch`만 사용합니다.
- 저장된 규칙, 로그, 설정을 위한 저장소: `node:sqlite`(내장)를 통한 SQLite, 또는 이미 사용 중인 드라이버 위에 몇 줄만 작성하면 되는 MySQL, MariaDB, PostgreSQL. [저장소](storage.md)를 참고하세요.
- 필터의 카운트를 위해 모든 프로세스가 공유하는 카운터 저장소: SQL 저장소, 또는 모든 프로세스가 접근할 수 있는 캐시(단일 호스트에서는 `FileCache`, 여러 호스트에서는 Redis나 Memcached 위의 어댑터). 프로세스 내부 저장소는 프로세스마다 따로 카운트하므로, 요청을 여러 프로세스에 분산하는 클라이언트는 제한을 빠져나갑니다.
- 이미지, 작업 증명(proof-of-work), 슬라이더 CAPTCHA에는 아무것도 필요하지 않습니다(이미지 라이브러리 없이 그립니다). Google reCAPTCHA와 Cloudflare Turnstile에는 키가 필요합니다. [CAPTCHA 드라이버](captcha.md)를 참고하세요.

## 패키지 설치 {#install-the-package}

```sh
npm install shieldon
```

## 테이블 생성 {#create-the-tables}

SQL 저장소는 PHP 패키지의 PDO 저장소와 같은 테이블을 사용하므로, PHP 애플리케이션과 Node 애플리케이션이 하나의 데이터베이스를 공유할 수 있습니다. `SqlSchema`는 없는 것만 생성하고 나머지는 그대로 두므로, 배포할 때마다 실행하세요.

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

테이블 접두사는 `Database`의 두 번째 인수입니다(기본값 `shieldon_`).

> **방화벽이 요청을 받기 전에 테이블을 생성하세요.** 저장된 규칙은 매 요청마다 읽힙니다. 테이블이 존재하기 전이나 데이터베이스가 중단된 동안에는 미들웨어를 거치는 요청이 검사 없이 통과하는 대신 오류로 실패합니다. 즉, 방화벽은 실패 시 닫힘(fail closed) 방식으로 동작합니다.

## 서버 보호 {#protect-your-server}

시작할 때 스테이지, 저장소, `Firewall`을 한 번 생성하고, 미들웨어를 애플리케이션 앞에 두세요. 다음은 저장소를 SQLite에 둔 `node:http` 서버의 예입니다.

<!-- test/plain-node-setup.test.ts runs this wiring. -->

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
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

방화벽이 통과시킨 요청은 리스너에 도달합니다. 차단된 요청은 403 페이지(챌린지 대상이면 CAPTCHA 포함)나 503 대기열 페이지를 받으며, 클라이언트가 JSON을 요청하면 JSON을 받습니다. CAPTCHA 폼은 `/shieldon/challenge`로 전송되며, 이를 푼 방문자는 원래 요청했던 페이지로 돌아갑니다.

- Express나 connect에서는 같은 옵션으로 `shieldonMiddleware()`를 라우트보다 먼저 사용하세요. [프레임워크](frameworks.md)를 참고하세요.
- [미들웨어](middleware.md)에는 세션 필터용 세션 ID, 페이지 언어, Content-Security-Policy nonce 등 모든 옵션이 나열되어 있습니다.
- 필요한 스테이지를 추가하세요. [허니팟](honeypot.md), [스캐너 프로브](scanner-probes.md), 신뢰할 수 있는 크롤러, 그리고 [동작 방식](how-it-works.md)에 있는 그 밖의 규칙과 필터가 있습니다. 실행될 순서대로 `InspectionPipeline`에 전달하세요.
- 방화벽은 라우트와 정적 파일보다 먼저, 모든 요청에 대해 실행하세요. 스캐너 프로브와 허니팟은 자신에게 도달한 요청만 볼 수 있습니다.

## CDN 또는 로드 밸런서 뒤에서 {#behind-a-cdn-or-a-load-balancer}

CDN이나 로드 밸런서 뒤에서는 연결이 방문자가 아니라 프록시에서 옵니다. Shieldon에 이를 알려 주기 전까지는 모든 방문자가 프록시의 주소를 갖게 됩니다. 모두가 같은 카운터를 공유하고, 몇 분만 붐벼도 모든 사람에게 챌린지가 표시되며, 차단은 프록시에, 즉 모든 방문자에게 걸립니다. 실제 트래픽 앞에 미들웨어를 두기 전에 다음을 설정하세요.

- **엣지 뒤에서**(Cloudflare, Amazon CloudFront, Google의 로드 밸런서, Azure Front Door)는 해당 엣지에 맞게 방문자를 생성하세요.

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  그러면 Shieldon은 연결이 엣지의 공개된 대역에서 올 때에만 엣지의 헤더에서 클라이언트 주소를 읽습니다. [엣지 뒤의 실제 클라이언트 IP](edge-firewalls.md#the-real-client-ip-behind-an-edge)를 참고하세요.

- **직접 운영하는 로드 밸런서나 리버스 프록시 뒤에서**는 그 주소를 나열하세요: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`. Shieldon은 `X-Forwarded-For`를 오른쪽부터 읽으며 이 주소들을 건너뜁니다. 그 앞에 엣지까지 있다면 [다중 서버 운영](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)를 참고하세요.

이 팩토리를 미들웨어에 `visitors`로 전달하세요. Shieldon은 클라이언트 IP를 직접 읽으므로, Express의 `trust proxy`나 이와 비슷한 프레임워크 설정은 읽지 않습니다.

## 정리 작업 예약 {#schedule-the-clean-up}

다음 작업은 요청 처리 중이 아니라 cron이나 스케줄러에서, 한 서버에서만 실행하세요.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## 설정 점검 {#check-the-setup}

서버와 같은 구성으로 스크립트에서 가상의 요청 하나를 방화벽에 보내, 저장소가 응답하는지와 파이프라인이 어떻게 판정하는지 확인하세요.

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

이 스크립트를 실행하면 실제 요청과 마찬가지로 해당 주소의 요청이 한 건 카운트됩니다.

## Shieldon 업데이트 후 {#after-updating-shieldon}

`npm update shieldon` 후에는 다음을 진행하세요.

1. 새 테이블과 컬럼을 위해 `new SqlSchema(db).create()`를 실행하세요(위에서 설명한 대로 배포할 때마다).
2. 변경 사항은 [CHANGELOG.md](../../../CHANGELOG.md)를 읽어 확인하세요.

## 참고 {#see-also}

- [동작 방식](how-it-works.md): 방화벽이 각 요청을 어떻게 처리하는지.
- [미들웨어](middleware.md): 미들웨어의 모든 옵션.
- [설정](configuration.md): 각 스테이지의 옵션.
