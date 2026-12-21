# Extending

[All documentation](README.md)

Shieldon's pieces sit behind small contracts, so you can add your own:
stages, CAPTCHA drivers, settings, stores, alert channels and resolvers.
This page covers each, with what the firewall expects of them.

## Your own stage

Implement `Stage`: `inspect(visitor)` returns a `Verdict` to decide, or
`null` to let the next stage decide, synchronously or as a Promise. Give
its verdicts `Reason.CustomRule` and say which rule matched in the
detail. Add a `reset(visitor)` method if it counts per visitor
(`Resettable`), so a solved CAPTCHA starts its count over.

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

When no stage decides, the pipeline's verdict is `Verdict.undecided()`,
whose action is `Action.Allow`: test a verdict with `isAllowed()` or its
`action`, never by comparing it with `Verdict.allow()`.

### Describing your stage

A static `describe()` returning a `StageDescription` gives the stage an
id, a name, what it decides and what it costs, read without building the
stage; `OrderJudge` judges an order by it:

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

### Asking for a ban

A stage can ask the firewall to ban the visitor, as the honeypot and the
scanner probes do: return `Verdict.deny(reason, { ban: BanRequest.for(3600) })`
(or `BanRequest.forGood()`), and describe it with `bans: true`. Give the
`Firewall` a `RequestedBans` to store them; an internal address is never
banned. `BanRequest.for(3600).waitingFor(3, 600)` waits for the third
such request from the address within 600 seconds; `RequestedBans` counts
them in the counter store you give it (`{ counters }`), and bans at the
first without one. The ban is [alerted](alerts.md) as `stage_ban`.

## Your own CAPTCHA

Implement `CaptchaInterface`; see [CAPTCHA drivers](captcha.md#your-own-driver).

## Your own settings

Add settings of your own to the schema, so `UpdateSettings` checks and
stores them like Shieldon's and `Settings.resolve()` types them:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

A setting is typed (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) and may hold
a range (`min`, `max`), a `pattern` every string must match, or the only
`choices` allowed. Give the same schema to `UpdateSettings` and to
`Settings.resolve()`; see
[Configuration](configuration.md#run-time-settings).

## Your own stores

Implement the contracts (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): every method that does I/O returns a
Promise. The contract tests under `test/contracts/` show what each must
do.

- A `Cache` over Redis or Memcached gives `CacheCounterStore` and
  `CachedResolver` a store every process shares; see
  [Running on several servers](several-servers.md).
- An `AlertSender` is a channel of your own; see
  [Alerts](alerts.md#other-channels).
- An `EdgeBlocklist` is an edge firewall of your own: give it to
  `EdgeSync` by name, next to the built-in ones.
- An `AppRoutes` tells the scanner probes which paths your router serves;
  see [Scanner probes](scanner-probes.md#a-route-of-your-app-always-wins).

## See also

- [How it works](how-it-works.md): the pipeline your stage joins.
- [Rule components](rule-components.md): the order check your stage's
  description feeds, and stages built from data.
