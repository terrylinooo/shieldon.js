<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <strong>日本語</strong> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

JavaScript / TypeScript（Node.js）向けの Web アプリケーションファイアウォールです。[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core の移植版です。

Shieldon はアプリケーションに到達する前のすべてのリクエストを検査します。不要なアドレスやクローラーを拒否し、検索エンジンを DNS で検証し、各クライアントの閲覧速度や不審な挙動を計測して、スクリプトのような挙動を示すクライアントには CAPTCHA を表示します。CAPTCHA を解いた訪問者はそのまま閲覧を続けられ、過剰なアクセスを繰り返すスクリプトは永久 BAN にでき、永久 BAN はエッジファイアウォールへプッシュできます。

素の Node.js で動作します。`node:http` 用のリクエストリスナーと connect / Express 用のミドルウェアを提供し、Fastify、Koa、Hono、NestJS、Next.js 向けのレシピも用意しています。ランタイム依存はなく（`node:` 組み込みモジュールのみ）、厳格な TypeScript で書かれ型定義も同梱しています。検出ロジック、デフォルト値、データ形式、データベーススキーマは PHP パッケージと同じなので、PHP アプリケーションと Node.js アプリケーションで 1 つのデータベースを共有できます。

## 防御の仕組み

![Shieldon の防御レイヤー：リクエストはまずエッジブロックリスト（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF）を通過して BAN 済みクライアントを遮断し、次に任意のサーバー層で fail2ban が動作します。その後、JavaScript / TypeScript（Node.js）アプリのファイアウォールミドルウェアと検査パイプラインが許可、403 拒否、CAPTCHA チャレンジ、または 503 キュー待機を返します。期限付き BAN はアプリ内に留まり、永久 BAN（エスカレーションによるものはデフォルトで無効）および手動 BAN はエッジへプッシュされ、fail2ban 用のログに記録されます。](../docs/images/layers.svg)

すべてのリクエストはアプリケーション内のパイプラインの各ステージを通過します。ルールはリクエストの見た目から判定し、フィルターはクライアントの振る舞いから判定します。不審なクライアントには CAPTCHA と一時的な BAN が課され、アクセスを続けるクライアントは永久 BAN にでき、その永久 BAN をエッジファイアウォールへプッシュすれば、クライアントはサーバーに到達する前に遮断されます。エッジを前段に置かない単一サーバー構成では、代わりに [fail2ban](https://terrylinooo.github.io/shieldon.js/ja/guide/fail2ban.html) を使ってサーバー自身のファイアウォールで遮断できます。詳しくは[動作の仕組み](https://terrylinooo.github.io/shieldon.js/ja/guide/how-it-works.html)をご覧ください。

## 主な機能

- **[ルール](https://terrylinooo.github.io/shieldon.js/ja/guide/how-it-works.html#rules)**：IP 許可/拒否リスト、保存された BAN、User-Agent、ヘッダー、逆引き DNS。
- **[信頼されたクローラー](https://terrylinooo.github.io/shieldon.js/ja/guide/how-it-works.html#rules)**：Google や Bing などを DNS で検証し、なりすましを拒否。
- **[振る舞いフィルター](https://terrylinooo.github.io/shieldon.js/ja/guide/how-it-works.html#filters)**：リクエスト頻度、JavaScript Cookie、リファラー、クライアントごとのセッション数、オンライン訪問者数。
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/ja/guide/captcha.html)**：サードパーティ不要の画像認証、Proof of Work、スライダーパズル、または reCAPTCHA や Turnstile。
- **[ハニーポット](https://terrylinooo.github.io/shieldon.js/ja/guide/honeypot.html)**：JavaScript 内に隠されたおとり URL へアクセスしたスキャナーを BAN。
- **[スキャナープローブ](https://terrylinooo.github.io/shieldon.js/ja/guide/scanner-probes.html)**：`/.env` や `/wp-login.php` などスキャナーが試行するパスへのアクセスを拒否し、試行を続けるスキャナーを BAN。
- **[ルールコンポーネント](https://terrylinooo.github.io/shieldon.js/ja/guide/rule-components.html)**：パイプラインの順序チェックと、コードを書かずにデータから構築するステージ。
- **[エッジファイアウォール](https://terrylinooo.github.io/shieldon.js/ja/guide/edge-firewalls.html)**：永久 BAN を Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF へプッシュ。
- **[アラート](https://terrylinooo.github.io/shieldon.js/ja/guide/alerts.html)**：Slack、Discord、Telegram による通知（フラッド保護付き）。
- **[実行時設定とアクション](https://terrylinooo.github.io/shieldon.js/ja/guide/configuration.html#run-time-settings)**：デプロイなしでアドレスの BAN・許可・BAN 解除や制限値の変更が可能。
- **[ストレージ](https://terrylinooo.github.io/shieldon.js/ja/guide/storage.html)**：SQLite を内蔵し、MySQL と PostgreSQL はお使いのドライバーに数行を追加するだけで対応。カウンターには任意のキャッシュも利用可能。
- **[複数サーバーでの運用](https://terrylinooo.github.io/shieldon.js/ja/guide/several-servers.html)**：共有ストア、単一のスケジュール同期、プロセス固有の状態を持たない設計。

## 動作要件

- Node.js 22.13 以上（ESM のみ）。
- ランタイム依存なし。
- ルール用のストア：`node:sqlite` 経由の SQLite、またはお使いのドライバー経由の MySQL、MariaDB、PostgreSQL。さらに、すべてのプロセスで共有されるカウンターストア。

詳細は[インストール](https://terrylinooo.github.io/shieldon.js/ja/guide/installation.html#requirements)を参照してください。

## クイックスタート

パッケージをインストールします：

```sh
npm install shieldon
```

`node:http` サーバーの前段にファイアウォールを置きます。ここでのストアは `node:sqlite` 経由の SQLite です。MySQL、PostgreSQL、キャッシュについては[ストレージ](https://terrylinooo.github.io/shieldon.js/ja/guide/storage.html)を参照してください。

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

ファイアウォールが通過させたリクエストはリスナーに届きます。ブロックされたリクエストには 403 ページ（チャレンジ時は CAPTCHA 付き）または 503 キュー待機ページが返され、クライアントが JSON を求めている場合は JSON が返されます。CAPTCHA を解いた訪問者は、元々アクセスしようとしていたページに戻ります。

Express や connect では、代わりにミドルウェアをルートの前に追加します：

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

CDN やロードバランサーの背後で運用する場合は、事前にファイアウォールへ設定を伝えてください（`visitors: new VisitorFactory({ trustedProxies: [...] })`、または `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`。`Shieldon.create()` を使う場合は「ストレージの選択」の `trustedProxies` キー）。設定しない場合、すべての訪問者がプロキシのアドレスとして認識され、プロキシ自体が BAN されてしまいます。詳細は[インストール](https://terrylinooo.github.io/shieldon.js/ja/guide/installation.html#behind-a-cdn-or-a-load-balancer)を参照してください。クリーンアップ（`PruneExpired`、`counters.prune()`）は 1 台のサーバーでスケジュール実行してください。

各手順の詳細は[インストール](https://terrylinooo.github.io/shieldon.js/ja/guide/installation.html)で、Express、Fastify、Koa、Hono、NestJS、Next.js での使い方は[フレームワーク](https://terrylinooo.github.io/shieldon.js/ja/guide/frameworks.html)で解説しています。

## ストレージの選択

何をどこに保存するかは、PHP パッケージの `config/shieldon.php` と同じく設定で選びます。`database` 1 つにすべてのテーブル（ルール、ログ、設定、エッジの状態、そしてパネルのアカウント、二要素認証ポリシー、セッション）を置き、`counters` にはフィルターのカウントとレート制限を、`panel.sessions` にはパネルのサインインを置きます。`Shieldon.create()` はこの設定からすべてのストアを構築し、それを必要とする Firewall やミドルウェアの部品と一緒に返します。グローバルなものは何もなく、受け取ったものをアプリがマウントします。設定でカバーされないものは、これまでの例のように各ストアをコンストラクターで構築する方法がそのまま使えます。

パッケージが `node:sqlite` で開く SQLite ファイルの場合：

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

ファイアウォールが実行するのは `ArrangedPipeline` である `shieldon.pipeline` です。設定した `stages`、そこに含まれない Shieldon 自身のステージ（無効の状態）、パネルで作成したコンポーネントが、パネルの「ルールコンポーネント」ページに保存された順序とオン／オフで並びます。各リクエストは保存された設定を読み（コンポーネントが有効な間はコンポーネントのテーブルも読みます）、ステージが作り直されるのは、ステージ自体か有効なコンポーネントが変わったときだけです。そのため、パネルでの変更は、このプロセスからでも同じデータベースを使う別のプロセスからでも、再起動なしで次のリクエストから反映されます。コンポーネントもデータベースに保存されます（`migrate()` が作成する `components` テーブル、`SqlComponentRepository`）。`driver: 'memory'` の場合は、コンポーネントを含めすべてがこのプロセスだけのものになります。無効なステージが構築されることはありません。一時 BAN の長さも、保存された `bans.temporary_seconds` が使われます（「設定」ページ。`firewall({ banSeconds })` で上書きできます）。`stages` を指定しない場合は、PHP パッケージのデフォルトのリスト（`StageRegistry.DEFAULT`：`ip`、`rule_list`、`trusted_bots`、`honeypot`、`probes`、`user_agent`、`header`、`frequency`）が実行されます。

アプリ独自のステージは、その id をキーにして `stages` に入れます。インスタンスでも、ステージが有効な間だけ呼ばれるファクトリーでも構いません。静的な `describe()` を持つステージクラスは、構築されることなく、その名前、判定、コストをパネルに伝えられます：

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

同じオブジェクトはこれまでどおり手動でも構築できます。自分で組み立てたステージの `InspectionPipeline` を、自前の `Firewall` に渡す方法です。この場合、パネルはそのパイプラインを表示するだけで（`panelOptions({ pipeline })`）、「ルールコンポーネント」ページの順序とオン／オフはそれに反映されず、「システム」ページがその旨を警告します。`panelOptions({ pipeline })` は、設定された `components`、`traps`、`routes` をパネルに渡し、一覧表示とドライランに使わせます。

アプリのファクトリーには、構築対象の設定とレイアウトが渡されます。パネルのドライランは、ファクトリーを再度呼ぶのではなく、ファイアウォールが構築したステージを再利用します。Shieldon 自身のステージの id（`ip`、`header` など）にファクトリーやインスタンスを置くと、そのステージの構築方法が置き換わり、パネルでは引き続きその id の Shieldon のステージとして表示されます。

MySQL、MariaDB、PostgreSQL はアプリ自身の接続で動作します。`mysql2` または `pg` の上に作る[ストレージ](https://terrylinooo.github.io/shieldon.js/ja/guide/storage.html#sql-stores)の `SqlConnection` アダプターを使います（PostgreSQL は `driver: 'pgsql'`）：

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

カウンターとパネルのセッションは、Redis のようにすべてのプロセスで共有されるキャッシュに置けます。ルールはデータベースに残します（キャッシュは追い出すことがあるためです）。`Cache` であれば何でも使え、アプリが使っているクライアントに数行を被せるだけです。

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

エッジネットワークやロードバランサーの背後では、`trustedProxies` で一度だけ指定すれば、ファイアウォールとパネルの両方に伝わります（PHP パッケージの `shieldon.trusted_proxies` に相当）。`shieldon.visitors`、つまり `middleware()` と `panelOptions()` の両方が渡す `VisitorFactory` は、プリセットの公開レンジ（`VisitorFactory.forEdge()`。`rangesDirectory` に更新済みのレンジがあればそれを使用）と `proxies` を信頼し、クライアントのアドレスをエッジのヘッダーから読み取ります。パネルの「エッジ」ページと「システム」ページにはこのプリセットが表示されるので、ファイアウォールと食い違うことはありません：

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

パネルの「エッジファイアウォール」ページで設定したエッジファイアウォール（静的設定の `edge.*`、またはパネルから保存したもの）は、`shieldon.runEdgeSync()` がプッシュします。スケジュールされたジョブから実行してください。これは `edge.drivers` に列挙されたドライバーで `SyncEdge`（`shieldon.syncEdge()`）を構築し、各実行の結果を「エッジ」ページ用に保存し、「ドライラン」スイッチ（`edge.dry_run`）に従い、`edge.skip_trusted_bots` が有効な間は信頼されたクローラーのステージが検証したクローラーをエッジから除外します（「エッジブロックリスト」ページに表示されるとおりです）。「BAN または BAN 解除のたびにすぐ同期」（`edge.sync_on_change`）を使うには、`shieldon.edgeSyncOnChange()` のリスナーを、ファイアウォールとアクション（`BanIp`、`UnbanIp` など）がイベントを送る `EventDispatcher` に渡します。スイッチが有効な間、一連の変更から数秒後に、このプロセス内で同期を 1 回実行します。

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` はすべてをこのプロセス内に保持し、再起動で失われ、プロセス間でも共有されません。テストとデモ専用です。

1 台のサーバーか、複数台か：

- `sqlite` は 1 台のホスト用です。ローカルディスク上の 1 つのファイルで、そのホストのプロセスだけが使います（ネットワーク共有には置かないでください）。
- `mysql` と `pgsql` は接続するすべてのサーバーで共有されます。ルール、BAN、ログ、アカウント、そしてデフォルトではカウンターとセッションもです。これらのカウンター（`SqlCounterStore`）はアトミックにカウントするので、複数のサーバーで競合するリクエストがあってもカウントが失われることはありません。
- `cache` のカウンターとセッションは、そのキャッシュを使うすべてのプロセスで共有されますが、`CacheCounterStore` はアトミックではありません。同じ瞬間の 2 つのリクエストが 1 回としか数えられないことがあります。共有の MySQL や PostgreSQL のデータベースでは、`database` のカウンターがすでに共有かつ正確なので、キャッシュはデータベースの負荷を下げるためのものです。
- `memory` のカウンターやセッションは、データベースが共有されていてもプロセスごとです。各プロセスが個別にカウントし、サインインはそれを行ったプロセス上でしか続きません。

キャッシュのキーは `shieldon.` で始まります。1 つの Redis を 2 つのアプリで使う場合は、それぞれ別のデータベース（`SELECT`）を使うか、`prefix` を付けた `CacheCounterStore` と `CacheSessionStore` を手動で構築してください。`migrate()` はすべてのテーブルを作成し、これらのストアをキャッシュに置いている場合でも `counters` と `panel_sessions` のテーブルを作成します（空のままです）。ハニーポットの `requestedBans` は `firewall()` では構築されません。`shieldon.stores.rules` を使って、そのオプションで渡してください。

| キー                                                                                           | 値                                                     | デフォルト                                                 |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------- |
| `database.driver`                                                                              | `memory`、`sqlite`、`mysql`、`pgsql`                   | 接続のドライバー、`path` があれば `sqlite`。それ以外は必須 |
| `database.path`                                                                                | SQLite ファイル                                        | `sqlite` では必須（または `connection`）                   |
| `database.connection`                                                                          | アプリの `SqlConnection`                               | `mysql` と `pgsql` では必須                                |
| `database.prefix`                                                                              | テーブルのプレフィックス                               | `shieldon_`                                                |
| `counters.driver`                                                                              | `database`、`cache`、`memory`                          | `database`（メモリーのデータベースでは `memory`）          |
| `counters.cache`                                                                               | アプリの `Cache`                                       | `cache` では必須                                           |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | パネルのオプション                                     | `PanelOptions` と同じ。`secretKey` がなければパネルなし    |
| `panel.sessions.driver`                                                                        | `database`、`cache`、`memory`                          | `counters.driver` と同じ                                   |
| `panel.sessions.cache`                                                                         | アプリの `Cache`                                       | `cache` では必須                                           |
| `trustedProxies.preset`                                                                        | `cloudflare`、`aws`、`google`（または `gcp`）、`azure` | なし：接続元のアドレスがクライアントのアドレス             |
| `trustedProxies.proxies`                                                                       | アドレスと CIDR レンジ                                 | なし                                                       |
| `trustedProxies.rangesDirectory`                                                               | `EdgeRanges.write()` が更新済みレンジを保存する場所    | Shieldon 同梱のレンジ                                      |

アプリのオブジェクトを必要としないドライバーは、環境変数から指定することもできます：`SHIELDON_DB_DRIVER`、`SHIELDON_DB_PATH`、`SHIELDON_DB_PREFIX`、`SHIELDON_COUNTERS_DRIVER`、`SHIELDON_PANEL_SESSIONS_DRIVER`、`SHIELDON_PANEL_PATH`、`SHIELDON_PANEL_SECRET_KEY`、`SHIELDON_PANEL_SESSION_MINUTES`、`SHIELDON_TRUSTED_PROXY_PRESET`。設定で指定したキーは対応する環境変数より優先され、環境変数はデフォルトより優先されます。コードには必要なことだけを書き、残りはデプロイ先で埋める、という考え方です。データベースの場所は 1 つのキーとして扱われます。設定でドライバー、パス、接続のいずれかを指定している場合、`SHIELDON_DB_DRIVER` は読まれず、`SHIELDON_DB_PATH` は設定がパスなしで `sqlite` ドライバーを指定したときにそのファイルを与えるだけです。空の環境変数や空の `panel.secretKey` は未設定とみなされます。設定が拒否されたときは、問題のあるキーと、原因が環境変数ならその変数名が示されます（`database.connection is required for driver mysql: ...`）。秘密を含みうる値が表示されることはありません。`console.log(shieldon)` でもシークレットキーは表示されません。検証済みの設定は非公開で、どのドライバーが選ばれたかは `shieldon.drivers` でわかります。

コマンドラインも同じ設定を読みます。同じキーを持つ JSON ファイル（`--config shieldon.json`）か、環境変数だけでも構いません。読むのはデータベースと `panel.sessions` だけです（`SHIELDON_DB_*` と `SHIELDON_PANEL_SESSIONS_DRIVER` の環境変数も含む）。パネルのシークレットキーとカウンターはサーバー側のものなので、共有の `shieldon.json` はそれらのないシェルでも動きます。コマンドに渡されていないキャッシュ上のセッションは対象外になりますが、新しいパスワードを設定すればそれらも終了します。各セッションは、サインインに使ったパスワードのフィンガープリントを保持しているからです。

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

JSON ファイルには接続を持たせられないので、MySQL と PostgreSQL では、アプリが接続を渡す独自のスクリプトからコマンドを実行します：

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## 管理パネル（プレビュー）

このパッケージには Shieldon 3.x の管理パネルが含まれています。PHP パッケージと同じ React フロントエンドを、ビルド済みでパッケージに同梱しており（そのために Node のツールを実行する必要はありません）、このパッケージがサイトのパス（デフォルトは `/shieldon`）の下で配信します。このプレビューで提供されるのは、ログインページ、パネルの各ページとビルド済みファイル、サインイン（パスワードの後に、認証アプリのコードまたはリカバリーコード）、「アカウント」ページ（パスワード、二要素認証、リカバリーコード）、そして読み取り専用のページです。「ダッシュボード」「ルール」「ログ」「監査ログ」「ユーザー」「設定」「システム」の各ページ、「エッジファイアウォール」の各ページ（プロバイダーごとの設定、接続テスト、保持中または反映待ちのアドレス、エッジネットワークのレンジ）、そして「ルールコンポーネント」ページ（パイプラインとその順序の問題点、リクエストのドライラン、パステスター付きのスキャナープローブ）です。「システム」ページのヘルスチェックは、PHP パッケージの `shieldon:doctor` のうちここで当てはまるものです。各ストアが読み取りに応答すること（アカウント、セッション、二要素認証ポリシー、ルール、ログ、監査ログ、エッジの同期状態）、カウンターストアがカウントできること、保存された認証情報がシークレットキーで開けること、ファイアウォールのパイプラインが構築でき、その順序が順序チェックを通ることを確認します。さらに、Owner がまだいないとき（`npx shieldon admin create` を実行してください）、カウンターが 1 プロセスのメモリーや 1 つの SQLite ファイルにあるとき、`edge.dry_run` が有効なとき、一覧にあるエッジファイアウォールがまだ同期していないときに警告します。ルール、設定、アカウント、コンポーネント、エッジをパネルから変更する機能は、今後のリリースで提供されます。

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Express や connect では `app.use(shieldonPanelMiddleware(panel))` を使います。パネルのパス以外のリクエストはすべてそのまま次へ渡されます。ファイアウォールの `visitors`（信頼するプロキシを設定した `VisitorFactory`）をパネルにも渡して、両者が同じクライアントアドレスを見るようにしてください。「エッジ」ページには、`VisitorFactory.forEdge()` で構築したファクトリーのプリセットが表示されます（`Shieldon.panelOptions()` は設定済みのものを渡します）。

「ルールコンポーネント」ページは、ファイアウォール自身のパイプラインを表示し、並べ替えます。ファイアウォールが実行する `ArrangedPipeline` を `pipeline` としてパネルに渡せば（`Shieldon.panelOptions()` はそうしています）、ページで保存した順序とオン／オフは次のリクエストから反映されます。ページに並ぶステージ、コンポーネント（`ComponentRepository`：データベースでは `SqlComponentRepository`、メモリーでは `InMemoryComponentRepository`）、ハニーポットの `traps` と `routes` はパイプラインのもので、ドライランとプローブテスターもそれを使います。このときパネルはパイプラインの設定を読むので、パネルの `settings` と `staticSettings` は指定しないでください。手動で構築した `InspectionPipeline` はそこに表示されるだけで、順序とオン／オフは反映されず、「システム」ページがその旨を警告します。そのパイプラインの `components`、`traps`、`routes` をパネルに渡せば、一覧に表示され、ドライランでも実行されます。

パネルには独自のアカウントがあります。最初の Owner はコマンドラインでのみ作成でき、Web からは作成できません：

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

パスワードはエコーなしで 2 回尋ねられます（スクリプトでは `--password-stdin` で標準入力から読み取れます）。このコマンドは「ストレージの選択」の設定（`--config shieldon.json`、`SHIELDON_DB_*` の環境変数、または MySQL と PostgreSQL 用に `shieldonCli()` を使うアプリ独自のスクリプト）も読めますし、デフォルトエクスポートがパネルのオプション、またはそれを返す関数であるモジュールも読めます。その場合、コマンドはその `accounts`（と `sessions`、`hasher`）を使います。`npx shieldon admin --help` ですべてのタスクとオプションが表示されます。パスワードは PBKDF2-HMAC-SHA256、600 000 回の反復でハッシュされます。新しいパスワードを設定すると、古いパスワードでサインインしたすべてのセッションが、サーバーがセッションをどのストアに保持していても（サーバー自身のメモリーも含めて）終了します。各セッションはサインイン時のパスワードハッシュのフィンガープリントを保持しており、パネルはリクエストのたびにそれを確認するからです。

サインインはパネルの仕様に従います。誤ったパスワードはユーザー名とアドレスの組（1 分に 5 回）とアドレス単位（20 回）で、誤ったコードはアカウント単位（1 つのアドレスから 1 分に 5 回、全アドレス合計で 15 分に 15 回）でスロットリングされます。新しいパスワードには、同じリクエスト内で現在のパスワードが必要です。二要素認証のオン／オフと新しいリカバリーコードの発行には、直近 15 分以内に入力したパスワード（またはコード）が必要です。すべてのサインインとアカウントのイベントは監査ログに記録され、「監査ログ」ページに一覧表示されます。`shieldon admin` による変更（create、password、reset-2fa）も、コマンドラインによるものとして同様に記録されます。`SqlAuditStore` は `panel_audit` テーブル（`PanelSqlSchema` が作成）に、`InMemoryAuditStore` はこのプロセスのメモリーに、最新の 10 000 件を保持します。`audit` オプションとその型は、パネルの監査ログが完成するまで実験的な扱いで、マイナーリリースで変わる可能性があります。`Shieldon.create()` を使う場合、`panelOptions()` は設定からこれらのストアすべてと、ファイアウォールの `ArrangedPipeline` およびその `visitors` を渡すので、「エッジ」ページには `trustedProxies` のプリセットが表示されます。
パネルのページは、15 言語すべてでこのパッケージのこと（アプリの静的設定とパイプライン、`npx shieldon` コマンド、Node.js）を説明しており、PHP パッケージの `config/shieldon.php`、`.env`、`php artisan` には触れません。ただし例外が 3 つあります。これらはフロントエンドがメッセージではなくコンポーネント内に書いている文言で、仕様側で後の段階に対応します。最初の Owner が作成されるまで、サインインページのセットアップのヒントには `php artisan shieldon:admin create` と表示されます（代わりに上記の `npx shieldon admin create` を実行してください）。また、「システム」ページの代替設定パスと「API キー」ページの MCP インストールコマンド（この移植版ではまだ提供していないページや状態）には、`config/shieldon.php` と `composer require laravel/mcp` が表示されます。
[PANEL.md](../PANEL.md) にその一覧があります。
[PANEL.md](../PANEL.md) には、フロントエンドを PHP リポジトリからどうコピーしてビルドするか、そしてこのサーバーが PHP 版とどこで異なるかも書かれています。

## ドキュメント

[ドキュメント一覧](https://terrylinooo.github.io/shieldon.js/ja/guide/)では各ドキュメントの概要をまとめています。

- **はじめに：** [インストール](https://terrylinooo.github.io/shieldon.js/ja/guide/installation.html)、[動作の仕組み](https://terrylinooo.github.io/shieldon.js/ja/guide/how-it-works.html)、[設定](https://terrylinooo.github.io/shieldon.js/ja/guide/configuration.html)、[ミドルウェア](https://terrylinooo.github.io/shieldon.js/ja/guide/middleware.html)、[フレームワーク](https://terrylinooo.github.io/shieldon.js/ja/guide/frameworks.html)
- **保護機能：** [ルールコンポーネント](https://terrylinooo.github.io/shieldon.js/ja/guide/rule-components.html)、[ハニーポット](https://terrylinooo.github.io/shieldon.js/ja/guide/honeypot.html)、[スキャナープローブ](https://terrylinooo.github.io/shieldon.js/ja/guide/scanner-probes.html)、[他サイト向けリクエストの BAN](https://terrylinooo.github.io/shieldon.js/ja/guide/cross-site-bans.html)、[JavaScript Cookie](https://terrylinooo.github.io/shieldon.js/ja/guide/javascript-cookie.html)、[CAPTCHA ドライバー](https://terrylinooo.github.io/shieldon.js/ja/guide/captcha.html)
- **運用：** [ストレージ](https://terrylinooo.github.io/shieldon.js/ja/guide/storage.html)、[アラート](https://terrylinooo.github.io/shieldon.js/ja/guide/alerts.html)、[エッジファイアウォール](https://terrylinooo.github.io/shieldon.js/ja/guide/edge-firewalls.html)、[fail2ban によるサーバー上でのブロック](https://terrylinooo.github.io/shieldon.js/ja/guide/fail2ban.html)、[複数サーバーでの運用](https://terrylinooo.github.io/shieldon.js/ja/guide/several-servers.html)、[既知の制限事項](https://terrylinooo.github.io/shieldon.js/ja/guide/known-limitations.html)
- **組み込みステージの先へ：** [拡張](https://terrylinooo.github.io/shieldon.js/ja/guide/extending.html)

[PORTING.md](../PORTING.md) では PHP の各ファイルと対応する TypeScript ファイルの対応表と、PHP 版との意図的な相違点をすべて記載しています。リリースごとの変更点は [CHANGELOG.md](../CHANGELOG.md) をご覧ください。

## 他の言語版

- [PHP](https://github.com/terrylinooo/shieldon)：オリジナル版。Laravel とのファーストクラス統合と管理パネルを備えています（[ドキュメント](https://terrylinooo.github.io/shieldon/)）。
- [Python](https://github.com/terrylinooo/shieldon.py)。
- [Go](https://github.com/terrylinooo/shieldon.go)。

## 開発

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

ドキュメントサイトは `docs/` にあります。そこで `npm run docs:dev` を実行するとサイトが起動し、`npm run docs:check -- <code>` で翻訳をチェックできます。

## 著者

**Terry Lin** によって開発されました — [terryl.in](https://terryl.in) · [Blog (日本語)](https://terryl.in/ja/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com/ja/)

## ライセンス

MIT。[LICENSE](../LICENSE) を参照してください。
