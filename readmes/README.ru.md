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
или `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; с `Shieldon.create()` —
ключ `trustedProxies` из раздела «Выбор хранилища»), иначе каждый
посетитель будет выглядеть как адрес прокси, и заблокирован окажется сам
прокси; см.
[Установка](https://terrylinooo.github.io/shieldon.js/ru/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Запланируйте очистку (`PruneExpired`, `counters.prune()`) на одном сервере.

[Установка](https://terrylinooo.github.io/shieldon.js/ru/guide/installation.html)
подробно описывает каждый шаг, а
[Фреймворки](https://terrylinooo.github.io/shieldon.js/ru/guide/frameworks.html)
показывают Express, Fastify, Koa, Hono, NestJS и Next.js.

## Выбор хранилища

Где всё хранится, определяет конфигурация, как в `config/shieldon.php`
PHP-пакета: одна `database` для всех таблиц (правила, журналы, настройки,
состояние периферии, а также учётные записи, политика двухфакторной
аутентификации и сессии панели), `counters` для счётчиков фильтров и
ограничений частоты и `panel.sessions` для входов в панель.
`Shieldon.create()` строит по ней каждое хранилище и возвращает их вместе с
теми частями Firewall и middleware, которым они нужны; ничего глобального
нет, приложение подключает то, что получило. Создание каждого хранилища
через его конструктор, как в примерах выше, остаётся способом для всего,
что конфигурация не покрывает.

Файл SQLite, который пакет открывает через `node:sqlite`:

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

Файрвол выполняет `shieldon.pipeline` — `ArrangedPipeline`: настроенные
`stages`, собственные этапы Shieldon, которые в них не указаны (они
выключены), и компоненты, созданные в панели, в том порядке и с теми
переключателями, которые сохраняет страница «Компоненты правил» панели.
Каждый запрос читает сохранённые настройки (а пока включён хотя бы один
компонент — и таблицу компонентов), и этапы перестраиваются, только когда
изменились они сами или включённые компоненты, поэтому изменение,
сделанное в панели этим процессом или любым другим на той же базе данных,
действует со следующего запроса, без перезапуска. Компоненты тоже хранятся
в базе данных (таблица `components`, которую создаёт `migrate()`,
`SqlComponentRepository`); с `driver: 'memory'` всё, включая компоненты,
принадлежит только этому процессу. Выключенный этап никогда не строится.
Длительность временной блокировки — тоже сохранённая настройка
`bans.temporary_seconds` (страница «Настройки»; `firewall({ banSeconds })`
её переопределяет).
Без `stages` конфигурация выполняет список PHP-пакета по умолчанию
(`StageRegistry.DEFAULT`: `ip`, `rule_list`, `trusted_bots`, `honeypot`,
`probes`, `user_agent`, `header`, `frequency`).

Собственный этап приложения указывается в `stages` под своим id:
экземпляр или фабрика, которая вызывается только пока этап включён. Класс
этапа со статическим методом `describe()` сообщает панели своё имя,
вердикты и стоимость, не будучи построенным:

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

Те же объекты по-прежнему можно собрать вручную: `InspectionPipeline` из
этапов, которые вы создаёте сами, в собственном `Firewall`. Тогда панель
лишь описывает этот конвейер (`panelOptions({ pipeline })`): порядок и
переключатели страницы «Компоненты правил» на него не действуют, и
страница «Система» об этом предупреждает. `panelOptions({ pipeline })`
передаёт панели настроенные `components`, `traps` и `routes`, чтобы она
показывала их и выполняла пробные прогоны.

Фабрика приложения получает настройки и раскладку, для которых она
строится; пробный прогон панели повторно использует этапы, построенные
файрволом, а не вызывает её снова. Фабрика или экземпляр под id одного из
собственных этапов Shieldon (`ip`, `header`...) заменяет способ построения
этого этапа, а панель по-прежнему показывает его как этап Shieldon с этим
id.

MySQL, MariaDB и PostgreSQL работают через собственное подключение
приложения: адаптер `SqlConnection` из раздела
[Хранилище](https://terrylinooo.github.io/shieldon.js/ru/guide/storage.html#sql-stores)
поверх `mysql2` или `pg` (`driver: 'pgsql'` для PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Счётчики и сессии панели можно вынести в кеш, общий для всех процессов,
например Redis, а правила оставить в базе данных (кеш может их вытеснить).
Подойдёт любой `Cache`: несколько строк поверх клиента, которым
пользуется приложение.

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

Если приложение стоит за периферийной сетью или балансировщиком нагрузки,
`trustedProxies` сообщает об этом один раз — и файрволу, и панели (аналог
`shieldon.trusted_proxies` из PHP-пакета): `shieldon.visitors` —
`VisitorFactory`, которую отдают и `middleware()`, и `panelOptions()`, —
доверяет опубликованным диапазонам пресета (`VisitorFactory.forEdge()`
или обновлённым из `rangesDirectory`, если они там есть) и `proxies` и
читает адрес клиента из заголовка периферии. Страницы «Периферия» и
страница «Система» панели показывают этот пресет, так что никогда не
расходятся с файрволом:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Периферийные файрволы, которые настраивает страница «Периферийные
файрволы» панели (`edge.*` в статических настройках или сохранённые из
панели), обновляются через `shieldon.runEdgeSync()`: запускайте его из
планировщика. Он строит `SyncEdge` (`shieldon.syncEdge()`) поверх
драйверов из `edge.drivers`, сохраняет результат каждого запуска для
страниц «Периферия», учитывает переключатель «Пробный прогон»
(`edge.dry_run`) и, пока включён `edge.skip_trusted_bots`, не передаёт на
периферию краулеры, проверенные этапом доверенных краулеров, как
показывает страница «Периферийный список блокировки». Для «Синхронизировать
вскоре после каждой блокировки или разблокировки»
(`edge.sync_on_change`) передайте обработчики
`shieldon.edgeSyncOnChange()` в `EventDispatcher`, которому отправляют
события файрвол и действия (`BanIp`, `UnbanIp`, ...): он запускает одну
синхронизацию через несколько секунд после серии изменений, в этом
процессе, пока переключатель включён.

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

`database.driver: 'memory'` хранит всё в этом процессе: данные теряются при
перезапуске и не разделяются между процессами — только для тестов и
демонстраций.

Один сервер или несколько:

- `sqlite` — это один хост: один файл на его локальном диске, только для
  процессов этого хоста (не на сетевом ресурсе).
- `mysql` и `pgsql` общие для всех подключающихся серверов: правила,
  блокировки, журналы, учётные записи и по умолчанию счётчики и сессии. Их
  счётчики (`SqlCounterStore`) считают атомарно, поэтому одновременные
  запросы на нескольких серверах никогда не теряют отсчёт.
- Счётчики и сессии `cache` общие для всех процессов, использующих этот
  кеш, но `CacheCounterStore` не атомарен: два запроса в один и тот же
  момент могут быть посчитаны один раз. На общей базе MySQL или PostgreSQL
  счётчики `database` уже общие и точные; кеш нужен, чтобы снять нагрузку
  с базы данных.
- Счётчики или сессии `memory` у каждого процесса свои, даже когда база
  данных общая: каждый процесс считает сам по себе, а вход действует
  только в том процессе, где он выполнен.

Ключи кеша начинаются с `shieldon.`: двум приложениям на одном Redis нужна
либо отдельная база для каждого (`SELECT`), либо собственные
`CacheCounterStore` и `CacheSessionStore` с `prefix`, собранные вручную.
`migrate()` создаёт все таблицы, включая `counters` и `panel_sessions`,
даже когда эти хранилища находятся в кеше (таблицы остаются пустыми).
`requestedBans` для honeypot не строится в `firewall()`: передайте его в
опциях поверх `shieldon.stores.rules`.

| Ключ                                                                                           | Значения                                              | По умолчанию                                                          |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                  | драйвер подключения или `sqlite` при наличии `path`; иначе обязателен |
| `database.path`                                                                                | файл SQLite                                           | обязателен для `sqlite` (или `connection`)                            |
| `database.connection`                                                                          | `SqlConnection` приложения                            | обязателен для `mysql` и `pgsql`                                      |
| `database.prefix`                                                                              | префикс таблиц                                        | `shieldon_`                                                           |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                         | `database` (`memory` при базе данных в памяти)                        |
| `counters.cache`                                                                               | `Cache` приложения                                    | обязателен для `cache`                                                |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | опции панели                                          | как в `PanelOptions`; без `secretKey` панели нет                      |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                         | как `counters.driver`                                                 |
| `panel.sessions.cache`                                                                         | `Cache` приложения                                    | обязателен для `cache`                                                |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (или `gcp`), `azure`    | нет: адрес подключения считается адресом клиента                      |
| `trustedProxies.proxies`                                                                       | адреса и диапазоны CIDR                               | нет                                                                   |
| `trustedProxies.rangesDirectory`                                                               | где `EdgeRanges.write()` хранит обновлённые диапазоны | диапазоны, поставляемые с Shieldon                                    |

Драйверы, которым не нужен никакой объект приложения, можно также задать
через окружение: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`,
`SHIELDON_DB_PREFIX`, `SHIELDON_COUNTERS_DRIVER`,
`SHIELDON_PANEL_SESSIONS_DRIVER`, `SHIELDON_PANEL_PATH`,
`SHIELDON_PANEL_SECRET_KEY`, `SHIELDON_PANEL_SESSION_MINUTES` и
`SHIELDON_TRUSTED_PROXY_PRESET`. Ключ, заданный в конфигурации, важнее
своей переменной, а переменная — значения по умолчанию: код задаёт то,
что должен, а развёртывание дополняет остальное. Расположение базы данных
считается одним ключом: если конфигурация указывает драйвер, путь или
подключение, `SHIELDON_DB_DRIVER` не читается, а `SHIELDON_DB_PATH` лишь
даёт файл драйвера `sqlite`, который конфигурация указывает без пути.
Пустая переменная или пустой `panel.secretKey` считаются незаданными.
Отклонённая конфигурация называет свой ключ, а также переменную, если дело
в ней (`database.connection is required for driver mysql: ...`); она
никогда не показывает значение, которое может содержать секрет.
`console.log(shieldon)` не показывает секретный ключ: проверенная
конфигурация приватна, а `shieldon.drivers` сообщает, какие драйверы
выбраны.

