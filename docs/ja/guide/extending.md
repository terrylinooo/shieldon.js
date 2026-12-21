# 拡張

[すべてのドキュメント](README.md)

Shieldon の各部品は小さなコントラクト（インターフェース）の背後にあるため、独自のものを追加できます：ステージ、CAPTCHA ドライバー、設定、ストア、アラートチャンネル、リゾルバー。このページでは、それぞれについてファイアウォールが何を期待しているかとともに説明します。

## 独自のステージ {#your-own-stage}

`Stage` を実装します。`inspect(visitor)` は判定を下す場合は `Verdict` を、次のステージに判断を委ねる場合は `null` を、同期的に、または Promise として返します。判定には `Reason.CustomRule` を指定し、どのルールに一致したかを詳細（detail）に記載してください。訪問者ごとにカウントを行う場合は `reset(visitor)` メソッドを追加し（`Resettable`）、CAPTCHA を解いたときにカウントがリセットされるようにします。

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

どのステージも判定を下さなかった場合、パイプラインの判定は `Verdict.undecided()` になり、そのアクションは `Action.Allow` です。判定のチェックには `isAllowed()` またはその `action` を使い、`Verdict.allow()` との比較は決して行わないでください。

### ステージの説明を定義する {#describing-your-stage}

`StageDescription` を返す静的メソッド `describe()` を定義すると、ステージに ID、名前、判定内容、コストを与えられます。これはステージを構築せずに読み取られ、`OrderJudge` はこれをもとに順序を評価します：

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

### BAN を要求する {#asking-for-a-ban}

ハニーポットやスキャナープローブと同様に、ステージからファイアウォールへ訪問者の BAN を要求できます。`Verdict.deny(reason, { ban: BanRequest.for(3600) })`（または `BanRequest.forGood()`）を返し、`bans: true` を指定して説明を定義してください。BAN を保存するには `Firewall` に `RequestedBans` を渡します。内部アドレスは決して BAN されません。`BanRequest.for(3600).waitingFor(3, 600)` とすると、600 秒以内にそのアドレスから 3 回目の該当リクエストがあった時点で BAN します。`RequestedBans` はその回数を渡されたカウンターストア（`{ counters }`）でカウントし、カウンターストアがなければ 1 回目で BAN します。この BAN は `stage_ban` として[アラート通知](alerts.md)されます。

## 独自の CAPTCHA {#your-own-captcha}

`CaptchaInterface` を実装します。[CAPTCHA ドライバー](captcha.md#your-own-driver)を参照してください。

## 独自の設定 {#your-own-settings}

スキーマに独自の設定を追加すると、`UpdateSettings` が Shieldon の設定と同様にチェック・保存し、`Settings.resolve()` が型付けします：

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

設定には型（`Bool`、`Int`、`NullableInt`、`String`、`NullableString`、`Strings`、`IpRanges`、`Names`、`Secret`）があり、範囲（`min`、`max`）、すべての文字列が一致すべき `pattern`、または許可される値のみを列挙した `choices` を指定できます。`UpdateSettings` と `Settings.resolve()` には同じスキーマを渡してください。[設定](configuration.md#run-time-settings)を参照してください。

## 独自のストア {#your-own-stores}

各コントラクト（`RuleRepository`、`CounterStore`、`LogRepository`、`SettingsRepository`、`EdgeStateRepository`、`Cache`、`HostnameResolver`、`Clock`）を実装します。I/O を行うメソッドはすべて Promise を返します。`test/contracts/` 配下のコントラクトテストで、それぞれが満たすべき動作を確認できます。

- Redis や Memcached 上の `Cache` を実装すると、`CacheCounterStore` と `CachedResolver` にすべてのプロセスで共有されるストアを提供できます。[複数サーバーでの運用](several-servers.md)を参照してください。
- `AlertSender` は独自のアラートチャンネルです。[アラート](alerts.md#other-channels)を参照してください。
- `EdgeBlocklist` は独自のエッジファイアウォールです。組み込みのものと並べて、名前を付けて `EdgeSync` に渡します。
- `AppRoutes` は、ルーターがどのパスを提供しているかをスキャナープローブに伝えます。[スキャナープローブ](scanner-probes.md#a-route-of-your-app-always-wins)を参照してください。

## 関連項目 {#see-also}

- [動作の仕組み](how-it-works.md)：ステージが組み込まれるパイプライン。
- [ルールコンポーネント](rule-components.md)：ステージの説明が使われる順序チェックと、データから構築するステージ。
