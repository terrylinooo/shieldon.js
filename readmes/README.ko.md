<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`. `Shieldon.create()`를 쓴다면
"저장소 선택"의 `trustedProxies` 키). 그렇지 않으면 모든 방문자가 프록시의 주소로 보여 프록시 자체가 차단됩니다.
[설치](https://terrylinooo.github.io/shieldon.js/ko/guide/installation.html#behind-a-cdn-or-a-load-balancer)를
참고하세요. 정리 작업(`PruneExpired`, `counters.prune()`)은 서버 한 대에서 예약 실행하세요.

[설치](https://terrylinooo.github.io/shieldon.js/ko/guide/installation.html)에서
각 단계를 자세히 다루고,
[프레임워크](https://terrylinooo.github.io/shieldon.js/ko/guide/frameworks.html)에서
Express, Fastify, Koa, Hono, NestJS, Next.js 사용법을 보여 줍니다.

## 저장소 선택

무엇을 어디에 저장할지는 PHP 패키지의 `config/shieldon.php`처럼 설정으로 정합니다. `database` 하나에 모든 테이블(규칙, 로그, 설정, 엣지 상태, 그리고 패널의 계정, 2단계 인증 정책, 세션)을 두고, `counters`에는 필터의 카운트와 속도 제한을, `panel.sessions`에는 패널의 로그인을 둡니다. `Shieldon.create()`는 이 설정으로 모든 저장소를 만들고, 그 저장소가 필요한 Firewall과 미들웨어 구성 요소와 함께 돌려줍니다. 전역 상태는 없으며, 받은 것을 앱이 직접 마운트합니다. 설정이 다루지 않는 부분은 위의 예제처럼 각 저장소를 생성자로 만드는 방식을 그대로 쓰면 됩니다.

패키지가 `node:sqlite`로 여는 SQLite 파일:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

방화벽은 `ArrangedPipeline`인 `shieldon.pipeline`을 실행합니다. 설정한 `stages`, 거기서 빠진 Shieldon 자체 스테이지(꺼진 상태), 패널에서 만든 컴포넌트가 패널의 규칙 컴포넌트 페이지에 저장된 순서와 켜짐/꺼짐대로 놓입니다. 요청마다 저장된 설정을 읽고(컴포넌트가 켜져 있는 동안에는 컴포넌트 테이블도 읽습니다), 스테이지는 스테이지 자체나 켜진 컴포넌트가 바뀌었을 때만 다시 만들어집니다. 그래서 패널에서 한 변경은 이 프로세스에서 했든 같은 데이터베이스를 쓰는 다른 프로세스에서 했든 재시작 없이 다음 요청부터 적용됩니다. 컴포넌트도 데이터베이스에 저장됩니다(`migrate()`가 만드는 `components` 테이블, `SqlComponentRepository`). `driver: 'memory'`에서는 컴포넌트를 포함한 모든 것이 이 프로세스만의 것입니다. 꺼진 스테이지는 절대 만들어지지 않습니다. 임시 차단의 길이도 저장된 `bans.temporary_seconds`를 따릅니다(설정 페이지. `firewall({ banSeconds })`로 덮어쓸 수 있습니다). `stages`를 지정하지 않으면 PHP 패키지의 기본 목록(`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`, `frequency`)이 실행됩니다.

앱 자체의 스테이지는 그 id로 `stages`에 넣습니다. 인스턴스여도 되고, 스테이지가 켜져 있는 동안에만 호출되는 팩토리여도 됩니다. 정적 `describe()`가 있는 스테이지 클래스는 인스턴스를 만들지 않고도 이름, 판정, 비용을 패널에 알려 줍니다:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

같은 객체를 여전히 직접 만들 수도 있습니다. 직접 구성한 스테이지로 `InspectionPipeline`을 만들고, 이를 직접 만든 `Firewall`에 넣는 방식입니다. 이 경우 패널은 그 파이프라인을 보여 주기만 합니다(`panelOptions({ pipeline })`). 규칙 컴포넌트 페이지의 순서와 켜짐/꺼짐은 반영되지 않으며, 시스템 페이지가 이를 경고합니다. `panelOptions({ pipeline })`은 설정된 `components`, `traps`, `routes`를 패널에 넘겨 목록 표시와 시험 실행에 쓰게 합니다.

앱의 팩토리는 만들 대상의 설정과 배치를 받습니다. 패널의 시험 실행은 팩토리를 다시 호출하지 않고 방화벽이 만든 스테이지를 재사용합니다. Shieldon 자체 스테이지의 id(`ip`, `header` 등) 아래에 팩토리나 인스턴스를 두면 그 스테이지를 만드는 방식이 대체되며, 패널은 여전히 그것을 해당 id의 Shieldon 스테이지로 표시합니다.

MySQL, MariaDB, PostgreSQL은 앱 자체의 연결로 동작합니다. `mysql2`나 `pg` 위에 만드는 [저장소](https://terrylinooo.github.io/shieldon.js/ko/guide/storage.html#sql-stores)의 `SqlConnection` 어댑터를 씁니다(PostgreSQL은 `driver: 'pgsql'`):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

카운터와 패널의 세션은 Redis처럼 모든 프로세스가 공유하는 캐시에 둘 수 있고, 규칙은 데이터베이스에 남겨 둡니다(캐시는 데이터를 축출할 수 있기 때문입니다). `Cache`라면 무엇이든 되며, 앱이 쓰는 클라이언트 위에 몇 줄만 덧붙이면 됩니다.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

엣지 네트워크나 로드 밸런서 뒤에서는 `trustedProxies`로 방화벽과 패널에 한 번만 알려 주면 됩니다(PHP 패키지의 `shieldon.trusted_proxies`에 해당). `shieldon.visitors`, 즉 `middleware()`와 `panelOptions()`가 모두 넘겨주는 `VisitorFactory`는 프리셋이 공개한 IP 대역(`VisitorFactory.forEdge()`. `rangesDirectory`에 갱신된 대역이 있으면 그것을 사용)과 `proxies`를 신뢰하고, 클라이언트 주소를 엣지의 헤더에서 읽습니다. 패널의 엣지 페이지와 시스템 페이지는 이 프리셋을 보여 주므로 방화벽과 어긋나는 일이 없습니다:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

패널의 엣지 방화벽 페이지에서 설정한 엣지 방화벽(정적 설정의 `edge.*`, 또는 패널에서 저장한 값)은 `shieldon.runEdgeSync()`가 푸시합니다. 예약 작업에서 실행하세요. 이 메서드는 `edge.drivers`에 나열된 드라이버로 `SyncEdge`(`shieldon.syncEdge()`)를 만들고, 실행마다 결과를 엣지 페이지용으로 보관하며, "시험 실행" 스위치(`edge.dry_run`)를 따르고, `edge.skip_trusted_bots`가 켜져 있는 동안에는 신뢰할 수 있는 크롤러 스테이지가 검증한 크롤러를 엣지에서 제외합니다(엣지 차단 목록 페이지에 표시되는 대로입니다). "차단 또는 차단 해제 직후 동기화"(`edge.sync_on_change`)를 쓰려면 `shieldon.edgeSyncOnChange()`의 리스너를 방화벽과 액션(`BanIp`, `UnbanIp` 등)이 이벤트를 보내는 `EventDispatcher`에 넘기세요. 스위치가 켜져 있는 동안, 연달아 일어난 변경이 끝나고 몇 초 뒤에 이 프로세스에서 동기화를 한 번 실행합니다.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'`는 모든 것을 이 프로세스 안에 보관하므로 재시작하면 사라지고 프로세스 간에 공유되지도 않습니다. 테스트와 데모 전용입니다.

