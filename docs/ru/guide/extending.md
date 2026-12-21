# Расширение

[Вся документация](README.md)

Составные части Shieldon скрыты за небольшими контрактами, поэтому можно
добавлять собственные: этапы, драйверы CAPTCHA, настройки, хранилища,
каналы уведомлений и резолверы. На этой странице описан каждый из них и
то, чего от него ожидает файрвол.

## Собственный этап {#your-own-stage}

Реализуйте `Stage`: `inspect(visitor)` возвращает `Verdict`, чтобы
принять решение, или `null`, чтобы решение принял следующий этап, —
синхронно или в виде Promise. Присваивайте его вердиктам
`Reason.CustomRule` и указывайте в поле detail, какое правило сработало.
Если этап ведёт подсчёт для каждого посетителя (`Resettable`), добавьте
метод `reset(visitor)`, чтобы после решения CAPTCHA подсчёт начинался
заново.

```ts
import { Reason, Verdict, type Stage, type Visitor } from 'shieldon';

export class BlockWpLoginProbes implements Stage {
  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/wp-login.php')
      ? Verdict.deny(Reason.CustomRule, { detail: 'probe for WordPress' })
      : null;
  }
}
```

Если ни один этап не принял решения, вердикт конвейера —
`Verdict.undecided()`, действие которого — `Action.Allow`: проверяйте
вердикт через `isAllowed()` или его `action`, но никогда не сравнивайте его
с `Verdict.allow()`.

### Описание этапа {#describing-your-stage}

Статический метод `describe()`, возвращающий `StageDescription`, задаёт
этапу идентификатор, имя, описание того, что он решает и чего стоит, — всё
это читается без создания экземпляра этапа; по этому описанию `OrderJudge`
оценивает порядок:

```ts
import { Action, StageCost, StageDescription, StageKind } from 'shieldon';

export class BlockCountries {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'app.countries',
      name: 'Countries',
      description: 'Denies requests from the blocked countries. One GeoIP lookup in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  // inspect(visitor) { ... }
}
```

### Запрос блокировки {#asking-for-a-ban}

Этап может попросить файрвол заблокировать посетителя, как это делают
honeypot и запросы сканеров: верните
`Verdict.deny(reason, { ban: BanRequest.for(3600) })`
(или `BanRequest.forGood()`) и укажите в описании `bans: true`. Передайте
`Firewall` объект `RequestedBans`, чтобы такие блокировки сохранялись;
внутренний адрес никогда не блокируется.
`BanRequest.for(3600).waitingFor(3, 600)` ждёт третьего такого запроса с
адреса в течение 600 секунд; `RequestedBans` считает их в переданном ему
хранилище счётчиков (`{ counters }`), а без него блокирует при первом же
запросе. О блокировке отправляется [уведомление](alerts.md) вида
`stage_ban`.

## Собственная CAPTCHA {#your-own-captcha}

Реализуйте `CaptchaInterface`; см.
[Драйверы CAPTCHA](captcha.md#your-own-driver).

## Собственные настройки {#your-own-settings}

Добавьте собственные настройки в схему, чтобы `UpdateSettings` проверял и
сохранял их так же, как настройки Shieldon, а `Settings.resolve()`
приводил их к нужным типам:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Настройка имеет тип (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) и может
содержать диапазон (`min`, `max`), шаблон `pattern`, которому должна
соответствовать каждая строка, или список единственно допустимых значений
`choices`. Передайте одну и ту же схему в `UpdateSettings` и в
`Settings.resolve()`; см.
[Конфигурация](configuration.md#run-time-settings).

## Собственные хранилища {#your-own-stores}

Реализуйте контракты (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): каждый метод, выполняющий ввод-вывод,
возвращает Promise. Контрактные тесты в `test/contracts/` показывают, что
должен делать каждый из них.

- `Cache` поверх Redis или Memcached даёт `CacheCounterStore` и
  `CachedResolver` хранилище, общее для всех процессов; см.
  [Работа на нескольких серверах](several-servers.md).
- `AlertSender` — это собственный канал уведомлений; см.
  [Уведомления](alerts.md#other-channels).
- `EdgeBlocklist` — это собственный периферийный файрвол: передайте его в
  `EdgeSync` по имени наряду со встроенными.
- `AppRoutes` сообщает модулю запросов сканеров, какие пути обслуживает
  ваш маршрутизатор; см.
  [Запросы сканеров](scanner-probes.md#a-route-of-your-app-always-wins).

## См. также {#see-also}

- [Принцип работы](how-it-works.md): конвейер, в который встраивается ваш
  этап.
- [Компоненты правил](rule-components.md): проверка порядка, для которой
  используется описание вашего этапа, и этапы, собранные из данных.