Командная строка читает ту же конфигурацию: JSON-файл с теми же ключами
(`--config shieldon.json`) или одни переменные. Она читает только базу
данных и `panel.sessions` (с переменными `SHIELDON_DB_*` и
`SHIELDON_PANEL_SESSIONS_DRIVER`): секретный ключ панели и счётчики
относятся к серверу, поэтому общий `shieldon.json` работает и в оболочке,
где их нет. Сессии в кеше, который команде не передан, не затрагиваются;
новый пароль всё равно их завершает, потому что каждая сессия хранит
отпечаток пароля, с которым был выполнен вход.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

JSON-файл не может содержать подключение, поэтому для MySQL и PostgreSQL
приложение запускает команду из собственного скрипта, который передаёт ей
подключение:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Панель администратора (предварительная версия)

Пакет включает панель администратора Shieldon 3.x: тот же фронтенд на
React, что и в PHP-пакете, собранный и поставляемый в пакете (никаких
инструментов Node для него запускать не нужно), который этот пакет отдаёт
по пути на вашем сайте, по умолчанию `/shieldon`. Эта предварительная
версия отдаёт страницу входа, страницы панели и её собранные файлы, вход
(пароль, затем код из приложения-аутентификатора или код восстановления),
страницу «Учётная запись» (пароль, двухфакторная аутентификация, коды
восстановления) и страницы только для чтения: «Обзор», «Правила»,
«Журналы», «Журнал аудита», «Пользователи», «Настройки» и «Система»,
страницы «Периферийные файрволы» (настройка каждого провайдера, проверка
подключения, адреса, которые он содержит или которые ждут отправки, и
диапазоны периферийных сетей) и страницу «Компоненты правил» (конвейер с
указанием проблем в его порядке, пробный прогон запроса и запросы сканеров
с тестером путей). Проверки работоспособности на странице «Система» — это
те проверки `shieldon:doctor` из PHP-пакета, которые здесь применимы:
каждое хранилище отвечает на чтение (учётные записи, сессии, политика
двухфакторной аутентификации, правила, журналы, журнал аудита и состояние
синхронизации периферии), хранилище счётчиков считает, сохранённые
учётные данные открываются секретным ключом, конвейер файрвола строится и
его порядок проходит проверку порядка, а также предупреждения, когда ещё
нет ни одного Owner (выполните `npx shieldon admin create`), когда
счётчики находятся в памяти одного процесса или в одном файле SQLite,
когда включён `edge.dry_run` и когда указанный периферийный файрвол ещё
не синхронизировался. Изменение правил, настроек, учётных записей,
компонентов и периферии из панели появится в следующих выпусках.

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

