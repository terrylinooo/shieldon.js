# Extending

[All documentation](README.md)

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
banned.

## Your own CAPTCHA

Implement `CaptchaInterface`; see [CAPTCHA drivers](captcha.md#your-own-driver).

## Your own stores

Implement the contracts (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): every method that does I/O returns a
Promise. The contract tests under `test/contracts/` show what each must
do.

## See also

- [How it works](how-it-works.md): the pipeline your stage joins.
