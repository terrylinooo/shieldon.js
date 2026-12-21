# 스캐너 프로브

[전체 문서](README.md)

취약점 스캐너는 모든 사이트에서 같은 경로를 시도합니다. `/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`, `/vendor/phpunit/.../eval-stdin.php`, 웹 셸 이름 같은 것들입니다. `ProbeRule` 스테이지는 이러한 요청을 거부하고, 계속 시도하는 클라이언트를 차단합니다. 이 페이지는 차단 방식, 경로 카탈로그, 그룹 선택과 패턴 작성 방법, 앱의 자체 라우트가 항상 우선하는 이유, 그리고 응답하는 라우트가 없는 요청을 이 스테이지가 어떻게 보는지 설명합니다.

## 하는 일 {#what-it-does}

`ProbeRule`은 어떤 메서드로든 프로브 경로로 들어온 요청을 `scan_probe` 사유로 거부하고, 클라이언트가 `banWindow`초 안에 그런 요청을 `banAfter`회(기본값: 10분 안에 3회) 보내면 `banSeconds`(하루. `null`이면 영구 차단이며 [엣지 방화벽](edge-firewalls.md)으로도 푸시됩니다) 동안 차단합니다. 어느 쪽이든 각 프로브 요청은 거부됩니다. 횟수 제한은 스캐너가 수십 번씩 시도하는 것과 달리, 오래된 링크를 한 번 따라간 사람을 구제하기 위한 것일 뿐입니다.

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- 이 스테이지는 차단을 요청하고, `Firewall`의 `RequestedBans`가 차단을 저장하며 전달받은 카운터 저장소에 프로브 횟수를 집계합니다. `counters`가 없으면 첫 번째 프로브에서 차단되고, `requestedBans`가 없으면 아무것도 차단되지 않습니다.
- 횟수는 카운터 저장소에 보관되므로, 저장소가 공유된다면 여러 프로세스와 서버 사이에서도 공유됩니다.
- 빈도 필터와 마찬가지로 IPv6 클라이언트는 네트워크 단위(`RequestedBans`의 `ipv6Prefix`, 기본값 /64)로 집계하며, 집계에 걸린 각 주소가 차단됩니다.
- 이 차단은 `probe_ban`으로 [알림](alerts.md)이 전송됩니다. 다만 프로브는 모든 공개 사이트의 일상적인 배경 잡음이므로, 알림의 기본 종류에는 포함되어 있지 않습니다.

## 카탈로그 {#the-catalogue}

경로는 그룹별로 `DefaultCatalogue.GROUPS`에 관리되며 패키지와 함께 업데이트됩니다.

| 그룹           | 예시                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `dotfiles`     | 모든 깊이의 `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`                           |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (`wp-content/uploads` 제외) |
| `db_admin`     | 모든 깊이의 `phpmyadmin*/`, `adminer*.php`; 루트 기준 `/pma/`, `/adminer/`                                                     |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                     |
| `cms`          | Drupal, Joomla, Magento, TYPO3 및 기타 CMS 경로                                                                                |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; 루트 기준 `/actuator/`                                |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                           |
| `backups`      | `*.sql`과 그 압축 파일, `backup.zip`, `site.tar.gz`, `*.php.bak` 및 기타 에디터 사본; 루트 기준 `/backup/`, `/backups/`        |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                               |
| `devices`      | 라우터, VPN 게이트웨이, Exchange, Tomcat, WebLogic, Solr 경로                                                                  |
| `php_files`    | 모든 `.php`, `.asp`, `.aspx`, `.jsp` URL. 기본적으로 꺼져 있으며, 이런 파일을 제공하지 않는 앱을 위한 그룹                     |

일반 단어로 된 패턴(`backups`, `adminer`, `actuator`)은 루트에서만 일치하므로 `/settings/backups`는 그대로 여러분의 경로로 남습니다.

## 그룹과 패턴 선택 {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()`는 `DefaultCatalogue.OFF`(`php_files`)에 있는 그룹을 제외한 모든 그룹입니다. 위 예제처럼 제외할 그룹 이름을 대신 전달할 수도 있습니다. 목록을 복사하지 말고 이것을 기반으로 구성하세요. 그래야 업데이트할 때 스캐너가 그 사이 새로 시도하기 시작한 경로도 함께 들어옵니다.
- Node.js 앱은 `.php` 파일을 제공하지 않으므로 `php_files`를 켜 두는 것이 좋은 경우가 많습니다. `DefaultCatalogue.groups([])`는 모든 그룹을 유지합니다.
- 직접 만든 그룹을 카탈로그의 그룹 앞이나 뒤에 객체로 추가하세요. 그룹은 순서대로 시도되며, 일치하면 해당 그룹 이름이 표시됩니다.
- `ProbeCatalogue`의 두 번째 인수는 예외, 즉 절대 프로브로 보지 않는 경로를 나열합니다. 예를 들어 사이트가 앱을 거치지 않고 제공하는 경로나, 예전에 제공했던 경로(WordPress에서 옮겨 온 사이트에는 `/wp-content/...`로 향하는 오래된 링크가 남아 있습니다)가 여기에 해당합니다.

카탈로그가 어떤 경로를 어떻게 판단하는지 보려면 직접 물어보세요.

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## 패턴 작성 {#writing-a-pattern}

패턴은 카탈로그의 패턴과 같은 방식으로, 정규 표현식 없이 작성합니다.

