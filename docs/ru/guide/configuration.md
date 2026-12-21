# Конфигурация

[Вся документация](README.md)

У Shieldon нет файла конфигурации: каждый этап, хранилище и действие вы
создаёте с нужными параметрами в коде, один раз при запуске. На этой
странице перечислены параметры каждого этапа, указано, какие настройки
можно менять во время выполнения и как накладывать их поверх статической
конфигурации, описаны действия, которые блокируют, разрешают и
сбрасывают, а также рассмотрены страницы для посетителей и их переводы.
Собственные параметры middleware описаны на странице
[Middleware](middleware.md#options).

## Этапы {#the-stages}

Каждый этап принимает параметры в виде объекта. У каждого параметра есть
значение по умолчанию, поэтому `{}` (или вообще ничего) подходит — кроме
хранилищ и резолверов, которые нужны этапу.

| Этап                 | Создание                                                 | Параметры (по умолчанию)                                                                                                                                                                                       |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: адреса и диапазоны CIDR (нет); `denyAll`: отклонять всех, кто не разрешён (`false`).                                                                                                          |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | `Escalation` для включения эскалации (нет): `attempts` (10), `within` (5), `resetAfter` (1 800).                                                                                                               |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` — без ограничения), `rememberVerified` (3 600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86 400; `null` — навсегда), `crawlers` (нет), `banCrossSite` (`false`). См. [Honeypot](honeypot.md).                                                                                             |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86 400; `null` — навсегда), `banAfter` (3), `banWindow` (600), `crawlers` (нет), `banCrossSite` (`false`), `routes` (нет). См. [Запросы сканеров](scanner-probes.md).                            |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: фрагменты User-Agent (нет); `denyEmpty` (`false`).                                                                                                                                                     |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: имя заголовка, сопоставленное с фрагментом или фрагментами (нет); `require`: заголовки, которые должен отправлять каждый запрос (нет).                                                                 |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: домены (нет); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                            |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (каждый отключён, если не указан или равен `null`); `ipv6Prefix` (64).                                                                                           |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3 600), `ipv6Prefix` (64). См. [JavaScript-cookie](javascript-cookie.md).                                                                               |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3 600), `ipv6Prefix` (64).                                                                                                                                                             |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3 600), `ipv6Prefix` (64).                                                                                                                                                              |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1 000), `period` (300 секунд «онлайн» после последнего запроса), `ipv6Prefix` (64).                                                                                                                   |

Резолвер для `TrustedBotRule` и `RdnsRule` — это `HostnameResolver`:
`new CachedResolver(new SystemResolver(), cache)` выполняет DNS-запросы
через `node:dns` с тайм-аутом и кеширует ответы в любом `Cache`. `Firewall`
принимает `temporaryBans` (`new TemporaryBans(rules, clock, 3600)`),
`requestedBans` (`new RequestedBans(rules, clock, { counters })`), `events`
и `clock`. Параметр вне допустимого диапазона вызывает
`InvalidArgumentError` при создании этапа, поэтому опечатка проявится при
запуске, а не во время обработки запроса.

## Настройки времени выполнения {#run-time-settings}

Панель администратора PHP-пакета позволяет менять некоторые параметры без
деплоя. Панель — часть интеграции с Laravel и не перенесена, но
то, что она вызывает, перенесено: настройки, их схема и действия.
Постройте на их основе собственный экран администрирования, CLI или API.

`Settings.resolve(staticConfig, stored, schema)` накладывает сохранённые
настройки (`SettingsRepository`) поверх статической конфигурации с
вложенностью по сегментам ключа и приводит к нужному типу каждый ключ,
известный схеме: строка из переменной окружения вроде `"60"` становится
`60`, `"false"` — `false`. Значение, не подходящее для своей настройки,
отклоняется с `InvalidSettingError`, в которой указано имя настройки
(`error.key`), а не пропускается молча, поэтому отредактированное вручную
хранилище никогда незаметно не ослабит файрвол.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` перечисляет ключи, которые может изменять
  администратор (списки IP, лимиты фильтров, блокировки, блокировки
  honeypot и запросов сканеров, имя драйвера CAPTCHA, страницы, срок
  хранения журналов, виды уведомлений, настройка периферии и порядок
  конвейера).
  Всё, что указывает на класс, подключение или файл, намеренно остаётся
  статическим. Можно добавлять собственные; см.
  [Расширение](extending.md#your-own-settings).
- `UpdateSettings` проверяет итоговый результат целиком до того, как
  что-либо будет записано (неправильно заданный диапазон, окна эскалации в
  обратном порядке), и передаёт его в ваш колбэк `check` для того,
  что может проверить только ваше приложение. Если значение отклонено,
  ничего не записывается и не объявляется.
- Настройки питают ваши этапы: читайте их при создании этапов
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`)
  и пересоздавайте конвейер, когда `SettingsUpdated` сообщает об их
  изменении.
- **Учётные данные.** Секреты периферийных провайдеров
  (`edge.providers.cloudflare.api_token`, ...) можно сохранять в
  зашифрованном виде с помощью `SecretBox`, который вы передаёте в
  `UpdateSettings` как `secrets`; без него они отклоняются.
  `await settings.secret(key, box)` расшифровывает секрет в объект
  `Secret`. `SecretBox` — это два метода, `seal()` и `open()`, например
  AES-256-GCM через `node:crypto` с ключом из вашего менеджера секретов;
  `open()`, который не может проверить подлинность значения, выбрасывает
  `UnreadableSecretError.sealedElsewhere()`, в сообщении которой указано
  имя настройки, но никогда не значение.

## Действия {#actions}

Каждое действие — это класс с единственным методом `run()`, которому
передаются хранилища и, по желанию, `EventDispatcher`, узнающий о том, что
сделано:

| Действие           | Что делает                                                                                                       | Событие           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Блокирует адрес на `seconds` или навсегда. Прохождение CAPTCHA такую блокировку не снимает. Заменяет разрешение. | `IpBanned`        |
| `UnbanIp`          | Снимает блокировку адреса, временную или постоянную; разрешение не трогает.                                      | `IpUnbanned`      |
| `AllowIp`          | Разрешает адрес на `seconds` или навсегда: он пропускает все этапы после `RuleListRule`.                         | `IpAllowed`       |
| `RevokeAllow`      | Отзывает разрешение адреса; блокировку не трогает.                                                               | `AllowRevoked`    |
| `ResetCounters`    | Обнуляет счётчики фильтров для адреса, как это делает решённая CAPTCHA.                                          | `CountersReset`   |
| `PruneExpired`     | Удаляет истёкшие правила и журналы старше срока хранения. Задача по расписанию.                                  | `ExpiredPruned`   |
| `ResolveChallenge` | Проверяет ответ посетителя, отправленного на проверку (вызывается middleware).                                   | `CaptchaPassed`   |
| `UpdateSettings`   | Сохраняет настройки времени выполнения, проверенные по схеме.                                                    | `SettingsUpdated` |
| `ArrangePipeline`  | Сохраняет новый порядок этапов; отклоняется, если `OrderJudge` находит ошибку.                                   | `SettingsUpdated` |
| `KeepOffEdge`      | Добавляет адреса в настройку `edge.never_block`, чтобы следующая синхронизация с периферией их удалила.          | `SettingsUpdated` |
| `SyncEdge`         | Отправляет постоянные блокировки на периферийные файрволы и записывает сведения о запуске.                       | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Адрес принимается в любом написании и сохраняется в каноническом виде
(`2001:DB8::1` как `2001:db8::1`); недопустимый адрес или срок вне
диапазона от одной секунды до ста лет отклоняется с
`InvalidArgumentError`.

## Страницы и переводы {#pages-and-translations}

Страницы проверки, отказа и очереди — это простой HTML, который создаёт
middleware, по умолчанию на английском языке. Переведите их с помощью
параметров middleware:

- `locale`: язык страниц и CAPTCHA (значение или `(req, res) => value`
  для каждого запроса), подставляется в `<html lang>`. Для языка с
  письмом справа налево (арабский, иврит, персидский, ...) также
  устанавливается `dir="rtl"`.
- `texts`: тексты страниц с ключами из `PAGE_TEXTS` (`challenge.heading`,
  `rejection.message`, `queue.position`, ...); для ключа, который вы не
  указали, остаётся английский текст.
- `captchaTexts`: тексты драйверов CAPTCHA (`image.label`,
  `pow.working`, `slider.hint`, ...; см. `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` добавляет ссылку для тех, кто заблокирован по ошибке: URL
`http(s)` или `mailto`, либо путь. `showReason: true` добавляет код
причины, например `minutely_limit`, на страницы и в JSON; см.
[Вердикты](how-it-works.md#verdicts). Для собственных страниц вызывайте
`Firewall` сами и отвечайте на его вердикт; см.
[Middleware](middleware.md#answering-the-verdict-yourself).

## См. также {#see-also}

- [Установка](installation.md).
- [Middleware](middleware.md): параметры middleware.
- [Расширение](extending.md#your-own-settings): собственные настройки.
