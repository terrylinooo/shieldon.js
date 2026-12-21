# Estendendo o Shieldon

[Toda a documentação](README.md)

As peças do Shieldon ficam por trás de contratos pequenos, então você pode
adicionar as suas: estágios, drivers de CAPTCHA, configurações, stores,
canais de alerta e resolvedores. Esta página cobre cada um, com o que o
firewall espera deles.

## Seu próprio estágio {#your-own-stage}

Implemente `Stage`: `inspect(visitor)` retorna um `Verdict` para decidir,
ou `null` para deixar o próximo estágio decidir, de forma síncrona ou
como uma Promise. Dê aos seus veredictos o `Reason.CustomRule` e informe no
detalhe qual regra correspondeu. Adicione um método `reset(visitor)` se o
estágio contar por visitante (`Resettable`), para que um CAPTCHA resolvido
reinicie a contagem.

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

Quando nenhum estágio decide, o veredicto do pipeline é
`Verdict.undecided()`, cuja ação é `Action.Allow`: teste um veredicto com
`isAllowed()` ou pela sua `action`, nunca comparando-o com
`Verdict.allow()`.

### Descrevendo seu estágio {#describing-your-stage}

Um `describe()` estático que retorna um `StageDescription` dá ao estágio
um id, um nome, o que ele decide e quanto custa, lidos sem construir o
estágio; o `OrderJudge` avalia uma ordem com base nisso:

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

### Solicitando um banimento {#asking-for-a-ban}

Um estágio pode pedir ao firewall que bana o visitante, como fazem o
honeypot e as sondas de scanner: retorne
`Verdict.deny(reason, { ban: BanRequest.for(3600) })` (ou
`BanRequest.forGood()`) e descreva-o com `bans: true`. Dê ao `Firewall`
um `RequestedBans` para armazená-los; um endereço interno nunca é banido.
`BanRequest.for(3600).waitingFor(3, 600)` espera pela terceira requisição
desse tipo vinda do endereço em até 600 segundos; o `RequestedBans` as
conta no store de contadores que você lhe passar (`{ counters }`), e
bane já na primeira se não houver um. O banimento gera um
[alerta](alerts.md) do tipo `stage_ban`.

## Seu próprio CAPTCHA {#your-own-captcha}

Implemente `CaptchaInterface`; veja [Drivers de CAPTCHA](captcha.md#your-own-driver).

## Suas próprias configurações {#your-own-settings}

Adicione configurações próprias ao schema, para que o `UpdateSettings` as
verifique e armazene como as do Shieldon e o `Settings.resolve()` as
tipifique:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Uma configuração tem um tipo (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) e pode ter um
intervalo (`min`, `max`), um `pattern` ao qual toda string deve
corresponder, ou as únicas `choices` permitidas. Passe o mesmo schema
para o `UpdateSettings` e para o `Settings.resolve()`; veja
[Configuração](configuration.md#run-time-settings).

## Seus próprios stores {#your-own-stores}

Implemente os contratos (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): todo método que faz I/O retorna uma
Promise. Os testes de contrato em `test/contracts/` mostram o que cada um
precisa fazer.

- Um `Cache` sobre Redis ou Memcached dá ao `CacheCounterStore` e ao
  `CachedResolver` um store que todo processo compartilha; veja
  [Executando em vários servidores](several-servers.md).
- Um `AlertSender` é um canal próprio; veja
  [Alertas](alerts.md#other-channels).
- Um `EdgeBlocklist` é um firewall de borda próprio: passe-o ao
  `EdgeSync` pelo nome, ao lado dos integrados.
- Um `AppRoutes` informa às sondas de scanner quais caminhos o seu
  roteador atende; veja
  [Sondas de scanner](scanner-probes.md#a-route-of-your-app-always-wins).

## Veja também {#see-also}

- [Como funciona](how-it-works.md): o pipeline do qual o seu estágio
  passa a fazer parte.
- [Componentes de regras](rule-components.md): a verificação de ordem
  que a descrição do seu estágio alimenta, e os estágios criados a partir
  de dados.