| 패턴            | 일치 대상                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `/wp-login.php` | 루트 기준의 해당 경로.                                                                                       |
| `/wp-admin/`    | 끝에 `/`가 있으면 해당 경로와 그 아래 모든 경로.                                                             |
| `/*.sql`        | `*`는 한 세그먼트 안의 임의의 문자를 뜻합니다.                                                               |
| `**/.env`       | 첫 세그먼트가 `**`이면 모든 깊이에서 일치합니다. `/.env`, `/api/.env`, `/laravel/core/.env` 모두 해당합니다. |

대소문자는 구분하지 않습니다. 패턴은 `*`와 `/`를 제외하고 3자 이상이어야 하며 별표는 최대 8개까지 쓸 수 있으므로, 어떤 패턴도 모든 경로에 일치할 수는 없습니다. 비교되는 경로에는 세그먼트 끝의 점이 남지 않으므로, 패턴도 세그먼트를 점으로 끝낼 수 없습니다. 규칙에 맞지 않는 패턴은 카탈로그를 만들 때 `InvalidProbePatternError`를 던집니다.

경로는 디코딩하고 정규화한 상태로 비교합니다. `\`는 `/`로 읽고, 각 세그먼트는 NUL 바이트에서 잘라내며 끝의 점과 공백을 제거합니다. 따라서 `/%2eenv`, `//.env`, `/x/../.env`, `/.ENV`, `/.env.`는 모두 `/.env`입니다.

## 앱의 라우트가 항상 우선 {#a-route-of-your-app-always-wins}

앱이 제공하는 경로는 패턴과 관계없이 절대 프로브가 아닙니다. `/info.php`를 제공하는 앱은 그 경로를 그대로 사용할 수 있습니다. 어떤 경로가 여러분의 것인지는 `routes`로 이 스테이지에 알려 주세요. `routes`는 `AppRoutes`로, 메서드 하나 `answering(visitor)`를 가지며 방문자의 경로에 앱의 무엇이 응답하는지 알려 주거나 `null`을 돌려줍니다.

- `StaticAppRoutes`는 앱이 제공하는 경로 목록을 패턴 형태(`'/info.php'`, `'/admin/'`, `'**/status.json'`)로 받습니다.
- 직접 만든 라우터를 사용한다면 그 라우터의 일치 로직으로 `answering()`을 구현하세요. 즉시 응답해야 하며(이 스테이지는 메모리 안에서 판정합니다) 절대 예외를 던져서는 안 됩니다. 어디에 속하는지 판단할 수 없는 경로는 앱의 경로가 아닌 것으로 봅니다.
- 캐치올 라우트(SPA의 폴백, `app.get('*')`)는 모든 경로에 응답하므로 포함해서는 안 됩니다. 이에 대해서는 `null`을 돌려주세요. 그렇지 않으면 캐치올 라우트 때문에 모든 프로브가 통과됩니다.

## 응답하는 라우트가 없는 프로브까지 잡아내기 {#reaching-the-probes-no-route-answers}

![스캐너 프로브가 방화벽에 도달하는 과정: 미들웨어는 모든 요청에서 라우터보다 먼저 실행되므로, 응답하는 라우트가 없는 경로, 캐치올이 받는 경로, 여러분의 라우트가 제공하는 경로가 모두 스캐너 프로브 스테이지에 도달합니다. 프로브는 403으로 거부되어 scan_probe로 기록되고 클라이언트는 10분 안에 세 번째 프로브에서 차단되는 반면, 앱이 제공하는 경로(AppRoutes)는 여러분의 핸들러로 전달됩니다.](../../images/probes.svg)

대부분의 프로브는 앱의 어떤 라우트에도 일치하지 않습니다. Shieldon의 미들웨어는 모든 요청에서 라우터보다 먼저 실행되므로 그런 요청도 볼 수 있습니다. 미들웨어를 라우트, 정적 파일, 404 처리기보다 앞에 맨 먼저 두세요. 방화벽이 보지 못한 요청은 거부할 수 없습니다. 앱 앞단에 캐시된 페이지(CDN, 웹 서버가 직접 제공하는 정적 파일)는 Node.js에 도달하지 않으며, 웹 서버가 직접 응답하는 프로브도 마찬가지입니다.

## 차단되지 않는 요청 {#hits-that-do-not-ban}

나머지는 [허니팟](honeypot.md#hits-that-do-not-ban)과 같은 방식으로 동작합니다.

- 내부 주소는 거부되지만 절대 차단되지 않습니다.
- 수동 차단은 그대로 유지됩니다.
- 검증되지 않은 채 신뢰할 수 있는 크롤러의 사용자 에이전트를 주장하는 클라이언트는, `crawlers`를 전달한 경우 최대 10분 동안만 차단됩니다.
- 브라우저가 다른 사이트를 위해 보낸 요청(누군가의 페이지에 있는, `/.env`를 가리키는 `<img>`)은 `banCrossSite: true`를 전달하지 않는 한 거부되지만 차단되지는 않습니다. 이 스위치가 무엇을 잡아내고 무엇을 잡아내지 못하는지는 [다른 사이트를 위해 보낸 요청 차단](cross-site-bans.md)을 참고하세요.

이 스테이지는 IP 규칙, 저장된 규칙, 신뢰할 수 있는 크롤러보다 아래에 두세요. 자체 보안 스캐너는 사이트를 대상으로 실행하기 전에 먼저 허용해 두세요.

## 참고 {#see-also}

- [허니팟](honeypot.md).
- [다른 사이트를 위해 보낸 요청 차단](cross-site-bans.md).
- [규칙 컴포넌트](rule-components.md): 순서 검사.
