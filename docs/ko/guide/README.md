# Shieldon for JavaScript 문서

Shieldon 3.x Core 웹 애플리케이션 방화벽의 포팅 버전인 Shieldon for JavaScript / TypeScript(Node.js)의 설치, 설정 및 운영 가이드입니다. [설치](installation.md)와 [동작 방식](how-it-works.md)부터 시작하세요. 나머지는 어떤 순서로 읽어도 좋습니다. 프로젝트의 첫 페이지는 [README](../../../readmes/README.ko.md)입니다.

아래 가이드는 Shieldon을 설치하고 운영하는 사용자를 위한 것입니다. 400줄이 넘는 가이드는 첫머리에 섹션 목록을 제공합니다.

## 시작하기 {#getting-started}

| 문서                         | 다루는 내용                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [설치](installation.md)      | 요구 사항, 패키지, 테이블, 미들웨어, CDN 또는 로드 밸런서 뒤의 클라이언트 주소, 예약 작업, Shieldon 업데이트. |
| [동작 방식](how-it-works.md) | 용어, 계층, 검사 파이프라인, 판정, 규칙, 필터, 차단 및 이벤트.                                                |
| [설정](configuration.md)     | 각 스테이지의 옵션, 런타임 설정, 차단·허용 액션, 방문자용 페이지와 그 번역.                                   |
| [미들웨어](middleware.md)    | `shieldonHandler`, `shieldonMiddleware`, `Shield`: 모든 옵션, 챌린지 폼, 실패 처리, 통과된 요청의 판정.       |
| [프레임워크](frameworks.md)  | Express, Fastify, Koa, Hono, NestJS, Next.js.                                                                 |

## 보안 기능 {#protection}

| 문서                                                    | 다루는 내용                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [규칙 컴포넌트](rule-components.md)                     | 스테이지 순서와 순서 검사, 코드 없이 데이터로 만드는 컴포넌트, 요청 테스트.                                        |
| [허니팟](honeypot.md)                                   | JavaScript에 숨겨져 있어 요청하는 대상을 차단하는 미끼 URL.                                                        |
| [스캐너 프로브](scanner-probes.md)                      | 취약점 스캐너가 시도하는 경로를 거부하고 계속 시도하는 대상을 차단하는 기능.                                       |
| [다른 사이트를 위해 보낸 요청 차단](cross-site-bans.md) | 브라우저가 다른 사이트를 위해 보낸 요청이 기본적으로 차단되지 않는 이유와 이를 차단하는 스위치.                    |
| [JavaScript 쿠키](javascript-cookie.md)                 | JavaScript를 실행하지 않는 클라이언트에 챌린지를 표시하고, AJAX 및 API 클라이언트가 계속 동작하도록 유지하는 방법. |
| [CAPTCHA 드라이버](captcha.md)                          | 이미지, 작업 증명, 슬라이더 퍼즐, reCAPTCHA, Turnstile: 각 방식이 증명하는 것과 비용.                              |

## 운영 {#operations}

| 문서                                          | 다루는 내용                                                                                                             |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [저장소](storage.md)                          | SQLite, MySQL, PostgreSQL 및 캐시: 저장소, 테이블, 트랜잭션.                                                            |
| [알림](alerts.md)                             | Slack, Discord, Telegram을 통한 차단 알림 및 폭주 방지.                                                                 |
| [엣지 방화벽](edge-firewalls.md)              | 영구 차단을 Cloudflare, AWS WAF, Google Cloud Armor 또는 Azure WAF로 푸시하고, 엣지 뒤에서 클라이언트 주소를 읽는 방법. |
| [fail2ban으로 서버에서 차단하기](fail2ban.md) | 직접 접속하는 단일 서버에서 차단된 주소의 연결을 끊는 방법.                                                             |
| [다중 서버 운영](several-servers.md)          | 어떤 상태가 어디에 저장되는지, 모든 프로세스와 서버가 무엇을 공유해야 하는지.                                           |
| [알려진 제한 사항](known-limitations.md)      | 알아 두어야 할 트레이드오프.                                                                                            |

## 내장 스테이지 그 이상 {#beyond-the-built-in-stages}

| 문서                     | 다루는 내용                                           |
| ------------------------ | ----------------------------------------------------- |
| [확장하기](extending.md) | 직접 만드는 스테이지, CAPTCHA 드라이버, 설정, 저장소. |

## 기여자용 {#for-contributors}

[PORTING.md](../../../PORTING.md)는 모든 PHP 파일을 대응하는 TypeScript 파일과 연결하고, PHP 패키지와 의도적으로 다르게 만든 부분을 모두 나열합니다. [CHANGELOG.md](../../../CHANGELOG.md)에는 릴리스별 변경 사항이 정리되어 있습니다.