С Express или connect: `app.use(shieldonPanelMiddleware(panel))`, который
пропускает дальше все запросы вне пути панели. Передайте панели
`visitors` файрвола (`VisitorFactory` с вашими доверенными прокси), чтобы
оба видели один и тот же адрес клиента; страница «Периферия» показывает
пресет фабрики, построенной через `VisitorFactory.forEdge()`
(`Shieldon.panelOptions()` отдаёт настроенную).

Страница «Компоненты правил» показывает и упорядочивает собственный
конвейер файрвола: передайте панели в качестве `pipeline` тот
`ArrangedPipeline`, который выполняет файрвол (так делает
`Shieldon.panelOptions()`), и сохранённые ею порядок и переключатели
действуют со следующего запроса. Его этапы, компоненты
(`ComponentRepository`: `SqlComponentRepository` на базе данных,
`InMemoryComponentRepository` в памяти), `traps` для honeypot и `routes`
берутся из конвейера, и их же используют пробный прогон и тестер запросов
сканеров; панель тогда читает настройки конвейера, так что не указывайте
её `settings` и `staticSettings`. `InspectionPipeline`, собранный вручную,
там только описывается: его порядок и переключатели на него не действуют,
и страница «Система» об этом предупреждает; передайте панели `components`,
`traps` и `routes` этого конвейера, чтобы она их показывала и выполняла в
пробном прогоне.

