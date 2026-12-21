# Extension

[Toute la documentation](README.md)

Les éléments de Shieldon reposent sur de petits contrats, ce qui vous permet
d'ajouter les vôtres : étapes, pilotes CAPTCHA, paramètres, magasins, canaux
d'alerte et résolveurs. Cette page présente chacun d'eux, avec ce que le
pare-feu en attend.

## Votre propre étape {#your-own-stage}

Implémentez `Stage` : `inspect(visitor)` renvoie un `Verdict` pour trancher,
ou `null` pour laisser l'étape suivante décider, de manière synchrone ou sous
forme de Promise. Attribuez à ses verdicts `Reason.CustomRule` et indiquez
dans le détail quelle règle a correspondu. Ajoutez une méthode
`reset(visitor)` si elle compte par visiteur (`Resettable`), afin qu'un
CAPTCHA résolu remette son compteur à zéro.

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

Lorsqu'aucune étape ne tranche, le verdict du pipeline est
`Verdict.undecided()`, dont l'action est `Action.Allow` : testez un verdict
avec `isAllowed()` ou son `action`, jamais en le comparant à
`Verdict.allow()`.

### Décrire votre étape {#describing-your-stage}

Une méthode statique `describe()` renvoyant une `StageDescription` donne à
l'étape un identifiant, un nom, ce qu'elle décide et ce qu'elle coûte,
lisibles sans construire l'étape ; `OrderJudge` juge un ordre à partir de
cette description :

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

### Demander un bannissement {#asking-for-a-ban}

Une étape peut demander au pare-feu de bannir le visiteur, comme le font le
pot de miel et les sondes de scanners : renvoyez
`Verdict.deny(reason, { ban: BanRequest.for(3600) })`
(ou `BanRequest.forGood()`), et décrivez-la avec `bans: true`. Fournissez au
`Firewall` un `RequestedBans` pour les enregistrer ; une adresse interne n'est
jamais bannie. `BanRequest.for(3600).waitingFor(3, 600)` attend la troisième
requête de ce type provenant de l'adresse en moins de 600 secondes ;
`RequestedBans` les compte dans le magasin de compteurs que vous lui
fournissez (`{ counters }`), et bannit dès la première s'il n'en a pas. Le
bannissement fait l'objet d'une [alerte](alerts.md) de type `stage_ban`.

## Votre propre CAPTCHA {#your-own-captcha}

Implémentez `CaptchaInterface` ; consultez
[Pilotes CAPTCHA](captcha.md#your-own-driver).

## Vos propres paramètres {#your-own-settings}

Ajoutez vos propres paramètres au schéma, afin que `UpdateSettings` les
vérifie et les enregistre comme ceux de Shieldon et que `Settings.resolve()`
les type :

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Un paramètre est typé (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) et peut définir
un intervalle (`min`, `max`), un `pattern` auquel chaque chaîne doit
correspondre, ou les seules valeurs autorisées (`choices`). Fournissez le même
schéma à `UpdateSettings` et à `Settings.resolve()` ; consultez
[Configuration](configuration.md#run-time-settings).

## Vos propres magasins {#your-own-stores}

Implémentez les contrats (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`) : chaque méthode qui effectue des E/S renvoie
une Promise. Les tests de contrat sous `test/contracts/` montrent ce que
chacun doit faire.

- Un `Cache` au-dessus de Redis ou Memcached donne à `CacheCounterStore` et à
  `CachedResolver` un magasin partagé par tous les processus ; consultez
  [Fonctionnement sur plusieurs serveurs](several-servers.md).
- Un `AlertSender` est un canal de votre cru ; consultez
  [Alertes](alerts.md#other-channels).
- Un `EdgeBlocklist` est un pare-feu en périphérie de votre cru : fournissez-le
  à `EdgeSync` par son nom, à côté des pare-feu intégrés.
- Un `AppRoutes` indique aux sondes de scanners quels chemins votre routeur
  sert ; consultez
  [Sondes de scanners](scanner-probes.md#a-route-of-your-app-always-wins).

## Voir aussi {#see-also}

- [Fonctionnement](how-it-works.md) : le pipeline que rejoint votre étape.
- [Composants de règles](rule-components.md) : la vérification de l'ordre
  qu'alimente la description de votre étape, et les étapes construites à
  partir de données.
