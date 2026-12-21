# Estensione

[Tutta la documentazione](README.md)

I componenti di Shieldon poggiano su piccoli contratti, quindi puoi
aggiungere i tuoi: fasi, driver CAPTCHA, impostazioni, store, canali di
avviso e resolver. Questa pagina li tratta uno per uno, con ciò che il
firewall si aspetta da ciascuno.

## Una fase personalizzata {#your-own-stage}

Implementa `Stage`: `inspect(visitor)` restituisce un `Verdict` per
decidere, oppure `null` per lasciare decidere alla fase successiva, in modo
sincrono o come Promise. Assegna ai suoi verdetti `Reason.CustomRule` e
indica nel dettaglio quale regola ha trovato corrispondenza. Aggiungi un
metodo `reset(visitor)` se conta per visitatore (`Resettable`), così un
CAPTCHA risolto fa ripartire il conteggio da zero.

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

Quando nessuna fase decide, il verdetto della pipeline è
`Verdict.undecided()`, la cui azione è `Action.Allow`: verifica un verdetto
con `isAllowed()` o con la sua `action`, mai confrontandolo con
`Verdict.allow()`.

### Descrivere la tua fase {#describing-your-stage}

Un metodo statico `describe()` che restituisce una `StageDescription`
assegna alla fase un id, un nome, ciò che decide e quanto costa, leggibili
senza costruire la fase; `OrderJudge` valuta un ordine in base a essa:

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

### Richiedere un ban {#asking-for-a-ban}

Una fase può chiedere al firewall di bannare il visitatore, come fanno
l'honeypot e le sonde degli scanner: restituisci
`Verdict.deny(reason, { ban: BanRequest.for(3600) })`
(oppure `BanRequest.forGood()`) e descrivila con `bans: true`. Passa al
`Firewall` un `RequestedBans` per salvarli; un indirizzo interno non viene
mai bannato. `BanRequest.for(3600).waitingFor(3, 600)` attende la terza
richiesta di questo tipo dallo stesso indirizzo entro 600 secondi;
`RequestedBans` le conta nello store dei contatori che gli fornisci
(`{ counters }`), e senza di esso banna alla prima. Il ban viene
segnalato tramite [avviso](alerts.md) come `stage_ban`.

## Un CAPTCHA personalizzato {#your-own-captcha}

Implementa `CaptchaInterface`; consulta [Driver CAPTCHA](captcha.md#your-own-driver).

## Impostazioni personalizzate {#your-own-settings}

Aggiungi le tue impostazioni allo schema, così `UpdateSettings` le
controlla e le salva come quelle di Shieldon e `Settings.resolve()` ne
assegna il tipo:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Un'impostazione ha un tipo (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) e può avere un
intervallo (`min`, `max`), un `pattern` a cui ogni stringa deve
corrispondere, oppure le sole `choices` ammesse. Passa lo stesso schema a
`UpdateSettings` e a `Settings.resolve()`; consulta
[Configurazione](configuration.md#run-time-settings).

## Store personalizzati {#your-own-stores}

Implementa i contratti (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): ogni metodo che esegue I/O restituisce una
Promise. I test dei contratti in `test/contracts/` mostrano cosa deve fare
ciascuno.

- Una `Cache` su Redis o Memcached fornisce a `CacheCounterStore` e a
  `CachedResolver` uno store condiviso da ogni processo; consulta
  [Esecuzione su più server](several-servers.md).
- Un `AlertSender` è un tuo canale di avviso; consulta
  [Avvisi](alerts.md#other-channels).
- Un `EdgeBlocklist` è un tuo firewall edge: passalo a `EdgeSync` per nome,
  accanto a quelli integrati.
- Un `AppRoutes` indica alle sonde degli scanner quali percorsi serve il
  tuo router; consulta [Sonde degli scanner](scanner-probes.md#a-route-of-your-app-always-wins).

## Vedi anche {#see-also}

- [Come funziona](how-it-works.md): la pipeline a cui si unisce la tua fase.
- [Componenti delle regole](rule-components.md): il controllo dell'ordine
  alimentato dalla descrizione della tua fase, e le fasi costruite dai dati.
