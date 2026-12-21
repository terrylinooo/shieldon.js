# 다중 서버 운영

[전체 문서](README.md)

Shieldon은 아래의 상태만 공유하면 단일 프로세스에서와 마찬가지로 여러 프로세스에서도 동일하게 동작합니다. 클러스터, PM2, 여러 컨테이너, 또는 로드 밸런서 뒤의 여러 서버 모두 해당합니다. 이 페이지에서는 어떤 상태가 어디에 저장되는지, 반드시 공유해야 할 항목은 무엇인지, 공유하지 않으면 무엇이 망가지는지, 그리고 여러 서버 환경에서 예약 작업을 실행하고 프록시를 신뢰하는 방법을 설명합니다.

단일 프로세스에서는 이 중 아무것도 필요하지 않습니다. 인메모리 저장소와 SQLite 저장소로 충분히 동작합니다.

## 요약 {#in-short}

요청을 처리하는 모든 프로세스는 하나의 규칙 저장소와 하나의 카운터 저장소를 공유해야 하며, 자체 호스팅 CAPTCHA 드라이버는 모든 프로세스에서 같은 시크릿을 사용해야 합니다. 그렇지 않으면 각 프로세스가 제각각 횟수를 세기 때문에, 요청을 여러 프로세스로 분산시키는 클라이언트는 제한을 빠져나갈 수 있습니다. 정리 작업, 알림 요약, 엣지 동기화는 요청 경로가 아니라 하나의 예약 작업에서 실행하세요.

## 상태별 저장 위치 {#what-state-lives-where}

| 상태                                                                                                                                                                                    | 저장 위치                                                                 | 공유 방식                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 규칙(차단, 허용, 임시 차단 및 격상 시도 횟수)                                                                                                                                           | `RuleRepository`: `SqlRuleRepository`, 테이블 `shieldon_rules`            | 데이터베이스                                                        |
| 로그                                                                                                                                                                                    | `LogRepository`: `SqlLogRepository`, 테이블 `shieldon_logs`               | 데이터베이스                                                        |
| 런타임 설정, 파이프라인 순서 및 스위치                                                                                                                                                  | `SettingsRepository`: `SqlSettingsRepository`, 테이블 `shieldon_settings` | 데이터베이스. 이를 직접 캐시한다면 `SettingsUpdated` 시 갱신해야 함 |
| 엣지 동기화 상태(마지막 실행, 보관된 항목)                                                                                                                                              | `EdgeStateRepository`: `SqlEdgeStateRepository`                           | 데이터베이스                                                        |
| 필터 카운터(빈도, 쿠키, 리퍼러, 다중 세션), 차단 전 누적 프로브 수, 세션 제한 풀, 사용된 CAPTCHA 토큰, 슬라이더 오답 제한, 챌린지 폼 제한, 신뢰할 수 있는 크롤러 조회 예산, 알림 스로틀 | `CounterStore`: `SqlCounterStore`, 또는 `Cache` 위의 `CacheCounterStore`  | 데이터베이스, 또는 모든 프로세스가 접근할 수 있는 캐시              |
| 신뢰할 수 있는 크롤러 및 rDNS 규칙의 DNS 응답                                                                                                                                           | `CachedResolver`의 `Cache`                                                | 공유 불필요: 프로세스별 캐시는 한 번 더 조회할 뿐임                 |
| CAPTCHA 토큰                                                                                                                                                                            | 방문자의 폼(드라이버의 시크릿으로 서명됨)                                 | 모든 프로세스에 동일한 시크릿                                       |
| 슬라이더 배경의 축소 사본                                                                                                                                                               | 프로세스, 그리고 각 서버 로컬 디스크의 `cacheDirectory`                   | 공유 불필요: 각 프로세스가 이미지를 한 번씩 디코딩함                |
| 허니팟 트랩 파일                                                                                                                                                                        | `TrapFile`의 경로                                                         | 배포: 모든 서버가 동일한 파일을 받음                                |

이미지, 작업 증명(proof-of-work), 슬라이더 CAPTCHA는 세션에 아무것도 저장하지 않습니다. 토큰은 방문자 IP에 맞춰 서명되고 카운터 저장소에 사용 완료로 표시되므로, 한 프로세스가 발급한 토큰이 다른 프로세스에서 수락되려면 두 프로세스가 동일한 시크릿과 동일한 카운터 저장소를 가져야 합니다. 슬라이더의 오답 제한도 카운터 저장소에 보관됩니다. reCAPTCHA와 Turnstile은 공급자 측에서 검증됩니다.

## 반드시 공유해야 하는 것 {#what-must-be-shared}

