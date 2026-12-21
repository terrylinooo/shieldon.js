# Erweitern

[Gesamte Dokumentation](README.md)

Die Bausteine von Shieldon stehen hinter kleinen Verträgen, sodass Sie
eigene hinzufügen können: Stufen, CAPTCHA-Treiber, Einstellungen, Stores,
Benachrichtigungskanäle und Resolver. Diese Seite behandelt jeden davon
und beschreibt, was die Firewall von ihnen erwartet.

## Ihre eigene Stufe {#your-own-stage}

Implementieren Sie `Stage`: `inspect(visitor)` gibt ein `Verdict` zurück,
um zu entscheiden, oder `null`, um die Entscheidung der nächsten Stufe zu
überlassen – synchron oder als Promise. Geben Sie ihren Entscheidungen
`Reason.CustomRule` mit und nennen Sie im Detail die ausgelöste Regel.
Fügen Sie eine Methode `reset(visitor)` hinzu, wenn die Stufe pro Besucher
zählt (`Resettable`), damit ein gelöstes CAPTCHA ihren Zähler zurücksetzt.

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

Wenn keine Stufe entscheidet, lautet die Entscheidung der Pipeline
`Verdict.undecided()`, deren Aktion `Action.Allow` ist: Prüfen Sie eine
Entscheidung mit `isAllowed()` oder anhand seiner `action`, niemals durch einen
Vergleich mit `Verdict.allow()`.

### Ihre Stufe beschreiben {#describing-your-stage}

Eine statische Methode `describe()`, die eine `StageDescription`
zurückgibt, verleiht der Stufe eine ID, einen Namen, eine Angabe darüber,
was sie entscheidet und was sie kostet – gelesen, ohne die Stufe zu
instanziieren; `OrderJudge` bewertet eine Reihenfolge anhand dieser
Angaben:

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

### Eine Sperre anfordern {#asking-for-a-ban}

Eine Stufe kann die Firewall bitten, den Besucher zu sperren, wie es der
Honeypot und die Scanner-Probes tun: Geben Sie
`Verdict.deny(reason, { ban: BanRequest.for(3600) })` (oder
`BanRequest.forGood()`) zurück und beschreiben Sie die Stufe mit
`bans: true`. Übergeben Sie der `Firewall` ein `RequestedBans`, das die
Sperren speichert; eine interne Adresse wird niemals gesperrt.
`BanRequest.for(3600).waitingFor(3, 600)` wartet auf die dritte derartige
Anfrage von derselben Adresse innerhalb von 600 Sekunden; `RequestedBans`
zählt sie in dem Zähler-Store, den Sie ihm übergeben (`{ counters }`), und
sperrt ohne einen solchen bereits bei der ersten. Die Sperre löst eine
[Benachrichtigung](alerts.md) als `stage_ban` aus.

## Ihr eigenes CAPTCHA {#your-own-captcha}

Implementieren Sie `CaptchaInterface`; siehe
[CAPTCHA-Treiber](captcha.md#your-own-driver).

## Ihre eigenen Einstellungen {#your-own-settings}

Fügen Sie dem Schema eigene Einstellungen hinzu, damit `UpdateSettings`
sie wie die von Shieldon prüft und speichert und `Settings.resolve()` sie
typisiert:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Eine Einstellung hat einen Typ (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) und kann einen
Wertebereich (`min`, `max`), ein `pattern`, dem jeder String entsprechen
muss, oder die einzig zulässigen Werte (`choices`) festlegen. Übergeben
Sie dasselbe Schema an `UpdateSettings` und an `Settings.resolve()`; siehe
[Konfiguration](configuration.md#run-time-settings).

## Ihre eigenen Stores {#your-own-stores}

Implementieren Sie die Verträge (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): Jede Methode, die I/O ausführt, gibt ein
Promise zurück. Die Vertragstests unter `test/contracts/` zeigen, was
jede Implementierung leisten muss.

- Ein `Cache` über Redis oder Memcached gibt `CacheCounterStore` und
  `CachedResolver` einen Store, den alle Prozesse teilen; siehe
  [Betrieb auf mehreren Servern](several-servers.md).
- Ein `AlertSender` ist ein eigener Benachrichtigungskanal; siehe
  [Benachrichtigungen](alerts.md#other-channels).
- Eine `EdgeBlocklist` ist eine eigene Edge-Firewall: Übergeben Sie sie
  `EdgeSync` unter einem Namen, neben den eingebauten.
- Ein `AppRoutes` teilt den Scanner-Probes mit, welche Pfade Ihr Router
  bedient; siehe
  [Scanner-Probes](scanner-probes.md#a-route-of-your-app-always-wins).

## Siehe auch {#see-also}

- [Funktionsweise](how-it-works.md): die Pipeline, in die sich Ihre Stufe
  einreiht.
- [Regelkomponenten](rule-components.md): die Reihenfolgeprüfung, die die
  Beschreibung Ihrer Stufe auswertet, und aus Daten erstellte Stufen.