서버 한 대인가, 여러 대인가:

- `sqlite`는 호스트 한 대용입니다. 로컬 디스크의 파일 하나로, 그 호스트의 프로세스만 사용합니다(네트워크 공유에 두지 마세요).
- `mysql`과 `pgsql`은 연결하는 모든 서버가 공유합니다. 규칙, 차단, 로그, 계정, 그리고 기본적으로 카운터와 세션도 공유됩니다. 이들의 카운터(`SqlCounterStore`)는 원자적으로 세므로, 여러 서버에서 경쟁하는 요청이 있어도 카운트를 잃지 않습니다.
- `cache` 카운터와 세션은 그 캐시를 쓰는 모든 프로세스가 공유하지만, `CacheCounterStore`는 원자적이지 않습니다. 같은 순간의 두 요청이 한 번으로 셀 수 있습니다. 공유된 MySQL이나 PostgreSQL 데이터베이스에서는 `database` 카운터가 이미 공유되고 정확하므로, 캐시는 데이터베이스의 부하를 덜기 위한 것입니다.
- `memory` 카운터나 세션은 데이터베이스가 공유되더라도 프로세스별입니다. 각 프로세스가 따로 세고, 로그인은 로그인한 프로세스에서만 유지됩니다.

캐시 키는 `shieldon.`으로 시작합니다. Redis 하나를 두 앱이 쓴다면 각각 별도의 데이터베이스(`SELECT`)를 쓰거나, `prefix`를 지정한 `CacheCounterStore`와 `CacheSessionStore`를 직접 만들어야 합니다. `migrate()`는 모든 테이블을 만들며, 이 저장소들을 캐시에 두더라도 `counters`와 `panel_sessions` 테이블을 만듭니다(비어 있는 채로 남습니다). 허니팟의 `requestedBans`는 `firewall()`이 만들지 않습니다. `shieldon.stores.rules`로 만들어 그 옵션에 넘기세요.

