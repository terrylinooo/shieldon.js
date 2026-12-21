# Rule components

[All documentation](README.md)

In the PHP package, the admin panel's Rule components page orders the
inspection stages, switches them on and off, judges every order before it
is saved, builds new components without code, and tries a request against
the pipeline. The panel is not ported, but every piece behind it is. This
page covers the stage ids, the order check, components built from data,
trying a request, and storing an order as a run-time setting. For the
stages themselves, see [How it works](how-it-works.md).

## Stage ids

Every stage that describes itself (`static describe()`, see
[Extending](extending.md#describing-your-stage)) has an id, a kind
(rule, filter or custom), the verdicts it can give and what it costs on a
request (checked in memory, one store lookup, counter writes or DNS
lookups). The built-in ids are `ip`, `rule_list`, `trusted_bots`,
`honeypot`, `probes`, `user_agent`, `header`, `rdns`, `frequency`,
`cookie`, `referer`, `multi_session` and `session_limit`; a component's id
is `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## The order check

`OrderJudge` judges an order and lists what it finds, each an
`OrderFinding` with a `problem`, the `stage` at fault and the `other`
stage involved; `isError()` says whether it is an error or a warning.
Judge the order of your pipeline in a test or at start-up. A
`PipelineLayout` holds the stages in order, each switched on or off:

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

Some rules apply to any stage, from what it says it does:

| Finding                                                                                     | Kind                                                                     | Why                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A stage that can allow runs below a filter                                                  | error for Shieldon's own stages, warning for a component or an app stage | The visitor it lets through is counted, and may be challenged, first. A component may mean it (count everyone, then let an API past the cookie check). |
| A stage that denies or challenges (not a filter, and that cannot allow) runs below a filter | warning                                                                  | The request is counted first, and the filter may challenge or ban it instead.                                                                          |
| A DNS lookup that cannot allow runs before a cheaper stage that denies                      | warning                                                                  | The request the cheap stage would deny costs a lookup.                                                                                                 |
| Every stage is off                                                                          | warning                                                                  | Every request is let through.                                                                                                                          |

Others guard what an administrator expects of Shieldon's own stages, by
their id:

| Finding                                                                                                                                                       | Kind                                                                    | Why                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| The stored rules (`rule_list`) run below a stage that blocks (not a filter), other than the IP rule and a stage that can allow (the next row)                 | error                                                                   | An address allowed with `AllowIp` can still be blocked.                        |
| A stage that can allow, other than the IP rule, runs above the stored rules                                                                                   | error for the trusted crawlers, warning for a component or an app stage | Who it lets in skips the manual and temporary bans.                            |
| The IP rule (`ip`) runs below a stage that blocks, other than the stored rules                                                                                | error                                                                   | Its allow list no longer wins.                                                 |
| The stored rules run above the IP rule                                                                                                                        | warning                                                                 | A ban wins over the IP allow list.                                             |
| A component or an app stage that can allow runs above the IP rule                                                                                             | warning                                                                 | Who it lets in skips the IP deny list.                                         |
| A stage that blocks (not a filter) and cannot allow, other than the IP rule, the stored rules and a stage that asks for bans, runs above the trusted crawlers | warning                                                                 | A real search engine it matches is blocked before it is verified.              |
| A stage that asks for bans (the honeypot, the scanner probes) runs above a stage that can allow, other than the IP rule and the stored rules                  | warning                                                                 | Whoever that stage would let in, such as a trusted crawler, is banned instead. |
| The online limit runs without the frequency filter above it                                                                                                   | warning                                                                 | A bot dropping its cookie takes a seat on every request.                       |
| The stored rules are off while temporary bans are on                                                                                                          | warning                                                                 | Bans are stored and nothing acts on them.                                      |

So keep the [honeypot](honeypot.md#where-it-sits-in-the-order) and the
[scanner probes](scanner-probes.md#hits-that-do-not-ban) below the IP
rule, the stored rules and the trusted crawlers, as in the order Shieldon
ships. `orderProblemNeedsConfirmation(problem)` names the findings that
loosen the firewall (every stage off, the stored rules off while
temporary bans are on, a component or an app stage that can allow placed
above the stored rules or the IP rule), for an admin screen of yours to
ask for the password again before it saves such an order.

## Components built from data

A component is a stage built from data rather than code: a name, what it
is for, one to 20 conditions, and whether a request must meet all of them
or any, then allow, deny or challenge it. A condition reads the path, the
method, a header (is sent, is, contains), the user agent (contains, is) or
the address (in an IPv4 or IPv6 range), and can be negated. Keep them in a
store of yours (the shape is that of the PHP package's
`shieldon_components` table) and run each as a `ComponentStage`:

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

`Component.fromArray()` throws `InvalidComponentError` naming the field at
fault (`conditions.2.value`) when the data does not fit, so a row edited
by hand never quietly becomes a weaker rule. A request a component blocks
gets the reason `custom_rule`, with the component's name as the detail.

### How a path is matched

- A request's path is read two ways, both decoded once: as a router
  matches it (`visitor.routerPath`: the trailing `/` trimmed, a leading
  `//`, `.`, `..` and an encoded `/` kept), and resolved
  (`visitor.normalizedPath`, with them collapsed). So `/%61dmin` and
  `/admin/` are `/admin` either way, while `/x/../admin`, `//admin` and
  `/admin%2F` are other routes to a router and `/admin` resolved.
  "Starts with" never counts an empty segment as below the path, so
  `/webhooks//x` is not under `/webhooks`.
- A component that denies or challenges matches when its conditions hold
  on either reading, so `/x/../admin` is still blocked by a deny on
  `/admin`; one that allows matches only when they hold on both, so
  `/x/../webhooks` or `/webhooks/../admin` cannot borrow an allow written
  for `/webhooks`. A negated path condition follows the same rule: a deny
  on "POST and not `/api`" blocks `POST /login/../api`.
- A condition's path is written resolved (`%`-escapes, `//`, `.`, `..` and
  a trailing `/` are refused).
- "Is" compares the whole path; "starts with" stops at a segment, so
  `/webhooks` matches `/webhooks` and `/webhooks/github` but not
  `/webhooksevil`; a pattern's `*` stands for any run of characters,
  `/` included.
- A method of `GET` also matches `HEAD`.

There are no regular expressions, so a condition cannot be made slow; a
pattern holds at most 8 `*`. Components cannot read the query string or
the body (a `Visitor` holds neither). For anything a condition cannot
express, write a [stage of your own](extending.md#your-own-stage).

## Try a request

`PipelineTrial` runs a sample request through a layout and says which
stage would decide it and why. Only the stages checked in memory run (the
IP, user agent and header rules, the components, and an app's stage that
says so): the stored rules, the trusted crawlers, the reverse DNS rule,
the honeypot, the probes and the filters are skipped, so a try counts,
stores and looks up nothing. You give it a function that builds the stage
of an entry:

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

`result.steps` lists every stage with its outcome: `passed`, `decided`,
`skipped`, `off` or `not_reached`.

## Storing an order

To let an administrator change the order without a deploy, store it as
run-time settings over your configured order. `ArrangePipeline` judges
the new order and refuses one with an error (`PipelineRefusedError`,
with the findings); otherwise it stores only what differs from the
configuration (`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`)
through `UpdateSettings`:

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

On each server, build the layout with the stored settings as its fourth
argument (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) and build the pipeline from
`layout.enabled()`, again whenever `SettingsUpdated` says they changed.
A stage that is off is never built, so its constructor costs nothing.

## See also

- [How it works](how-it-works.md): the stages and their verdicts.
- [Extending](extending.md): stages of your own, which describe
  themselves to the order check.
- [Configuration](configuration.md#run-time-settings): the settings the
  order is stored in.
