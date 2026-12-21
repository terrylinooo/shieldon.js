# Extensión

[Toda la documentación](README.md)

Las piezas de Shieldon se apoyan en contratos pequeños, así que puedes
añadir las tuyas: etapas, controladores CAPTCHA, ajustes, almacenes,
canales de alerta y resolutores. Esta página cubre cada uno, junto con lo
que el firewall espera de ellos.

## Tu propia etapa {#your-own-stage}

Implementa `Stage`: `inspect(visitor)` devuelve un `Verdict` para decidir,
o `null` para dejar que decida la siguiente etapa, de forma síncrona o como
una Promise. Asigna a sus veredictos `Reason.CustomRule` e indica en el
detalle qué regla coincidió. Añade un método `reset(visitor)` si cuenta por
visitante (`Resettable`), para que un CAPTCHA resuelto reinicie su conteo.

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

Cuando ninguna etapa decide, el veredicto del pipeline es
`Verdict.undecided()`, cuya acción es `Action.Allow`: comprueba un
veredicto con `isAllowed()` o con su `action`, nunca comparándolo con
`Verdict.allow()`.

### Describir tu etapa {#describing-your-stage}

Un método estático `describe()` que devuelve una `StageDescription` da a
la etapa un id, un nombre, qué decide y cuánto cuesta, y se lee sin
construir la etapa; `OrderJudge` juzga un orden a partir de ella:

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

### Solicitar un bloqueo {#asking-for-a-ban}

Una etapa puede pedir al firewall que bloquee al visitante, como hacen el
honeypot y las sondas de escáneres: devuelve
`Verdict.deny(reason, { ban: BanRequest.for(3600) })` (o
`BanRequest.forGood()`) y descríbela con `bans: true`. Pasa al `Firewall`
un `RequestedBans` para almacenarlos; una dirección interna nunca se
bloquea. `BanRequest.for(3600).waitingFor(3, 600)` espera a la tercera
petición de ese tipo desde la dirección en 600 segundos; `RequestedBans`
las cuenta en el almacén de contadores que le pases (`{ counters }`), y
sin él bloquea a la primera. El bloqueo genera una
[alerta](alerts.md) de tipo `stage_ban`.

## Tu propio CAPTCHA {#your-own-captcha}

Implementa `CaptchaInterface`; consulta
[Controladores CAPTCHA](captcha.md#your-own-driver).

## Tus propios ajustes {#your-own-settings}

Añade tus propios ajustes al esquema, para que `UpdateSettings` los
compruebe y almacene como los de Shieldon y `Settings.resolve()` les dé
tipo:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Un ajuste tiene tipo (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) y puede tener
un rango (`min`, `max`), un `pattern` que toda cadena debe cumplir, o las
únicas opciones permitidas (`choices`). Pasa el mismo esquema a
`UpdateSettings` y a `Settings.resolve()`; consulta
[Configuración](configuration.md#run-time-settings).

## Tus propios almacenes {#your-own-stores}

Implementa los contratos (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): todo método que hace E/S devuelve una
Promise. Las pruebas de contrato en `test/contracts/` muestran qué debe
hacer cada uno.

- Una `Cache` sobre Redis o Memcached da a `CacheCounterStore` y a
  `CachedResolver` un almacén que comparten todos los procesos; consulta
  [Ejecución en varios servidores](several-servers.md).
- Un `AlertSender` es un canal propio; consulta
  [Alertas](alerts.md#other-channels).
- Un `EdgeBlocklist` es un firewall perimetral propio: pásalo a `EdgeSync`
  por nombre, junto a los integrados.
- Un `AppRoutes` indica a las sondas de escáneres qué rutas sirve tu
  router; consulta
  [Sondas de escáneres](scanner-probes.md#a-route-of-your-app-always-wins).

## Consulta también {#see-also}

- [Cómo funciona](how-it-works.md): el pipeline al que se une tu etapa.
- [Componentes de reglas](rule-components.md): la comprobación del orden
  que alimenta la descripción de tu etapa, y las etapas construidas a
  partir de datos.
