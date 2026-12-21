# ルールコンポーネント

[すべてのドキュメント](README.md)

PHP パッケージでは、管理パネルの Rule components ページで検査ステージの並び替え、オン／オフの切り替え、保存前のすべての順序の検証、コードを書かずに新しいコンポーネントを作成すること、そしてパイプラインに対してリクエストを試行することができます。管理パネルは移植されていませんが、その裏側にある機能はすべて移植されています。このページでは、ステージ ID、順序チェック、データから作るコンポーネント、リクエストの試行、そして順序を実行時設定として保存する方法について説明します。各ステージ自体の詳細は、[動作の仕組み](how-it-works.md)をご覧ください。

## ステージ ID {#stage-ids}

自身の性質を宣言するステージ（`static describe()`。[拡張](extending.md#describing-your-stage)を参照）にはそれぞれ、ID、種類（ルール、フィルター、カスタム）、返しうる判定、そしてリクエストあたりのコスト（メモリ内チェック、ストアの参照 1 回、カウンターの書き込み、DNS ルックアップ）があります。組み込みの ID は `ip`、`rule_list`、`trusted_bots`、`honeypot`、`probes`、`user_agent`、`header`、`rdns`、`frequency`、`cookie`、`referer`、`multi_session`、`session_limit` です。コンポーネントの ID は `component:<id>` です。

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## 順序チェック {#the-order-check}

`OrderJudge` は順序を検証し、検出した内容を一覧で返します。各項目は `OrderFinding` で、`problem`、問題のある `stage`、関係するもう一方のステージ `other` を持ちます。`isError()` はそれがエラーか警告かを返します。パイプラインの順序は、テストまたは起動時に検証してください。`PipelineLayout` はステージを順番に保持し、それぞれのオン／オフを管理します：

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

ステージが宣言する性質に基づいて、どのステージにも適用されるルールがあります：

| 検出内容                                                                                               | 種別                                                                            | 理由                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 許可できるステージがフィルターより下で実行される                                                       | Shieldon 組み込みステージはエラー、コンポーネントまたはアプリ独自ステージは警告 | 許可されるはずの訪問者が先にカウントされ、チャレンジを受ける可能性があります。コンポーネントの場合は意図的な構成（全員をカウントした上で API のみ Cookie チェックを通すなど）のこともあります。 |
| 拒否またはチャレンジを行う（フィルターではなく、許可もできない）ステージがフィルターより下で実行される | 警告                                                                            | リクエストが先にカウントされ、代わりにフィルターがチャレンジや BAN を行ってしまう可能性があります。                                                                                             |
| 許可できない DNS ルックアップが、より低コストな拒否ステージより前に実行される                          | 警告                                                                            | 低コストなステージで拒否できるはずのリクエストで DNS ルックアップが発生します。                                                                                                                 |
| すべてのステージがオフ                                                                                 | 警告                                                                            | すべてのリクエストが通過します。                                                                                                                                                                |

その他のルールは、Shieldon 組み込みステージの ID に基づいて、管理者が期待する動作を保護します：

| 検出内容                                                                                                                                                  | 種別                                                                       | 理由                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 保存済みルール（`rule_list`）が、IP ルールおよび許可できるステージ（次の行）以外のブロックするステージ（フィルター以外）より下で実行される                | エラー                                                                     | `AllowIp` で許可したアドレスがブロックされてしまう可能性があります。                    |
| IP ルール以外の許可できるステージが、保存済みルールより上で実行される                                                                                     | 信頼されたクローラーはエラー、コンポーネントまたはアプリ独自ステージは警告 | 許可されたクライアントが手動 BAN や一時的な BAN を回避してしまいます。                  |
| IP ルール（`ip`）が、保存済みルール以外のブロックするステージより下で実行される                                                                           | エラー                                                                     | IP 許可リストが優先されなくなります。                                                   |
| 保存済みルールが IP ルールより上で実行される                                                                                                              | 警告                                                                       | BAN が IP 許可リストより優先されてしまいます。                                          |
| 許可できるコンポーネントまたはアプリ独自ステージが、IP ルールより上で実行される                                                                           | 警告                                                                       | 許可されたクライアントが IP 拒否リストを回避してしまいます。                            |
| IP ルール、保存済みルール、BAN を要求するステージ以外の、ブロックする（フィルター以外）かつ許可できないステージが、信頼されたクローラーより上で実行される | 警告                                                                       | 一致した本物の検索エンジンが、検証される前にブロックされてしまいます。                  |
| BAN を要求するステージ（ハニーポット、スキャナープローブ）が、IP ルールと保存済みルール以外の許可できるステージより上で実行される                         | 警告                                                                       | 信頼されたクローラーなど、そのステージが本来許可するはずの相手が BAN されてしまいます。 |
| 同時接続数上限が、頻度フィルターを上に置かずに実行される                                                                                                  | 警告                                                                       | Cookie を捨てるボットがリクエストごとに接続枠を消費してしまいます。                     |
| 一時的な BAN が有効な状態で保存済みルールがオフになっている                                                                                               | 警告                                                                       | BAN が保存されても何も作用しません。                                                    |

したがって、[ハニーポット](honeypot.md#where-it-sits-in-the-order)と[スキャナープローブ](scanner-probes.md#hits-that-do-not-ban)は、Shieldon の出荷時の順序どおり、IP ルール、保存済みルール、信頼されたクローラーよりも下に配置したままにしてください。`orderProblemNeedsConfirmation(problem)` は、ファイアウォールを緩める検出結果（すべてのステージがオフ、一時的な BAN が有効な状態で保存済みルールがオフ、許可できるコンポーネントまたはアプリ独自ステージが保存済みルールや IP ルールより上に配置されている）を判別します。独自の管理画面で、そのような順序を保存する前にパスワードの再入力を求める際に使用できます。

## データから作るコンポーネント {#components-built-from-data}

コンポーネントとは、コードではなくデータから作られるステージです。名前、用途、1～20 個の条件、そしてリクエストがそのすべてを満たす必要があるか、いずれか 1 つでよいかを指定し、リクエストを許可、拒否、またはチャレンジします。条件ではパス、メソッド、ヘッダー（送信されている、等しい、含む）、ユーザーエージェント（含む、等しい）、アドレス（IPv4 または IPv6 の範囲内）を読み取ることができ、否定することもできます。コンポーネントは独自のストアに保存し（形式は PHP パッケージの `shieldon_components` テーブルと同じです）、それぞれを `ComponentStage` として実行します：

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

データが条件に合わない場合、`Component.fromArray()` は問題のあるフィールド（`conditions.2.value`）を示す `InvalidComponentError` をスローします。そのため、手動で編集された行が知らないうちに弱いルールになってしまうことはありません。コンポーネントがブロックしたリクエストには理由 `custom_rule` が付き、詳細にはコンポーネントの名前が入ります。

### パスの照合方法 {#how-a-path-is-matched}

- リクエストのパスは、どちらも 1 回だけデコードしたうえで 2 通りに読み取られます。ルーターが照合するとおりのパス（`visitor.routerPath`：末尾の `/` は取り除き、先頭の `//`、`.`、`..`、エンコードされた `/` はそのまま残す）と、正規化したパス（`visitor.normalizedPath`：それらを解決したもの）です。そのため、`/%61dmin` と `/admin/` はどちらの読み方でも `/admin` ですが、`/x/../admin`、`//admin`、`/admin%2F` はルーターにとっては別のルートであり、正規化すると `/admin` になります。「で始まる」は空のセグメントをそのパスの下とはみなさないため、`/webhooks//x` は `/webhooks` の下にはなりません。
- 拒否またはチャレンジを行うコンポーネントは、どちらかの読み方で条件が成り立てば一致します。そのため、`/admin` に対する拒否で `/x/../admin` も引き続きブロックされます。許可を行うコンポーネントは、両方の読み方で条件が成り立つ場合にのみ一致します。そのため、`/x/../webhooks` や `/webhooks/../admin` が `/webhooks` 向けに書かれた許可を流用することはできません。否定されたパス条件も同じルールに従います。「POST かつ `/api` ではない」という拒否は `POST /login/../api` をブロックします。
- 条件のパスは正規化した形で記述します（`%` エスケープ、`//`、`.`、`..`、末尾の `/` は受け付けられません）。
- 「等しい」はパス全体を比較します。「で始まる」はセグメント単位で判定するため、`/webhooks` は `/webhooks` と `/webhooks/github` に一致しますが、`/webhooksevil` には一致しません。パターンの `*` は、`/` を含む任意の文字列を表します。
- メソッド `GET` は `HEAD` にも一致します。

正規表現は使われないため、条件によって処理が遅くなることはありません。1 つのパターンに含められる `*` は最大 8 個です。コンポーネントはクエリ文字列やボディを読み取れません（`Visitor` はどちらも保持していません）。条件で表現できないものについては、[独自のステージ](extending.md#your-own-stage)を作成してください。

## リクエストを試す {#try-a-request}

`PipelineTrial` はサンプルのリクエストをレイアウトに通し、どのステージがどのような理由で判定するかを示します。実行されるのはメモリ内でチェックされるステージ（IP ルール、ユーザーエージェントルール、ヘッダールール、コンポーネント、およびそう宣言しているアプリ独自のステージ）のみです。保存済みルール、信頼されたクローラー、逆引き DNS ルール、ハニーポット、プローブ、フィルターはスキップされるため、試行によって何かがカウント、保存、ルックアップされることはありません。エントリーのステージを構築する関数を渡します：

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

`result.steps` はすべてのステージとその結果（`passed`、`decided`、`skipped`、`off`、`not_reached`）を一覧で返します。

## 順序の保存 {#storing-an-order}

デプロイせずに管理者が順序を変更できるようにするには、設定済みの順序の上に重ねる実行時設定として保存します。`ArrangePipeline` は新しい順序を検証し、エラーがある順序は拒否します（検出結果を含む `PipelineRefusedError`）。それ以外の場合は、設定との差分（`pipeline.order`、`pipeline.enabled`、`pipeline.disabled`）のみを `UpdateSettings` を通じて保存します：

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

各サーバーでは、保存された設定を第 4 引数に渡してレイアウトを構築し（`PipelineLayout.arrange(configured, builtins, components, { order, enabled, disabled })`）、`layout.enabled()` からパイプラインを構築します。`SettingsUpdated` が設定の変更を通知したときにも、同じように再構築してください。オフになっているステージは構築されないため、そのコンストラクタのコストは一切かかりません。

## 関連項目 {#see-also}

- [動作の仕組み](how-it-works.md)：各ステージとその判定。
- [拡張](extending.md)：順序チェックに対して自身の性質を宣言する独自のステージ。
- [設定](configuration.md#run-time-settings)：順序が保存される設定。