- **하나의 규칙 저장소**: 모든 프로세스가 하나의 데이터베이스 위의 SQL 저장소를 사용합니다. 테이블은 배포할 때마다 한 번 생성하세요(`SqlSchema.create()`는 멱등적입니다).
- **하나의 카운터 저장소**: 모든 프로세스가 같은 데이터베이스 위의 `SqlCounterStore`(원자적)를 사용하거나, 모든 프로세스가 접근할 수 있는 캐시 위의 `CacheCounterStore`를 사용합니다. 한 호스트의 프로세스끼리라면 공유 디렉터리의 `FileCache`, 여러 호스트에 걸쳐서라면 Redis나 Memcached 위에 직접 만든 어댑터를 쓰면 됩니다.
- **미들웨어의 `counters`.** 챌린지 폼의 요청 제한은 미들웨어 자체의 저장소에서 집계되며, 공유 저장소를 `counters`로 전달하지 않으면 프로세스 내부 저장소가 사용됩니다.
- **동일한 CAPTCHA 시크릿**을 모든 프로세스에(그리고 위에서 말한 동일한 카운터 저장소도).
- **세션 ID.** 세션 필터(`MultiSessionFilter`, `SessionLimitFilter`)는 세션에 담긴 내용이 아니라 미들웨어의 `sessionId`가 제공하는 세션 ID로 집계합니다. 모든 프로세스가 방문자의 쿠키에서 같은 ID를 읽어야 하며, 필요한 것은 공유 카운터 저장소이지 공유 세션 저장소나 스티키 세션(sticky sessions)이 아닙니다.

## 공유하지 않았을 때 발생하는 문제 {#what-breaks-when-it-is-not}

- **카운터가 각 프로세스의 메모리에 있는 경우**(`InMemoryCounterStore`, `MapCache`). 각 프로세스가 독립적으로 횟수를 셉니다. 공격자가 N개의 프로세스로 요청을 분산시키면 필터가 작동하기 전까지 제한의 N배만큼 요청을 보낼 수 있고, 한 프로세스에서 이미 쓴 CAPTCHA 토큰을 다른 프로세스에서 다시 쓸 수 있으며, 프로세스마다 신뢰할 수 있는 크롤러 조회 예산을 따로 소모합니다.
- **규칙이 각 프로세스의 메모리에 있는 경우**(`InMemoryRuleRepository`). 한 프로세스에서 만든 차단을 다른 프로세스는 알지 못합니다.
- **여러 프로세스가 `node:sqlite`를 공유하는 경우.** 호출이 동기식이므로, 구문이 다른 프로세스의 잠금을 기다리는 동안 이벤트 루프 전체가 함께 멈춥니다. [저장소](storage.md)를 참고하세요. 짧은 `timeout`과 WAL을 사용하거나, MySQL 또는 PostgreSQL을 사용하세요.
- **프로세스마다 CAPTCHA 시크릿이 다른 경우.** 한 프로세스에서 서명한 토큰이 다른 프로세스에서 거부됩니다.

## 스케줄링 {#scheduling}

공유 저장소나 공급자를 대상으로 하는 작업은 클러스터당 한 번만 실행하세요. 서버 한 대의 cron에서 실행하거나, 직접 구현한 잠금 아래에서 실행하면 됩니다.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- 엣지 동기화(`EdgeSync.run()`, [엣지 방화벽](edge-firewalls.md))는 5분마다, 목록당 한 번에 하나씩만 실행하세요.
- 새로고침된 엣지 대역(`EdgeRanges.write()`)은 로컬 디스크의 파일입니다. 모든 서버에서 새로고침하거나, 서버들이 공유하는 스토리지에 디렉터리를 두세요.

## 로드 밸런서와 엣지 뒤의 신뢰할 수 있는 프록시 {#trusted-proxies-behind-a-load-balancer-and-an-edge}

클라이언트의 주소는 모든 홉을 거쳐도 유지되어야 합니다:

- **로드 밸런서만 있는 경우.** 로드 밸런서의 주소나 서브넷을 나열합니다:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **로드 밸런서 앞에 엣지(Cloudflare, CloudFront, Google, Azure Front Door)가 있는 경우.** 엣지용으로 방문자를 만들고 로드 밸런서의 서브넷을 `proxies`로 나열합니다:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  그러면 Shieldon은 엣지의 대역과 로드 밸런서를 신뢰하고, `X-Forwarded-For`를 오른쪽부터 두 대상을 지나 거슬러 읽습니다.
  [엣지 방화벽](edge-firewalls.md#the-real-client-ip-behind-an-edge)을 참고하세요.
- 서버에는 로드 밸런서를 통해서만 접속할 수 있도록 하세요. 그렇지 않으면 클라이언트가 직접 접속해 헤더에 원하는 아무 주소나 적을 수 있습니다.
- 서버, 로드 밸런서, NAT 게이트웨이의 주소를 엣지 동기화의 `neverBlock`과 IP 허용 목록에 넣어, 엣지로 푸시되거나 차단되는 일이 없도록 하세요.

## 참고 {#see-also}

- [저장소](storage.md).
- [설치](installation.md).
