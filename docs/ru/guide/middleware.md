# Middleware

[Вся документация](README.md)

Shieldon не нужно ничего, кроме Node.js. Этапы, хранилища и `Firewall` вы
создаёте сами ([Установка](installation.md)) и ставите их перед сервером
с помощью middleware. На этой странице описаны три формы middleware, все
параметры, что middleware делает с заблокированным запросом и с формой
проверки, что происходит при сбое хранилища и как отвечать на вердикт
самостоятельно. Для Express, Fastify, Koa и других фреймворков см.
[Фреймворки](frameworks.md).

## Три формы {#three-forms}

- `shieldonHandler(options, listener)` оборачивает обработчик запросов
  `node:http`.
- `shieldonMiddleware(options)` — то же самое в виде middleware для
  connect / Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` — то, что вызывают обе формы,
  для любого фреймворка, который даёт доступ к `req` и `res` Node. Он
  возвращает `true`, если сам ответил на запрос, и `false`, если запрос
  передаётся дальше вашему приложению.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## Параметры {#options}

| Параметр         | По умолчанию                    | Что делает                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (обязателен)                    | `Firewall`, проверяющий каждый запрос.                                                                                                                                                                                                       |
| `visitors`       | `new VisitorFactory()`          | Создаёт `Visitor`: доверенные прокси или `VisitorFactory.forEdge()`.                                                                                                                                                                         |
| `captcha`        | нет                             | CAPTCHA, которую решает посетитель, отправленный на проверку. Передавайте вместе с `resolve` или не передавайте ни одного (один без другого вызывает ошибку): без них такой посетитель видит страницу отказа, пока не закончится блокировка. |
| `resolve`        | нет                             | `ResolveChallenge`: проверяет ответ, снимает временную блокировку, обнуляет счётчики.                                                                                                                                                        |
| `challengePath`  | `'/shieldon/challenge'`         | Адрес, на который отправляется форма проверки. На POST-запрос по этому адресу middleware отвечает сам.                                                                                                                                       |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Сколько отправок формы проверки может сделать один клиент (адрес IPv4 или подсеть IPv6 /64; число бит задаёт `ipv6Prefix`) за окно, как `throttle:10,1` в PHP-пакете; при превышении — 429 с Retry-After. `null` отключает ограничение.      |
| `counters`       | хранилище внутри процесса       | `CounterStore`, в котором считается лимит проверки. Передайте общее хранилище (`SqlCounterStore`, ...), если приложение работает в нескольких процессах.                                                                                     |
| `clock`          | `new SystemClock()`             | Часы для лимита проверки.                                                                                                                                                                                                                    |
| `sessionId`      | нет                             | `(req) => string \| null`: сессия посетителя для фильтров сессий.                                                                                                                                                                            |
| `locale`         | `'en'`                          | Язык страниц и CAPTCHA (значение или `(req, res) => value`); для арабского, иврита, персидского, ... также устанавливает `dir="rtl"`.                                                                                                        |
| `nonce`          | нет                             | Nonce Content-Security-Policy страницы (значение или функция), добавляется в `<style>` страницы и в скрипты CAPTCHA.                                                                                                                         |
| `texts`          | английский                      | Переведённые тексты страниц с ключами из `PAGE_TEXTS` (значение или функция).                                                                                                                                                                |
| `captchaTexts`   | английский                      | Переведённые тексты CAPTCHA (`image.label`, `pow.working`, ...; см. `FormOptions`).                                                                                                                                                          |
| `contactUrl`     | нет                             | Ссылка для посетителя, считающего блокировку ошибочной: URL http(s) или mailto либо путь; всё остальное вызывает ошибку.                                                                                                                     |
| `showReason`     | `false`                         | Показывать код причины (`minutely_limit`, ...) на страницах и в JSON.                                                                                                                                                                        |
| `maxBodyBytes`   | `65536`                         | Максимальный размер считываемой формы проверки; на более крупную возвращается 413.                                                                                                                                                           |
| `skip`           | нет                             | `(req) => boolean`: запросы, которые файрвол не трогает, например проверка работоспособности (health check).                                                                                                                                 |
| `onError`        | простой ответ 500               | Только для `shieldonHandler`: что делать при сбое файрвола или хранилища. `shieldonMiddleware` вместо этого вызывает `next(error)`.                                                                                                          |

## Что делает middleware {#what-the-middleware-does}

- **Файрвол работает по принципу fail-closed.** При сбое
  хранилища запрос не пропускается без проверки: `shieldonHandler`
  отвечает 500 (и записывает имя и сообщение ошибки, но никогда не
  секрет, в стандартный поток ошибок), middleware для connect передаёт
  ошибку в `next(error)`, а `Shield.handle()` отклоняется до того, как
  что-либо будет отправлено.
- **Форма проверки** отправляется на `challengePath` со скрытым полем
  `return`, содержащим запрошенную страницу. Всё, что может увести за
  пределы сайта (`//host`, схема, обратная косая черта), заменяется на
  `/`, поэтому форма не является открытым перенаправлением. При решённой
  CAPTCHA возвращается 303 на эту страницу (или
  `{"passed": true, "redirect": ...}` для JSON-клиентов), при неверном
  ответе страница показывается снова с кодом 422 и новой CAPTCHA, а
  посетитель, заблокированный навсегда, получает страницу отказа без
  проверки CAPTCHA. Форма читается из запроса
  (`application/x-www-form-urlencoded`) или из `req.body`, если перед этим
  отработал парсер тела запроса.