У панели собственные учётные записи. Первый Owner создаётся только из
командной строки, никогда через веб:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

Пароль запрашивается дважды без отображения (`--password-stdin` вместо
этого читает его со стандартного ввода, для скриптов). Команда также
читает конфигурацию из раздела «Выбор хранилища» (`--config shieldon.json`,
переменные `SHIELDON_DB_*` или собственный скрипт приложения с
`shieldonCli()` для MySQL и PostgreSQL), либо модуль, экспорт по умолчанию
которого — опции панели или функция, возвращающая их: тогда команда
использует его `accounts` (а также `sessions`, `hasher`).
`npx shieldon admin --help` перечисляет все задачи и опции. Пароли
хешируются PBKDF2-HMAC-SHA256 с 600 000 итераций. Новый пароль завершает
все сессии, открытые со старым, в каком бы хранилище сервер ни держал свои
сессии (включая собственную память): каждая сессия хранит отпечаток хеша
пароля, с которым был выполнен вход, и панель проверяет его при каждом
запросе.

Вход подчиняется контракту панели: неверные пароли ограничиваются по имени
пользователя и адресу (5 в минуту) и по адресу (20), неверные коды — по
учётной записи (5 в минуту с одного адреса, 15 за 15 минут со всех); для
нового пароля нужен текущий в том же запросе; включение и отключение
двухфакторной аутентификации и новые коды восстановления требуют пароля
(или кода), введённого в течение последних 15 минут. Каждый вход и каждое
событие учётной записи попадает в журнал аудита, который показывает
страница «Журнал аудита», как и каждое изменение, сделанное
`shieldon admin` (create, password, reset-2fa), — с пометкой, что оно
сделано из командной строки: `SqlAuditStore` хранит его в таблице
`panel_audit` (её создаёт `PanelSqlSchema`), `InMemoryAuditStore` — в
памяти этого процесса, 10 000 самых новых записей. Опция `audit` и её
типы экспериментальные, пока журнал аудита панели не завершён: они могут
измениться в минорном выпуске. С `Shieldon.create()` `panelOptions()`
отдаёт каждое из этих хранилищ из конфигурации, а также `ArrangedPipeline`
файрвола и его `visitors`, так что страница «Периферия» показывает пресет
`trustedProxies`.
Страницы на всех 15 языках говорят об этом пакете (статические настройки
и конвейер приложения, команды `npx shieldon`, Node.js), а не о
`config/shieldon.php`, `.env` или `php artisan` PHP-пакета, за тремя
исключениями, которые фронтенд пишет в своих компонентах, а не в
сообщениях, и которые контракт урегулирует на более позднем этапе: пока
первого Owner нет, подсказка по настройке на странице входа гласит
`php artisan shieldon:admin create` (вместо этого выполните
`npx shieldon admin create`, см. выше); а резервный путь к конфигурации на
странице «Система» и команда установки MCP на странице API-ключей
(страницы или состояния, которые этот порт пока не отдаёт) упоминают
`config/shieldon.php` и `composer require laravel/mcp`.
[PANEL.md](../PANEL.md) перечисляет их.
[PANEL.md](../PANEL.md) описывает, как фронтенд копируется из
PHP-репозитория и собирается и чем этот сервер отличается от PHP-сервера.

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

Сайт документации находится в `docs/`: команда `npm run docs:dev` там
запускает его, а `npm run docs:check -- <code>` проверяет перевод.

## Автор

Создано **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Русский)](https://terryl.in/ru/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Лицензия

MIT, см. [LICENSE](../LICENSE).
