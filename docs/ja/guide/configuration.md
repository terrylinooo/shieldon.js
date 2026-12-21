# 設定

[すべてのドキュメント](README.md)

Shieldon には設定ファイルがありません。各ステージ、ストア、アクションは、起動時に一度だけコードの中でオプションを指定して構築します。このページでは、各ステージのオプション、実行時に変更できる設定とそれを静的な設定に重ねる方法、BAN・許可・リセットを行うアクション、そして訪問者向けのページとその翻訳について説明します。ミドルウェア自体のオプションは[ミドルウェア](middleware.md#options)に記載されています。

## ステージ {#the-stages}

各ステージはオプションをオブジェクトで受け取ります。すべてのオプションにはデフォルト値があるため、ステージが必要とするストアやリゾルバーを除けば、`{}`（または何も渡さない）でも動作します。

| ステージ             | 構築方法                                                 | オプション（デフォルト）                                                                                                                                                                                      |
| -------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`、`deny`：アドレスと CIDR 範囲（なし）。`denyAll`：許可されていない全員を拒否（`false`）。                                                                                                             |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | エスカレーションを有効にする `Escalation`（なし）：`attempts`（10）、`within`（5）、`resetAfter`（1,800）。                                                                                                   |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots`（`TrustedBot.defaults()`）、`denyImpostors`（`true`）、`lookupsPerClient`（10）、`lookupsTotal`（100。`null` で無制限）、`rememberVerified`（3,600）、`rememberImpostors`（300）、`ipv6Prefix`（64）。 |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds`（86,400。`null` で永久）、`crawlers`（なし）、`banCrossSite`（`false`）。[ハニーポット](honeypot.md)を参照してください。                                                                         |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds`（86,400。`null` で永久）、`banAfter`（3）、`banWindow`（600）、`crawlers`（なし）、`banCrossSite`（`false`）、`routes`（なし）。[スキャナープローブ](scanner-probes.md)を参照してください。      |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`：ユーザーエージェントの文字列断片（なし）。`denyEmpty`（`false`）。                                                                                                                                    |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`：ヘッダー名から文字列断片（1 つまたは複数）への対応（なし）。`require`：すべてのリクエストが送信すべきヘッダー（なし）。                                                                               |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`：ドメイン（なし）。`requireHostname`（`false`）、`requireForwardMatch`（`false`）。                                                                                                                    |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`、`perMinute`、`perHour`、`perDay`（指定しないか `null` の場合はそれぞれオフ）、`ipv6Prefix`（64）。                                                                                               |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name`（`ssjd`）、`value`（`1`）、`limit`（5）、`window`（3,600）、`ipv6Prefix`（64）。[JavaScript Cookie](javascript-cookie.md) を参照してください。                                                         |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit`（10）、`window`（3,600）、`ipv6Prefix`（64）。                                                                                                                                                        |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit`（5）、`window`（3,600）、`ipv6Prefix`（64）。                                                                                                                                                         |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit`（1,000）、`period`（最後のリクエストからオンラインとみなす秒数、300）、`ipv6Prefix`（64）。                                                                                                           |

`TrustedBotRule` と `RdnsRule` のリゾルバーは `HostnameResolver` です。`new CachedResolver(new SystemResolver(), cache)` は `node:dns` を通じてタイムアウト付きで DNS を照会し、その結果を任意の `Cache` にキャッシュします。`Firewall` は `temporaryBans`（`new TemporaryBans(rules, clock, 3600)`）、`requestedBans`（`new RequestedBans(rules, clock, { counters })`）、`events`、`clock` を受け取ります。範囲外のオプションはステージの構築時に `InvalidArgumentError` をスローするため、タイプミスはリクエスト時ではなく起動時に失敗します。

## 実行時設定 {#run-time-settings}

PHP パッケージの管理パネルでは、デプロイなしで一部のオプションを変更できます。パネルは Laravel 統合の一部であり移植されていませんが、パネルが呼び出している部分、つまり設定、そのスキーマ、アクションは移植されています。これらの上に独自の管理画面、CLI、API を構築してください。

`Settings.resolve(staticConfig, stored, schema)` は、保存された設定（`SettingsRepository`）をキーのセグメントごとにネストして静的な設定の上に重ね、スキーマが知っているすべてのキーに型を付けます。`"60"` のような環境変数の文字列は `60` に、`"false"` は `false` になります。設定に合わない値は読み飛ばされるのではなく、その設定名（`error.key`）を示す `InvalidSettingError` で拒否されるため、手作業で編集されたストアによってファイアウォールが知らぬ間に弱体化することはありません。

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

- `SettingsSchema.defaults()` は、管理者が変更できるキーを列挙しています（IP リスト、フィルターの上限、BAN、ハニーポットとスキャナープローブの BAN、CAPTCHA ドライバー名、ページ、ログ保持期間、アラートの種類、エッジの設定、パイプラインの順序）。クラス、接続、ファイルを指定するものは、意図的に静的なままにしています。独自のキーも追加できます。[拡張](extending.md#your-own-settings)を参照してください。
- `UpdateSettings` は、何かを書き込む前に結果全体をチェックし（入力を誤った範囲、大小が逆になったエスカレーションのウィンドウなど）、アプリにしか判断できない点については `check` コールバックにも渡してチェックさせます。値が拒否された場合は、何も書き込まれず、通知もされません。
- 設定はステージに反映させます。ステージを構築するときに設定を読み取り（`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`）、`SettingsUpdated` が変更を伝えたらパイプラインを再構築してください。
- **認証情報。** エッジプロバイダーのシークレット（`edge.providers.cloudflare.api_token` など）は、`UpdateSettings` に `secrets` として渡した `SecretBox` で封印した状態で保存できます。`SecretBox` がない場合は拒否されます。`await settings.secret(key, box)` で、保存された値を `Secret` として開きます。`SecretBox` は `seal()` と `open()` の 2 つのメソッドだけで構成され、たとえば `node:crypto` の AES-256-GCM とシークレットマネージャーから取得した鍵で実装できます。値を認証できない `open()` は `UnreadableSecretError.sealedElsewhere()` をスローし、そのメッセージには設定名だけが示され、値が含まれることはありません。

## アクション {#actions}

各アクションは `run()` メソッドを 1 つだけ持つクラスで、ストアと、任意で実行内容を受け取る `EventDispatcher` を渡して使います：

| アクション         | 内容                                                                                                           | イベント          |
| ------------------ | -------------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | アドレスを `seconds` の間、または永久に BAN します。CAPTCHA では解除できません。許可を置き換えます。           | `IpBanned`        |
| `UnbanIp`          | アドレスの BAN を、一時的なものか永久かを問わず解除します。許可には手を付けません。                            | `IpUnbanned`      |
| `AllowIp`          | アドレスを `seconds` の間、または永久に許可します。`RuleListRule` より後のすべてのステージがスキップされます。 | `IpAllowed`       |
| `RevokeAllow`      | アドレスの許可を取り消します。BAN には手を付けません。                                                         | `AllowRevoked`    |
| `ResetCounters`    | CAPTCHA を解いたときと同様に、アドレスのフィルターのカウントをリセットします。                                 | `CountersReset`   |
| `PruneExpired`     | 期限切れのルールと、保持期間を過ぎたログを削除します。定期実行するジョブです。                                 | `ExpiredPruned`   |
| `ResolveChallenge` | チャレンジを受けた訪問者の回答をチェックします（ミドルウェアが呼び出します）。                                 | `CaptchaPassed`   |
| `UpdateSettings`   | スキーマに照らしてチェックした実行時設定を保存します。                                                         | `SettingsUpdated` |
| `ArrangePipeline`  | ステージの新しい順序を保存します。`OrderJudge` がエラーを見つけた場合は拒否されます。                          | `SettingsUpdated` |
| `KeepOffEdge`      | アドレスを `edge.never_block` 設定に追加し、次回のエッジ同期でそれらを削除させます。                           | `SettingsUpdated` |
| `SyncEdge`         | 永久 BAN をエッジファイアウォールへプッシュし、実行結果を記録します。                                          | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

アドレスはどのような表記でも受け付けられ、正規化された形で保存されます（`2001:DB8::1` は `2001:db8::1` として保存）。無効なアドレスや、1 秒から 100 年の範囲外の期間は `InvalidArgumentError` で拒否されます。

## ページと翻訳 {#pages-and-translations}

チャレンジ、拒否、キュー待機の各ページは、ミドルウェアが生成するプレーンな HTML で、デフォルトは英語です。ミドルウェアのオプションで翻訳できます：

- `locale`：ページと CAPTCHA の言語（値、またはリクエストごとの `(req, res) => value`）。`<html lang>` に設定されます。右から左に書く言語（アラビア語、ヘブライ語、ペルシア語など）では `dir="rtl"` も設定されます。
- `texts`：ページのテキスト。キーは `PAGE_TEXTS`（`challenge.heading`、`rejection.message`、`queue.position` など）に従います。指定しなかったキーは英語のテキストのままです。
- `captchaTexts`：CAPTCHA ドライバーのテキスト（`image.label`、`pow.working`、`slider.hint` など。`FormOptions` を参照）。

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` は、誤ってブロックされた人のためのリンクを追加します。`http(s)` または `mailto` の URL、あるいはパスを指定します。`showReason: true` は、`minutely_limit` のような理由コードをページと JSON に追加します。[判定](how-it-works.md#verdicts)を参照してください。独自のページを使う場合は、自分で `Firewall` を呼び出してその判定に応答してください。[ミドルウェア](middleware.md#answering-the-verdict-yourself)を参照してください。

## 関連項目 {#see-also}

- [インストール](installation.md)。
- [ミドルウェア](middleware.md)：ミドルウェアのオプション。
- [拡張](extending.md#your-own-settings)：独自の設定。
