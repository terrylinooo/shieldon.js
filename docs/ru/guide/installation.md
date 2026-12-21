# Установка

[Вся документация](README.md)

В этом руководстве описана установка Shieldon в приложение Node.js: пакет,
его таблицы, файрвол и middleware, определение адреса клиента за
прокси и очистка по расписанию. В конце приведена проверка, которую
следует выполнить, а также действия после обновления Shieldon. Для Express,
Fastify, Koa и других фреймворков см. [Фреймворки](frameworks.md).

## Требования {#requirements}

- Node.js 22.13 или новее. Пакет поставляется только в формате ESM,
  написан на строгом TypeScript и включает собственные объявления типов.
- Никаких зависимостей времени выполнения: Shieldon использует только
  встроенные модули `node:` и глобальный `fetch`.
- Хранилище для сохранённых правил, журналов и настроек: SQLite через
  `node:sqlite` (встроен), либо MySQL, MariaDB или PostgreSQL через
  несколько строк поверх драйвера, который вы уже используете. См.
  [Хранилище](storage.md).
- Хранилище счётчиков, общее для всех процессов, для подсчётов фильтров:
  SQL-хранилище или кеш, доступный каждому процессу (`FileCache` на одном
  хосте, адаптер поверх Redis или Memcached для нескольких хостов).
  Хранилище внутри процесса считает каждый процесс отдельно, поэтому
  клиент, распределяющий запросы между ними, остаётся ниже лимитов.
- Для CAPTCHA с изображением, proof-of-work и слайдер-пазла ничего не
  требуется (они рисуются без какой-либо графической библиотеки); для
  Google reCAPTCHA и Cloudflare Turnstile нужны их ключи. См.
  [Драйверы CAPTCHA](captcha.md).

## Установка пакета {#install-the-package}

```sh
npm install shieldon
```

## Создание таблиц {#create-the-tables}

SQL-хранилища используют те же таблицы, что и PDO-хранилища PHP-пакета,
поэтому приложения на PHP и на Node могут работать с одной базой данных.
`SqlSchema` создаёт недостающее и не трогает остальное, поэтому запускайте
его при каждом деплое:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

Префикс таблиц задаётся вторым аргументом `Database` (по умолчанию
`shieldon_`).

> **Создайте таблицы до того, как файрвол начнёт принимать запросы.**
> Сохранённые правила читаются при каждом запросе. Пока таблицы не
> существуют, а также при любой недоступности базы данных запросы,
> проходящие через middleware, завершаются ошибкой вместо того, чтобы
> пропускаться без проверки: файрвол работает по принципу
> fail-closed.

## Защита сервера {#protect-your-server}

Создайте этапы, хранилища и `Firewall` один раз при запуске и поставьте
middleware перед приложением. Сервер `node:http` с хранилищами в SQLite:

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

Запрос, пропущенный файрволом, попадает в ваш обработчик.
Заблокированный получает страницу 403 (с CAPTCHA, если он отправлен на
проверку) или страницу очереди 503, либо JSON, если клиент запрашивает
JSON. Форма CAPTCHA отправляется на `/shieldon/challenge`, а посетитель,
решивший её, возвращается на запрошенную страницу.

- С Express или connect используйте вместо этого `shieldonMiddleware()` с
  теми же параметрами, перед маршрутами; см. [Фреймворки](frameworks.md).
- На странице [Middleware](middleware.md) перечислены все параметры,
  например идентификатор сессии для фильтров сессий, язык страниц и
  nonce для Content-Security-Policy.
- Добавьте нужные этапы: [honeypot](honeypot.md),
  [запросы сканеров](scanner-probes.md), доверенные краулеры и другие
  правила и фильтры из раздела [Принцип работы](how-it-works.md).
  Передайте их в `InspectionPipeline` в том порядке, в котором они должны
  выполняться.
- Запускайте файрвол первым, до маршрутов и статических файлов, и
  для каждого запроса: этапы запросов сканеров и honeypot видят только то,
  что до них доходит.

## За CDN или балансировщиком нагрузки {#behind-a-cdn-or-a-load-balancer}

За CDN или балансировщиком нагрузки соединение приходит от прокси, а не
от посетителя. Пока Shieldon об этом не знает, у каждого посетителя адрес
прокси: все они делят один набор счётчиков, несколько напряжённых минут
приводят к проверке всех подряд, а блокировка падает на прокси и вместе с
ним на каждого посетителя. Настройте это до того, как поставите middleware
перед реальным трафиком:

- **За периферийным узлом** (Cloudflare, Amazon CloudFront, балансировщик
  нагрузки Google, Azure Front Door) создайте фабрику посетителей для него:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Тогда Shieldon считывает адрес клиента из заголовка периферийного узла,
  и только если соединение приходит из опубликованных диапазонов этого
  узла. См.
  [Реальный IP клиента за периферией](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **За собственным балансировщиком нагрузки или обратным прокси**
  перечислите их адреса: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  Shieldon проходит `X-Forwarded-For` справа налево, пропуская их. Если
  перед ними стоит ещё и периферийный узел, см.
  [Работа на нескольких серверах](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Передайте фабрику в middleware как `visitors`. Shieldon определяет IP
клиента самостоятельно: настройка `trust proxy` в Express и аналогичные
настройки фреймворков не учитываются.

## Очистка по расписанию {#schedule-the-clean-up}

Запускайте следующее из cron или планировщика, на одном сервере и никогда
при обработке запросов:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Проверка настройки {#check-the-setup}

Отправьте через файрвол один вымышленный запрос из скрипта с той
же конфигурацией, что и на сервере, чтобы убедиться, что хранилища
отвечают, и увидеть, что решает конвейер:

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

Запуск засчитывает один запрос для этого адреса, как это сделал бы
настоящий.

## После обновления Shieldon {#after-updating-shieldon}

После `npm update shieldon`:

1. Выполните `new SqlSchema(db).create()` (при каждом деплое, как
   описано выше), чтобы получить новые таблицы и столбцы.
2. Прочитайте [CHANGELOG.md](../../../CHANGELOG.md), чтобы узнать, что
   изменилось.

## См. также {#see-also}

- [Принцип работы](how-it-works.md): что файрвол делает с
  каждым запросом.
- [Middleware](middleware.md): все параметры middleware.
- [Конфигурация](configuration.md): параметры каждого этапа.
