# インストール

[すべてのドキュメント](README.md)

このガイドでは、Node.js アプリケーションに Shieldon をインストールする手順を説明します。パッケージの導入、テーブルの作成、ファイアウォールとミドルウェアの設置、プロキシ配下でのクライアントアドレスの取得、定期クリーンアップまでを扱い、最後に確認方法と Shieldon アップデート後の手順を記載しています。Express、Fastify、Koa などのフレームワークについては、[フレームワーク](frameworks.md)を参照してください。

## 動作要件 {#requirements}

- Node.js 22.13 以上。パッケージは ESM のみで、厳格な TypeScript で書かれており、型定義も同梱しています。
- ランタイム依存関係はありません。Shieldon は `node:` の組み込みモジュールとグローバルな `fetch` だけを使用します。
- 保存するルール、ログ、設定用のストア：`node:sqlite`（組み込み）経由の SQLite、または既にお使いのドライバーの上に数行を書くだけで使える MySQL、MariaDB、PostgreSQL。[ストレージ](storage.md)を参照してください。
- フィルターのカウント用に、すべてのプロセスが共有するカウンターストア：SQL ストア、またはすべてのプロセスから到達できるキャッシュ（単一ホストなら `FileCache`、複数ホストにまたがるなら Redis や Memcached のアダプター）。プロセス内ストアはプロセスごとに別々にカウントするため、リクエストを複数のプロセスに分散させるクライアントは制限をすり抜けてしまいます。
- 画像 CAPTCHA、Proof of Work CAPTCHA、スライダー CAPTCHA には何も必要ありません（画像ライブラリを使わずに描画します）。Google reCAPTCHA と Cloudflare Turnstile にはそれぞれのキーが必要です。[CAPTCHA ドライバー](captcha.md)を参照してください。

## パッケージのインストール {#install-the-package}

```sh
npm install shieldon
```

## テーブルの作成 {#create-the-tables}

SQL ストアは PHP パッケージの PDO ストアと同じテーブルを使用するため、PHP アプリケーションと Node アプリケーションで 1 つのデータベースを共有できます。`SqlSchema` は不足しているものだけを作成し、それ以外には手を付けないので、デプロイのたびに実行してください：

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

テーブルのプレフィックスは `Database` の第 2 引数です（デフォルトは `shieldon_`）。

> **ファイアウォールがリクエストを受け付ける前にテーブルを作成してください。** 保存されたルールはリクエストごとに読み込まれます。テーブルが存在しない間、およびデータベースがダウンしている間は、ミドルウェアを通るリクエストはチェックされずに通過するのではなく、エラーで失敗します。ファイアウォールはフェイルクローズで動作します。

## サーバーを保護する {#protect-your-server}

ステージ、ストア、`Firewall` は起動時に一度だけ構築し、ミドルウェアをアプリケーションの前段に配置します。以下は、ストアに SQLite を使った `node:http` サーバーの例です：

<!-- test/plain-node-setup.test.ts runs this wiring. -->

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
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

ファイアウォールが通過させたリクエストは、あなたのリスナーに届きます。ブロックされたリクエストには 403 ページ（チャレンジの場合は CAPTCHA 付き）か 503 キュー待機ページが返され、クライアントが JSON を求めている場合は JSON が返されます。CAPTCHA フォームは `/shieldon/challenge` に POST され、CAPTCHA を解いた訪問者は元々リクエストしたページへ戻されます。

- Express や connect では、代わりに `shieldonMiddleware()` を同じオプションでルートより前に使用してください。[フレームワーク](frameworks.md)を参照してください。
- [ミドルウェア](middleware.md)には、セッションフィルター用のセッション ID、ページの言語、Content-Security-Policy の nonce など、すべてのオプションが記載されています。
- 必要なステージを追加してください：[ハニーポット](honeypot.md)、[スキャナープローブ](scanner-probes.md)、信頼されたクローラー、その他[動作の仕組み](how-it-works.md)で紹介しているルールやフィルター。実行させたい順に `InspectionPipeline` に渡します。
- ファイアウォールはルートや静的ファイルより前に、すべてのリクエストに対して最初に実行してください。スキャナープローブとハニーポットは、自分に届いたリクエストしか見ることができません。

## CDN やロードバランサーの配下で使う {#behind-a-cdn-or-a-load-balancer}

CDN やロードバランサーの配下では、接続は訪問者ではなくプロキシから来ます。Shieldon に設定しない限り、すべての訪問者がプロキシのアドレスを持つことになります。全員が 1 組のカウンターを共有し、数分間アクセスが集中しただけで全員にチャレンジが出され、BAN はプロキシに、つまりすべての訪問者に課されてしまいます。実際のトラフィックの前にミドルウェアを置く前に、必ず次の設定を行ってください：

- **エッジの配下では**（Cloudflare、Amazon CloudFront、Google のロードバランサー、Azure Front Door）、そのエッジ用に訪問者を構築します：

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  これにより Shieldon は、接続がエッジの公開アドレス範囲から来た場合に限り、エッジのヘッダーからクライアントのアドレスを読み取ります。[エッジ配下での実際のクライアント IP](edge-firewalls.md#the-real-client-ip-behind-an-edge) を参照してください。

- **自前のロードバランサーやリバースプロキシの配下では**、そのアドレスを列挙します：`new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`。Shieldon は `X-Forwarded-For` を右側から辿り、これらのアドレスを読み飛ばします。さらにその前段にエッジもある場合は、[複数サーバーでの運用](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)を参照してください。

このファクトリーを `visitors` としてミドルウェアに渡してください。Shieldon はクライアント IP を自分で読み取るため、Express の `trust proxy` やフレームワークの同様の設定は参照されません。

## クリーンアップのスケジュール {#schedule-the-clean-up}

以下はリクエストの処理中ではなく、cron やスケジューラーから 1 台のサーバーだけで実行してください：

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## セットアップの確認 {#check-the-setup}

サーバーと同じ設定のスクリプトから、架空のリクエストを 1 件ファイアウォールに通してみると、ストアが応答するかどうかと、パイプラインがどう判定するかを確認できます：

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

これを実行すると、実際のリクエストと同様に、そのアドレスのリクエストが 1 件カウントされます。

## Shieldon のアップデート後 {#after-updating-shieldon}

`npm update shieldon` の後は：

1. 新しいテーブルやカラムのために `new SqlSchema(db).create()` を実行してください（上記のとおり、デプロイのたびに実行します）。
2. 変更点は [CHANGELOG.md](../../../CHANGELOG.md) で確認してください。

## 関連項目 {#see-also}

- [動作の仕組み](how-it-works.md)：ファイアウォールが各リクエストに対して何を行うか。
- [ミドルウェア](middleware.md)：ミドルウェアのすべてのオプション。
- [設定](configuration.md)：各ステージのオプション。