| 키                                                                                             | 값                                                 | 기본값                                                    |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`               | 연결의 드라이버, `path`가 있으면 `sqlite`. 그 외에는 필수 |
| `database.path`                                                                                | SQLite 파일                                        | `sqlite`에서 필수(또는 `connection`)                      |
| `database.connection`                                                                          | 앱의 `SqlConnection`                               | `mysql`과 `pgsql`에서 필수                                |
| `database.prefix`                                                                              | 테이블 접두사                                      | `shieldon_`                                               |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                      | `database`(메모리 데이터베이스에서는 `memory`)            |
| `counters.cache`                                                                               | 앱의 `Cache`                                       | `cache`에서 필수                                          |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | 패널의 옵션                                        | `PanelOptions`와 같음. `secretKey`가 없으면 패널 없음     |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                      | `counters.driver`와 같음                                  |
| `panel.sessions.cache`                                                                         | 앱의 `Cache`                                       | `cache`에서 필수                                          |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google`(또는 `gcp`), `azure` | 없음: 연결의 주소가 클라이언트의 주소                     |
| `trustedProxies.proxies`                                                                       | 주소와 CIDR 대역                                   | 없음                                                      |
| `trustedProxies.rangesDirectory`                                                               | `EdgeRanges.write()`가 갱신된 대역을 보관하는 위치 | Shieldon에 포함된 대역                                    |

