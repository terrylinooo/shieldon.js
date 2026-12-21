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
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <strong>Русский</strong> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

Веб-файрвол уровня приложений для JavaScript / TypeScript (Node.js):
порт [Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core.

Shieldon проверяет каждый запрос раньше вашего приложения. Он отклоняет
нежелательные адреса и краулеры, проверяет поисковые системы через DNS,
отслеживает, как быстро и насколько странно ведёт себя каждый клиент, и
показывает CAPTCHA тем, кто похож на скрипт. Посетитель, решивший её,
продолжает работу с сайтом, а скрипт, который не прекращает слать запросы,
можно заблокировать навсегда, и постоянные блокировки можно передать на ваш
периферийный файрвол.

Он работает на чистом Node.js: обработчик запросов для `node:http` и
middleware для connect / Express, плюс готовые рецепты для Fastify, Koa,
Hono, NestJS и Next.js. У него нет зависимостей времени выполнения (только
встроенные модули `node:`), он написан на строгом TypeScript и поставляется
с файлами объявлений, а также сохраняет логику обнаружения, значения по
умолчанию, форматы данных и схему базы данных PHP-пакета, так что
PHP-приложение и Node.js-приложение могут использовать одну базу данных.

## Как работает защита

![Слои защиты Shieldon: запросы проходят через периферийный список блокировки (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), отсекающий заблокированных клиентов, затем через необязательный серверный уровень с fail2ban, а затем через middleware файрвола и конвейер проверки в вашем приложении на JavaScript / TypeScript (Node.js), возвращающий разрешение, отказ 403, проверку CAPTCHA или очередь 503; истекающие блокировки остаются внутри приложения, а постоянные блокировки (при эскалации, отключённой по умолчанию) и ручные блокировки отправляются на периферию и записываются в журнал для fail2ban.](../docs/images/layers.svg)

Каждый запрос проходит через конвейер этапов внутри вашего приложения.
Правила принимают решение по тому, как выглядит запрос, фильтры — по тому,
как ведёт себя клиент. Подозрительный клиент получает CAPTCHA и временную
блокировку; продолжающего нарушения можно заблокировать навсегда, а
постоянные блокировки можно передать на ваш периферийный файрвол, чтобы
клиент отсекался ещё до того, как доберётся до сервера. На одном сервере
без периферийного слоя перед ним
[fail2ban](https://terrylinooo.github.io/shieldon.js/ru/guide/fail2ban.html)
может вместо этого отсекать их на собственном файрволе сервера. См.
[Принцип работы](https://terrylinooo.github.io/shieldon.js/ru/guide/how-it-works.html).

## Возможности

- **[Правила](https://terrylinooo.github.io/shieldon.js/ru/guide/how-it-works.html#rules)**:
  списки разрешённых и запрещённых IP-адресов, сохранённые блокировки,
  User-Agent, заголовки и обратный DNS.
- **[Доверенные краулеры](https://terrylinooo.github.io/shieldon.js/ru/guide/how-it-works.html#rules)**:
  Google, Bing и другие проверяются через DNS; самозванцы отклоняются.
- **[Поведенческие фильтры](https://terrylinooo.github.io/shieldon.js/ru/guide/how-it-works.html#filters)**:
  частота запросов, JavaScript-cookie, Referer, количество сессий на клиента
  и число посетителей онлайн.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/ru/guide/captcha.html)**:
  изображение, proof-of-work или слайдер-пазл без сторонних сервисов, а
  также reCAPTCHA и Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/ru/guide/honeypot.html)**:
  URL-ловушки, скрытые в вашем JavaScript, блокируют сканеры, которые к ним
  обращаются.
- **[Запросы сканеров](https://terrylinooo.github.io/shieldon.js/ru/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` и другие пути, которые пробуют сканеры,
  отклоняются, а настойчивый сканер блокируется.
- **[Компоненты правил](https://terrylinooo.github.io/shieldon.js/ru/guide/rule-components.html)**:
  проверка порядка вашего конвейера и этапы, собранные из данных без кода.
- **[Периферийные файрволы](https://terrylinooo.github.io/shieldon.js/ru/guide/edge-firewalls.html)**:
  отправка постоянных блокировок в Cloudflare, AWS WAF, Google Cloud Armor
  или Azure WAF.
- **[Уведомления](https://terrylinooo.github.io/shieldon.js/ru/guide/alerts.html)**:
  Slack, Discord и Telegram с защитой от флуда.
- **[Настройки времени выполнения и действия](https://terrylinooo.github.io/shieldon.js/ru/guide/configuration.html#run-time-settings)**:
  блокировка, разрешение и разблокировка адресов, изменение лимитов без
  деплоя.
- **[Хранилище](https://terrylinooo.github.io/shieldon.js/ru/guide/storage.html)**:
  встроенный SQLite, MySQL и PostgreSQL через несколько строк поверх вашего
  драйвера или любой кеш для счётчиков.
- **[Несколько серверов](https://terrylinooo.github.io/shieldon.js/ru/guide/several-servers.html)**:
  общие хранилища, одна синхронизация по расписанию, никакого состояния
  внутри отдельного процесса.

## Требования

- Node.js 22.13 или новее (только ESM).
- Никаких зависимостей времени выполнения.
- Хранилище для правил: SQLite через `node:sqlite` либо MySQL, MariaDB или
  PostgreSQL через ваш драйвер; хранилище счётчиков, общее для всех
  процессов.

Подробности — в разделе
[Установка](https://terrylinooo.github.io/shieldon.js/ru/guide/installation.html#requirements).

## Быстрый старт

Установите пакет:

```sh
npm install shieldon
```

Поставьте файрвол перед сервером `node:http`. Хранилища здесь — SQLite
через `node:sqlite`; про MySQL, PostgreSQL и кеши см. раздел
[Хранилище](https://terrylinooo.github.io/shieldon.js/ru/guide/storage.html).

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

Запрос, который файрвол пропускает, попадает в ваш обработчик.
Заблокированный получает страницу 403 (с CAPTCHA, если ему назначена
проверка) или страницу очереди 503, либо JSON, если клиент запрашивает
JSON. Посетитель, решивший CAPTCHA, возвращается на запрошенную страницу.

С Express или connect вместо этого используйте middleware, подключив его
перед маршрутами:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Если вы находитесь за CDN или балансировщиком нагрузки, сначала сообщите
об этом файрволу (`visitors: new VisitorFactory({ trustedProxies: [...] })`
или `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), иначе каждый
посетитель будет выглядеть как адрес прокси, и заблокирован окажется сам
прокси; см.
[Установка](https://terrylinooo.github.io/shieldon.js/ru/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Запланируйте очистку (`PruneExpired`, `counters.prune()`) на одном сервере.

[Установка](https://terrylinooo.github.io/shieldon.js/ru/guide/installation.html)
подробно описывает каждый шаг, а
[Фреймворки](https://terrylinooo.github.io/shieldon.js/ru/guide/frameworks.html)
показывают Express, Fastify, Koa, Hono, NestJS и Next.js.

## Документация

[Содержание документации](https://terrylinooo.github.io/shieldon.js/ru/guide/)
описывает каждый раздел.

- **Начало работы:** [Установка](https://terrylinooo.github.io/shieldon.js/ru/guide/installation.html),
  [Принцип работы](https://terrylinooo.github.io/shieldon.js/ru/guide/how-it-works.html),
  [Конфигурация](https://terrylinooo.github.io/shieldon.js/ru/guide/configuration.html),
  [Middleware](https://terrylinooo.github.io/shieldon.js/ru/guide/middleware.html),
  [Фреймворки](https://terrylinooo.github.io/shieldon.js/ru/guide/frameworks.html).
- **Защита:** [Компоненты правил](https://terrylinooo.github.io/shieldon.js/ru/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/ru/guide/honeypot.html),
  [Запросы сканеров](https://terrylinooo.github.io/shieldon.js/ru/guide/scanner-probes.html),
  [Межсайтовые блокировки](https://terrylinooo.github.io/shieldon.js/ru/guide/cross-site-bans.html),
  [JavaScript-cookie](https://terrylinooo.github.io/shieldon.js/ru/guide/javascript-cookie.html),
  [Драйверы CAPTCHA](https://terrylinooo.github.io/shieldon.js/ru/guide/captcha.html).
- **Эксплуатация:** [Хранилище](https://terrylinooo.github.io/shieldon.js/ru/guide/storage.html),
  [Уведомления](https://terrylinooo.github.io/shieldon.js/ru/guide/alerts.html),
  [Периферийные файрволы](https://terrylinooo.github.io/shieldon.js/ru/guide/edge-firewalls.html),
  [Блокировка через fail2ban](https://terrylinooo.github.io/shieldon.js/ru/guide/fail2ban.html),
  [Работа на нескольких серверах](https://terrylinooo.github.io/shieldon.js/ru/guide/several-servers.html),
  [Известные ограничения](https://terrylinooo.github.io/shieldon.js/ru/guide/known-limitations.html).
- **За пределами встроенных этапов:** [Расширение](https://terrylinooo.github.io/shieldon.js/ru/guide/extending.html).

[PORTING.md](../PORTING.md) сопоставляет каждый PHP-файл с его аналогом на
TypeScript и перечисляет все намеренные отличия от PHP.
[CHANGELOG.md](../CHANGELOG.md) перечисляет изменения по выпускам.

## Также доступно для

- [PHP](https://github.com/terrylinooo/shieldon) — оригинал с
  первоклассной интеграцией для Laravel и панелью администратора
  ([документация](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Разработка

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

Сайт документации находится в `docs/`: команда `npm run docs:dev` там
запускает его, а `npm run docs:check -- <code>` проверяет перевод.

## Автор

Создано **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Русский)](https://terryl.in/ru/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Лицензия

MIT, см. [LICENSE](../LICENSE).
