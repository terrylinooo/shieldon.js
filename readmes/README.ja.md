<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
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

CDN やロードバランサーの背後で運用する場合は、事前にファイアウォールへ設定を伝えてください（`visitors: new VisitorFactory({ trustedProxies: [...] })`、または `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`）。設定しない場合、すべての訪問者がプロキシのアドレスとして認識され、プロキシ自体が BAN されてしまいます。詳細は[インストール](https://terrylinooo.github.io/shieldon.js/ja/guide/installation.html#behind-a-cdn-or-a-load-balancer)を参照してください。クリーンアップ（`PruneExpired`、`counters.prune()`）は 1 台のサーバーでスケジュール実行してください。

各手順の詳細は[インストール](https://terrylinooo.github.io/shieldon.js/ja/guide/installation.html)で、Express、Fastify、Koa、Hono、NestJS、Next.js での使い方は[フレームワーク](https://terrylinooo.github.io/shieldon.js/ja/guide/frameworks.html)で解説しています。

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
```

ドキュメントサイトは `docs/` にあります。そこで `npm run docs:dev` を実行するとサイトが起動し、`npm run docs:check -- <code>` で翻訳をチェックできます。

## 著者

**Terry Lin** によって開発されました — [terryl.in](https://terryl.in) · [Blog (日本語)](https://terryl.in/ja/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com/ja/)

## ライセンス

MIT。[LICENSE](../LICENSE) を参照してください。