- **Частота отправки формы проверки ограничена.** Каждый POST на
  `challengePath` засчитывается в `challengeLimit` клиента (по умолчанию
  10 в минуту, как `throttle:10,1` в PHP-пакете), каким бы ни был драйвер
  CAPTCHA. Без этого автоматический решатель мог бы решить CAPTCHA,
  получить доступ с обнулёнными счётчиками и начать снова, а драйверы
  reCAPTCHA и Turnstile обращались бы к Google или Cloudflare при каждой
  отправке. При превышении лимита клиент получает 429 с Retry-After, и
  его отправка не проверяется. Не отключайте лимит; при нескольких
  процессах передайте общее хранилище `counters`, чтобы они считали
  вместе.
- **Страницы никогда не кешируются** (`Cache-Control: no-store, private`)
  и показывают только `Verdict.visibleContext()`: сколько длится
  блокировка и позицию в очереди.
- **Один раз на запрос.** Запрос проходит через файрвол только
  один раз, даже если middleware используется на двух уровнях.
- **Стили CAPTCHA.** Если у драйвера есть стили (слайдер-пазл), они
  автоматически добавляются в `<style>` страницы.
- **Запускайте его первым**, до маршрутов и статических файлов, и для
  каждого запроса: этапы запросов сканеров и honeypot видят только то, что
  до них доходит.

## Чтение вердикта {#reading-the-verdict}

`verdictOf(req)` возвращает вердикт для запроса, пропущенного файрволом,
например чтобы записать его в журнал или пропустить лишнюю
работу для доверенных краулеров; для запроса, который файрвол не
проверял, возвращается `undefined`:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Самостоятельный ответ на вердикт {#answering-the-verdict-yourself}

Для собственных страниц обойдитесь без middleware: создайте `Visitor` с
помощью `VisitorFactory`, спросите `Firewall` и ответьте на вердикт:

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

Посетителю, отправленному на проверку, нужна форма:
`captcha.form(visitor, options)` возвращает её поля, а
`resolve.run(visitor, captcha, input)` проверяет отправленный ответ,
снимает временную блокировку и обнуляет счётчики. Ограничьте частоту
запросов к этому пути самостоятельно; middleware делает всё это за вас.

## См. также {#see-also}

- [Фреймворки](frameworks.md).
- [Принцип работы](how-it-works.md): этапы и вердикты.
- [Конфигурация](configuration.md#pages-and-translations): переводы
  страниц.
