# Regelkomponenten

[Gesamte Dokumentation](README.md)

Im PHP-Paket legt die Seite „Regelkomponenten“ des Admin-Panels die
Reihenfolge der Inspektionsstufen fest, schaltet sie ein und aus, prüft jede
Reihenfolge vor dem Speichern, erstellt neue Komponenten ohne Code und testet
eine Anfrage gegen die Pipeline. Das Panel wurde nicht portiert, wohl aber
jeder Baustein dahinter. Diese Seite behandelt die Stufen-IDs, die
Reihenfolgeprüfung, aus Daten erstellte Komponenten, das Testen einer
Anfrage und das Speichern einer Reihenfolge als Laufzeiteinstellung. Zu den
Stufen selbst siehe [Funktionsweise](how-it-works.md).

## Stufen-IDs {#stage-ids}

Jede Stufe, die sich selbst beschreibt (`static describe()`, siehe
[Erweitern](extending.md#describing-your-stage)), hat eine ID, eine Art
(Regel, Filter oder benutzerdefiniert), die Entscheidungen, die sie treffen
kann, und ihre Kosten pro Anfrage (Prüfung im Arbeitsspeicher, ein
Store-Lookup, Zähler-Schreibvorgänge oder DNS-Lookups). Die eingebauten IDs
sind `ip`, `rule_list`, `trusted_bots`, `honeypot`, `probes`, `user_agent`,
`header`, `rdns`, `frequency`, `cookie`, `referer`, `multi_session` und
`session_limit`; die ID einer Komponente lautet `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## Die Reihenfolgeprüfung {#the-order-check}

`OrderJudge` prüft eine Reihenfolge und listet seine Befunde auf, jeweils als
`OrderFinding` mit einem `problem`, der verantwortlichen Stufe `stage` und der
beteiligten anderen Stufe `other`; `isError()` gibt an, ob es sich um einen
Fehler oder eine Warnung handelt. Prüfen Sie die Reihenfolge Ihrer Pipeline
in einem Test oder beim Start. Ein `PipelineLayout` enthält die Stufen in
ihrer Reihenfolge, jede ein- oder ausgeschaltet:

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

Einige Regeln gelten für jede Stufe, anhand dessen, was sie laut eigener
Beschreibung tut:

| Befund                                                                                                    | Art                                                                                          | Begründung                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eine Stufe, die zulassen kann, läuft nach einem Filter                                                    | Fehler bei Shieldons eigenen Stufen, Warnung bei einer Komponente oder einer Anwendungsstufe | Der durchgelassene Besucher wird zuerst gezählt und unter Umständen herausgefordert. Bei einer Komponente kann das beabsichtigt sein (alle zählen, danach eine API an der Cookie-Prüfung vorbeilassen). |
| Eine Stufe, die ablehnt oder herausfordert (kein Filter und kann nicht zulassen), läuft nach einem Filter | Warnung                                                                                      | Die Anfrage wird zuerst gezählt, und der Filter kann sie stattdessen herausfordern oder sperren.                                                                                                        |
| Ein DNS-Lookup, der nicht zulassen kann, läuft vor einer günstigeren Stufe, die ablehnt                   | Warnung                                                                                      | Eine Anfrage, die die günstige Stufe ohnehin abgelehnt hätte, kostet einen Lookup.                                                                                                                      |
| Alle Stufen sind ausgeschaltet                                                                            | Warnung                                                                                      | Jede Anfrage wird durchgelassen.                                                                                                                                                                        |

Weitere Prüfungen schützen anhand der ID das, was Administratoren von
Shieldons eigenen Stufen erwarten:

| Befund                                                                                                                                                                                         | Art                                                                                                 | Begründung                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Die gespeicherten Regeln (`rule_list`) laufen nach einer blockierenden Stufe (kein Filter), außer der IP-Regel und einer Stufe, die zulassen kann (nächste Zeile)                              | Fehler                                                                                              | Eine mit `AllowIp` zugelassene Adresse kann trotzdem blockiert werden.                                |
| Eine Stufe, die zulassen kann, außer der IP-Regel, läuft vor den gespeicherten Regeln                                                                                                          | Fehler bei den vertrauenswürdigen Crawlern, Warnung bei einer Komponente oder einer Anwendungsstufe | Wen sie durchlässt, der umgeht die manuellen und temporären Sperren.                                  |
| Die IP-Regel (`ip`) läuft nach einer blockierenden Stufe, außer den gespeicherten Regeln                                                                                                       | Fehler                                                                                              | Ihre Zulassungsliste hat keinen Vorrang mehr.                                                         |
| Die gespeicherten Regeln laufen vor der IP-Regel                                                                                                                                               | Warnung                                                                                             | Eine Sperre hat Vorrang vor der IP-Zulassungsliste.                                                   |
| Eine Komponente oder eine Anwendungsstufe, die zulassen kann, läuft vor der IP-Regel                                                                                                           | Warnung                                                                                             | Wen sie durchlässt, der umgeht die IP-Ablehnungsliste.                                                |
| Eine blockierende Stufe (kein Filter), die nicht zulassen kann, außer der IP-Regel, den gespeicherten Regeln und einer Stufe, die Sperren anfordert, läuft vor den vertrauenswürdigen Crawlern | Warnung                                                                                             | Eine echte Suchmaschine, auf die sie zutrifft, wird blockiert, bevor sie verifiziert ist.             |
| Eine Stufe, die Sperren anfordert (der Honeypot, die Scanner-Probes), läuft vor einer Stufe, die zulassen kann, außer der IP-Regel und den gespeicherten Regeln                                | Warnung                                                                                             | Wen jene Stufe durchlassen würde, etwa ein vertrauenswürdiger Crawler, der wird stattdessen gesperrt. |
| Das Online-Limit läuft ohne den Frequenzfilter davor                                                                                                                                           | Warnung                                                                                             | Ein Bot, der sein Cookie verwirft, belegt bei jeder Anfrage einen Platz.                              |
| Die gespeicherten Regeln sind ausgeschaltet, während temporäre Sperren aktiv sind                                                                                                              | Warnung                                                                                             | Sperren werden gespeichert, aber nichts setzt sie um.                                                 |

Halten Sie daher den [Honeypot](honeypot.md#where-it-sits-in-the-order) und
die [Scanner-Probes](scanner-probes.md#hits-that-do-not-ban) unterhalb der
IP-Regel, der gespeicherten Regeln und der vertrauenswürdigen Crawler, so wie
in der Reihenfolge, mit der Shieldon ausgeliefert wird.
`orderProblemNeedsConfirmation(problem)` benennt die Befunde, die die Firewall
lockern (alle Stufen aus, die gespeicherten Regeln aus, während temporäre
Sperren aktiv sind, eine Komponente oder Anwendungsstufe, die zulassen kann,
vor den gespeicherten Regeln oder der IP-Regel), damit eine eigene
Admin-Oberfläche erneut nach dem Passwort fragen kann, bevor sie eine solche
Reihenfolge speichert.

## Aus Daten erstellte Komponenten {#components-built-from-data}

Eine Komponente ist eine Stufe, die aus Daten statt aus Code entsteht: ein
Name, ihr Zweck, eine bis 20 Bedingungen und die Angabe, ob eine Anfrage alle
oder nur eine davon erfüllen muss, und dann wird sie zugelassen, abgelehnt
oder herausgefordert. Eine Bedingung liest den Pfad, die Methode, einen
Header (wird gesendet, ist, enthält), den User-Agent (enthält, ist) oder die
Adresse (in einem IPv4- oder IPv6-Bereich) und lässt sich negieren. Bewahren
Sie Komponenten in einem eigenen Store auf (die Struktur entspricht der
Tabelle `shieldon_components` des PHP-Pakets) und führen Sie jede als
`ComponentStage` aus:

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

`Component.fromArray()` wirft `InvalidComponentError` mit dem Namen des
fehlerhaften Feldes (`conditions.2.value`), wenn die Daten nicht passen, sodass
eine von Hand bearbeitete Zeile nie stillschweigend zu einer schwächeren Regel
wird. Eine von einer Komponente blockierte Anfrage erhält den Grund
`custom_rule`, mit dem Namen der Komponente als Detail.

### Wie ein Pfad abgeglichen wird {#how-a-path-is-matched}

- Der Pfad einer Anfrage wird auf zwei Arten gelesen, beide einmal
  dekodiert: so, wie ein Router ihn abgleicht (`visitor.routerPath`: der
  abschließende `/` entfernt, ein führendes `//`, `.`, `..` und ein kodierter
  `/` beibehalten), und aufgelöst (`visitor.normalizedPath`, mit diesen
  zusammengefasst). So sind `/%61dmin` und `/admin/` in beiden Fällen
  `/admin`, während `/x/../admin`, `//admin` und `/admin%2F` für einen Router
  andere Routen sind und aufgelöst `/admin`. „Beginnt mit“ zählt ein leeres
  Segment nie als unterhalb des Pfades, daher liegt `/webhooks//x` nicht unter
  `/webhooks`.
- Eine Komponente, die ablehnt oder herausfordert, trifft zu, wenn ihre
  Bedingungen für eine der beiden Lesarten gelten, sodass `/x/../admin` von
  einer Ablehnung für `/admin` weiterhin blockiert wird; eine Komponente, die
  zulässt, trifft nur zu, wenn sie für beide gelten, sodass sich
  `/x/../webhooks` oder `/webhooks/../admin` keine für `/webhooks`
  geschriebene Zulassung ausleihen können. Eine negierte Pfadbedingung folgt
  derselben Regel: Eine Ablehnung für „POST und nicht `/api`“ blockiert
  `POST /login/../api`.
- Der Pfad einer Bedingung wird aufgelöst geschrieben (`%`-Escapes, `//`,
  `.`, `..` und ein abschließender `/` werden abgewiesen).
- „Ist“ vergleicht den gesamten Pfad; „beginnt mit“ endet an einer
  Segmentgrenze, sodass `/webhooks` auf `/webhooks` und `/webhooks/github`
  zutrifft, aber nicht auf `/webhooksevil`; ein `*` in einem Muster steht für
  eine beliebige Zeichenfolge, `/` eingeschlossen.
- Die Methode `GET` trifft auch auf `HEAD` zu.

Es gibt keine regulären Ausdrücke, daher lässt sich keine Bedingung langsam
machen; ein Muster enthält höchstens 8 `*`. Komponenten können weder den
Query-String noch den Body lesen (ein `Visitor` enthält beides nicht). Für
alles, was eine Bedingung nicht ausdrücken kann, schreiben Sie eine
[eigene Stufe](extending.md#your-own-stage).

## Eine Anfrage testen {#try-a-request}

`PipelineTrial` schickt eine Beispielanfrage durch ein Layout und gibt an,
welche Stufe sie entscheiden würde und warum. Nur die im Arbeitsspeicher
prüfenden Stufen laufen (die IP-, User-Agent- und Header-Regeln, die
Komponenten und eine Anwendungsstufe, die das von sich angibt): Die
gespeicherten Regeln, die vertrauenswürdigen Crawler, die Reverse-DNS-Regel,
der Honeypot, die Scanner-Probes und die Filter werden übersprungen, sodass ein Test
nichts zählt, nichts speichert und nichts nachschlägt. Sie übergeben eine
Funktion, die die Stufe zu einem Eintrag erstellt:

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

`result.steps` listet jede Stufe mit ihrem Ergebnis auf: `passed`, `decided`,
`skipped`, `off` oder `not_reached`.

## Eine Reihenfolge speichern {#storing-an-order}

Damit Administratoren die Reihenfolge ohne Deployment ändern können,
speichern Sie sie als Laufzeiteinstellungen über Ihrer konfigurierten
Reihenfolge. `ArrangePipeline` prüft die neue Reihenfolge und weist eine
Reihenfolge mit einem Fehler ab (`PipelineRefusedError`, mit den Befunden);
andernfalls speichert es über `UpdateSettings` nur die Abweichungen von der
Konfiguration (`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`):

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

Erstellen Sie auf jedem Server das Layout mit den gespeicherten Einstellungen
als viertem Argument (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) und bauen Sie die Pipeline aus
`layout.enabled()` auf, und zwar erneut, sobald `SettingsUpdated` eine
Änderung meldet. Eine ausgeschaltete Stufe wird nie instanziiert, sodass ihr
Konstruktor nichts kostet.

## Siehe auch {#see-also}

- [Funktionsweise](how-it-works.md): die Stufen und ihre Entscheidungen.
- [Erweitern](extending.md): eigene Stufen, die sich gegenüber der
  Reihenfolgeprüfung selbst beschreiben.
- [Konfiguration](configuration.md#run-time-settings): die Einstellungen, in
  denen die Reihenfolge gespeichert wird.
