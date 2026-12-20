# Run-time settings and actions

[All documentation](README.md)

The PHP package's admin panel changes the firewall at run time: it bans
and allows addresses, and edits the limits without a deploy. The panel is
part of the Laravel integration and is not ported, but what it calls is:
the actions, the settings and their schema. Build your own admin screen,
CLI or API on them.

## Actions

Each action is a class with one `run()` method, given the stores and,
optionally, an `EventDispatcher` that hears what it did:

| Action             | What it does                                                                             | Event             |
| ------------------ | ---------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Bans an address, for `seconds` or for good. A CAPTCHA cannot lift it. Replaces an allow. | `IpBanned`        |
| `UnbanIp`          | Lifts the ban of an address, temporary or permanent; leaves an allow alone.              | `IpUnbanned`      |
| `AllowIp`          | Allows an address, for `seconds` or for good: it skips every stage after `RuleListRule`. | `IpAllowed`       |
| `RevokeAllow`      | Takes the allow of an address back; leaves a ban alone.                                  | `AllowRevoked`    |
| `ResetCounters`    | Starts the filter counts of an address over, as a solved CAPTCHA does.                   | `CountersReset`   |
| `PruneExpired`     | Deletes expired rules and logs older than the retention. A scheduled job.                | `ExpiredPruned`   |
| `ResolveChallenge` | Checks a challenged visitor's answer (the middleware calls it).                          | `CaptchaPassed`   |
| `UpdateSettings`   | Stores run-time settings, checked against the schema.                                    | `SettingsUpdated` |
| `ArrangePipeline`  | Stores a new order of the stages, refused when `OrderJudge` finds an error.              | `SettingsUpdated` |
| `KeepOffEdge`      | Adds addresses to the `edge.never_block` setting, so the next edge sync removes them.    | `SettingsUpdated` |
| `SyncEdge`         | Pushes the permanent bans to the edge firewalls and records the run.                     | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

An address is accepted in any spelling and stored canonical
(`2001:DB8::1` as `2001:db8::1`); an invalid one, or a length outside one
second to a hundred years, rejects with `InvalidArgumentError`.

## Settings

`Settings.resolve(staticConfig, stored, schema)` layers the stored
settings (a `SettingsRepository`) over your static configuration, nested
by key segment, and types every key the schema knows: an environment
string such as `"60"` becomes `60`, `"false"` becomes `false`. A value
that does not fit its setting is refused with an `InvalidSettingError`
naming the setting (`error.key`), rather than skipped, so a store edited
by hand never quietly weakens the firewall.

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

- `SettingsSchema.defaults()` lists the keys an administrator may change
  (the IP lists, the filters' limits, the bans, the honeypot and probe
  bans, the CAPTCHA driver's name, the pages, the log retention, the
  alerts' kinds, the edge setup and the pipeline order). Anything that
  names a class, a connection or a file stays static on purpose. Add your
  own with `schema.with(new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }))`.
- `UpdateSettings` checks the whole result before anything is written (a
  range typed wrong, escalation windows the wrong way round), and passes
  it to your `check` callback for what only your app can tell. Nothing is
  written or announced when a value is refused.
- **Credentials.** The edge providers' secrets
  (`edge.providers.cloudflare.api_token`, ...) may be stored, sealed by a
  `SecretBox` you give `UpdateSettings` as `secrets`; without one they are
  refused. `await settings.secret(key, box)` opens one into a `Secret`.
  A `SecretBox` is two methods, `seal()` and `open()`, for example
  AES-256-GCM with `node:crypto` and a key from your secret manager; an
  `open()` that cannot authenticate a value throws
  `UnreadableSecretError.sealedElsewhere()`, whose message names the
  setting, never the value.

## See also

- [How it works](how-it-works.md#bans).
- [Storage](storage.md): the settings store.