앱의 객체가 필요 없는 드라이버는 환경 변수로도 지정할 수 있습니다: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`, `SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`, `SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`, `SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES`, `SHIELDON_TRUSTED_PROXY_PRESET`. 설정에서 지정한 키가 해당 환경 변수보다 우선하고, 환경 변수는 기본값보다 우선합니다. 코드에는 꼭 필요한 것만 쓰고 나머지는 배포 환경에서 채우는 방식입니다. 데이터베이스의 위치는 하나의 키로 취급됩니다. 설정이 드라이버, 경로, 연결 중 하나를 지정하면 `SHIELDON_DB_DRIVER`는 읽지 않으며, `SHIELDON_DB_PATH`는 설정이 경로 없이 `sqlite` 드라이버를 지정했을 때 그 파일을 알려 줄 뿐입니다. 빈 환경 변수나 빈 `panel.secretKey`는 설정되지 않은 것으로 봅니다. 거부된 설정은 문제가 된 키를, 원인이 환경 변수라면 그 변수도 알려 줍니다(`database.connection is required for driver mysql: ...`). 비밀이 담겼을 수 있는 값은 절대 보여 주지 않습니다. `console.log(shieldon)`도 비밀 키를 보여 주지 않습니다. 검사를 마친 설정은 비공개이며, 어떤 드라이버가 선택되었는지는 `shieldon.drivers`로 알 수 있습니다.

명령줄도 같은 설정을 읽습니다. 같은 키를 담은 JSON 파일(`--config shieldon.json`)이나 환경 변수만으로도 됩니다. 명령줄은 데이터베이스와 `panel.sessions`만 읽습니다(`SHIELDON_DB_*`, `SHIELDON_PANEL_SESSIONS_DRIVER` 환경 변수 포함). 패널의 비밀 키와 카운터는 서버의 몫이므로, 공유된 `shieldon.json`은 그것들이 없는 셸에서도 동작합니다. 명령에 주어지지 않은 캐시에 있는 세션은 대상에서 빠지지만, 새 비밀번호를 설정하면 그 세션도 종료됩니다. 각 세션이 로그인할 때 쓴 비밀번호의 지문을 보관하기 때문입니다.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

JSON 파일에는 연결을 담을 수 없으므로, MySQL과 PostgreSQL에서는 앱이 연결을 넘겨주는 자체 스크립트에서 명령을 실행합니다:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## 관리자 패널(미리 보기)

이 패키지에는 Shieldon 3.x의 관리자 패널이 들어 있습니다. PHP 패키지와 같은 React 프런트엔드를 빌드해서 패키지에 함께 배포하므로(이를 위해 Node 도구를 실행할 필요가 없습니다), 이 패키지가 사이트의 한 경로(기본값 `/shieldon`) 아래에서 제공합니다. 이번 미리 보기에서 제공하는 것은 로그인 페이지, 패널의 각 페이지와 빌드된 파일, 로그인(비밀번호 입력 후 인증 앱의 코드 또는 복구 코드), 계정 페이지(비밀번호, 2단계 인증, 복구 코드), 그리고 읽기 전용 페이지입니다. 대시보드, 규칙, 로그, 감사 로그, 사용자, 설정, 시스템 페이지, 엣지 방화벽 페이지(제공업체별 설정, 연결 테스트, 보유 중이거나 반영을 기다리는 주소, 엣지 네트워크의 IP 대역), 그리고 규칙 컴포넌트 페이지(파이프라인과 그 순서의 문제점, 요청 시험 실행, 경로 테스터가 있는 스캐너 프로브)입니다. 시스템 페이지의 상태 점검은 PHP 패키지의 `shieldon:doctor` 중 여기에 해당하는 항목입니다. 각 저장소가 읽기에 응답하는지(계정, 세션, 2단계 인증 정책, 규칙, 로그, 감사 로그, 엣지 동기화 상태), 카운터 저장소가 셀 수 있는지, 저장된 자격 증명이 비밀 키로 열리는지, 방화벽의 파이프라인이 만들어지고 그 순서가 순서 검사를 통과하는지를 확인합니다. 또한 아직 Owner가 없을 때(`npx shieldon admin create`를 실행하세요), 카운터가 한 프로세스의 메모리나 SQLite 파일 하나에 있을 때, `edge.dry_run`이 켜져 있을 때, 목록에 있는 엣지 방화벽이 아직 동기화되지 않았을 때 경고합니다. 패널에서 규칙, 설정, 계정, 컴포넌트, 엣지를 변경하는 기능은 다음 릴리스에서 제공됩니다.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Express나 connect에서는 `app.use(shieldonPanelMiddleware(panel))`을 쓰며, 패널 경로 밖의 요청은 모두 그대로 다음으로 넘깁니다. 방화벽의 `visitors`(신뢰할 프록시를 설정한 `VisitorFactory`)를 패널에도 넘겨 둘이 같은 클라이언트 주소를 보게 하세요. 엣지 페이지는 `VisitorFactory.forEdge()`로 만든 팩토리의 프리셋을 보여 줍니다(`Shieldon.panelOptions()`는 설정된 것을 넘겨줍니다).

규칙 컴포넌트 페이지는 방화벽 자체의 파이프라인을 보여 주고 배치합니다. 방화벽이 실행하는 `ArrangedPipeline`을 `pipeline`으로 패널에 넘기면(`Shieldon.panelOptions()`가 그렇게 합니다), 페이지에서 저장한 순서와 켜짐/꺼짐이 다음 요청부터 적용됩니다. 페이지의 스테이지, 컴포넌트(`ComponentRepository`: 데이터베이스에서는 `SqlComponentRepository`, 메모리에서는 `InMemoryComponentRepository`), 허니팟의 `traps`와 `routes`는 파이프라인의 것이며, 시험 실행과 프로브 테스터도 그것을 씁니다. 이때 패널은 파이프라인의 설정을 읽으므로 패널의 `settings`와 `staticSettings`는 지정하지 마세요. 직접 만든 `InspectionPipeline`은 그곳에 보여지기만 합니다. 순서와 켜짐/꺼짐은 반영되지 않으며, 시스템 페이지가 이를 경고합니다. 그 파이프라인의 `components`, `traps`, `routes`를 패널에 넘기면 목록에 표시되고 시험 실행에서도 실행됩니다.

패널에는 자체 계정이 있습니다. 첫 Owner는 명령줄에서만 만들 수 있으며, 웹에서는 절대 만들 수 없습니다:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

비밀번호는 화면에 표시하지 않고 두 번 묻습니다(스크립트에서는 `--password-stdin`으로 표준 입력에서 읽을 수 있습니다). 이 명령은 "저장소 선택"의 설정(`--config shieldon.json`, `SHIELDON_DB_*` 환경 변수, 또는 MySQL과 PostgreSQL용으로 `shieldonCli()`를 쓰는 앱 자체 스크립트)도 읽고, 기본 내보내기가 패널의 옵션이거나 그 옵션을 반환하는 함수인 모듈도 읽습니다. 이때 명령은 그 `accounts`(와 `sessions`, `hasher`)를 사용합니다. `npx shieldon admin --help`는 모든 작업과 옵션을 보여 줍니다. 비밀번호는 PBKDF2-HMAC-SHA256, 600 000회 반복으로 해시됩니다. 새 비밀번호를 설정하면 이전 비밀번호로 로그인한 모든 세션이, 서버가 세션을 어느 저장소에 두든(서버 자체의 메모리를 포함해) 종료됩니다. 각 세션은 로그인할 때의 비밀번호 해시 지문을 보관하고, 패널은 요청마다 이를 확인합니다.

로그인은 패널의 규약을 따릅니다. 틀린 비밀번호는 사용자 이름과 주소 조합별(1분에 5회)과 주소별(20회)로, 틀린 코드는 계정별(한 주소에서 1분에 5회, 모든 주소를 합쳐 15분에 15회)로 제한됩니다. 새 비밀번호를 설정하려면 같은 요청에 현재 비밀번호가 있어야 하고, 2단계 인증을 켜거나 끄거나 새 복구 코드를 받으려면 최근 15분 안에 비밀번호(또는 코드)를 입력했어야 합니다. 모든 로그인과 계정 이벤트는 감사 로그에 기록되어 감사 로그 페이지에 나열되며, `shieldon admin`이 하는 변경(create, password, reset-2fa)도 명령줄이 한 것으로 똑같이 기록됩니다. `SqlAuditStore`는 이를 `panel_audit` 테이블(`PanelSqlSchema`가 생성)에, `InMemoryAuditStore`는 이 프로세스의 메모리에 최신 10 000건까지 보관합니다. `audit` 옵션과 그 타입은 패널의 감사 로그가 완성될 때까지 실험적이며, 마이너 릴리스에서 바뀔 수 있습니다. `Shieldon.create()`를 쓰면 `panelOptions()`가 설정에 따라 이 저장소들을 모두, 그리고 방화벽의 `ArrangedPipeline`과 그 `visitors`를 넘겨주므로, 엣지 페이지에는 `trustedProxies`의 프리셋이 표시됩니다.
패널 페이지는 15개 언어 모두에서 이 패키지(앱의 정적 설정과 파이프라인, `npx shieldon` 명령, Node.js)를 기준으로 설명하며, PHP 패키지의 `config/shieldon.php`, `.env`, `php artisan`은 언급하지 않습니다. 다만 예외가 세 가지 있습니다. 프런트엔드가 메시지가 아니라 컴포넌트 안에 직접 쓴 문구로, 규약에서 이후 단계에 정리할 예정입니다. 첫 Owner가 생기기 전까지 로그인 페이지의 설정 안내에는 `php artisan shieldon:admin create`가 표시됩니다(대신 위의 `npx shieldon admin create`를 실행하세요). 그리고 시스템 페이지의 대체 설정 경로와 API 키 페이지의 MCP 설치 명령(이 포팅 버전이 아직 제공하지 않는 페이지나 상태)에는 `config/shieldon.php`와 `composer require laravel/mcp`가 표시됩니다.
[PANEL.md](../PANEL.md)에 그 목록이 있습니다.
[PANEL.md](../PANEL.md)에는 프런트엔드를 PHP 저장소에서 어떻게 복사해 빌드하는지, 그리고 이 서버가 PHP 버전과 어디서 다른지도 설명되어 있습니다.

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

문서 사이트는 `docs/`에 있습니다. 그 안에서 `npm run docs:dev`를 실행하면
사이트를 띄울 수 있고, `npm run docs:check -- <code>`로 번역을 검사할 수 있습니다.

## 제작자

**Terry Lin** 제작 — [terryl.in](https://terryl.in) · [Blog (한국어)](https://terryl.in/ko/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com/ko/)

## 라이선스

MIT, [LICENSE](../LICENSE)를 참고하세요.
