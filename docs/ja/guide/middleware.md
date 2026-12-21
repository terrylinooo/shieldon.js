# ミドルウェア

[すべてのドキュメント](README.md)

Shieldon に必要なのは Node.js だけです。ステージ、ストア、`Firewall` を自分で構築し（[インストール](installation.md)）、ミドルウェアでサーバーの前段に配置します。このページでは、ミドルウェアの 3 つの形式、すべてのオプション、ブロックしたリクエストとチャレンジフォームの扱い、ストアが失敗したときの動作、そして判定に自分で応答する方法を説明します。Express、Fastify、Koa などについては、[フレームワーク](frameworks.md)を参照してください。

## 3 つの形式 {#three-forms}

- `shieldonHandler(options, listener)` は `node:http` のリクエストリスナーをラップします。
- `shieldonMiddleware(options)` は同じものを connect / Express のミドルウェア（`(req, res, next)`）として提供します。
- `new Shield(options).handle(req, res)` は上の 2 つが内部で呼び出しているもので、Node の `req` と `res` を渡してくれるあらゆるフレームワークで使えます。リクエストに応答した場合は `true` で、リクエストがアプリケーションへ進む場合は `false` で解決されます。

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## オプション {#options}

| オプション       | デフォルト                      | 内容                                                                                                                                                                                                                                                         |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `firewall`       | （必須）                        | すべてのリクエストを検査する `Firewall`。                                                                                                                                                                                                                    |
| `visitors`       | `new VisitorFactory()`          | `Visitor` を構築します。信頼済みプロキシ、または `VisitorFactory.forEdge()`。                                                                                                                                                                                |
| `captcha`        | なし                            | チャレンジを受けた訪問者が解く CAPTCHA。`resolve` と一緒に指定するか、どちらも指定しないでください（片方だけだとスローします）。指定しない場合、チャレンジを受けた訪問者には BAN が終わるまで拒否ページが表示されます。                                      |
| `resolve`        | なし                            | `ResolveChallenge`。回答をチェックし、一時的な BAN を解除し、カウントをリセットします。                                                                                                                                                                      |
| `challengePath`  | `'/shieldon/challenge'`         | チャレンジフォームの POST 先。そこへの POST にはミドルウェア自身が応答します。                                                                                                                                                                               |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | 1 クライアント（IPv4 アドレス、または IPv6 /64。ビット数は `ipv6Prefix` で指定）がウィンドウあたりに送信できるチャレンジ POST の回数で、PHP パッケージの `throttle:10,1` に相当します。超えると Retry-After 付きの 429 を返します。`null` でオフになります。 |
| `counters`       | プロセス内ストア                | チャレンジの制限をカウントする `CounterStore`。アプリが複数のプロセスで動作する場合は、共有ストア（`SqlCounterStore` など）を渡してください。                                                                                                                |
| `clock`          | `new SystemClock()`             | チャレンジの制限に使う時計。                                                                                                                                                                                                                                 |
| `sessionId`      | なし                            | `(req) => string \| null`：セッションフィルター用の訪問者のセッション。                                                                                                                                                                                      |
| `locale`         | `'en'`                          | ページと CAPTCHA の言語（値、または `(req, res) => value`）。アラビア語、ヘブライ語、ペルシア語などでは `dir="rtl"` も設定されます。                                                                                                                         |
| `nonce`          | なし                            | ページの Content-Security-Policy の nonce（値または関数）。ページの `<style>` と CAPTCHA のスクリプトに付与されます。                                                                                                                                        |
| `texts`          | 英語                            | 翻訳したページのテキスト。キーは `PAGE_TEXTS` に従います（値または関数）。                                                                                                                                                                                   |
| `captchaTexts`   | 英語                            | 翻訳した CAPTCHA のテキスト（`image.label`、`pow.working` など。`FormOptions` を参照）。                                                                                                                                                                     |
| `contactUrl`     | なし                            | ブロックを誤りだと考える訪問者のためのリンク。http(s) または mailto の URL、あるいはパスを指定します。それ以外はスローします。                                                                                                                               |
| `showReason`     | `false`                         | 理由コード（`minutely_limit` など）をページと JSON に表示します。                                                                                                                                                                                            |
| `maxBodyBytes`   | `65536`                         | 読み取るチャレンジフォームの最大サイズ。これより大きいものには 413 を返します。                                                                                                                                                                              |
| `skip`           | なし                            | `(req) => boolean`：ヘルスチェックなど、ファイアウォールが関与しないリクエスト。                                                                                                                                                                             |
| `onError`        | 素の 500                        | `shieldonHandler` のみ：ファイアウォールやストアが失敗したときの処理。`shieldonMiddleware` は代わりに `next(error)` を呼び出します。                                                                                                                         |

## ミドルウェアが行うこと {#what-the-middleware-does}

- **ファイアウォールはフェイルクローズで動作します。** ストアが失敗した場合、リクエストがチェックされずに通過することはありません。`shieldonHandler` は 500 を返し（エラーの名前とメッセージを標準エラー出力に書き出します。シークレットは決して書き出しません）、connect ミドルウェアはエラーを `next(error)` に渡し、`Shield.handle()` は何も送信しないうちに reject します。
- **チャレンジフォーム**は `challengePath` に POST され、リクエストされたページを保持する hidden の `return` フィールドを含みます。サイト外へ出る可能性のあるもの（`//host`、スキーム、バックスラッシュ）は代わりに `/` へ戻されるため、フォームがオープンリダイレクトになることはありません。CAPTCHA を解くとそのページへの 303 が返され（JSON クライアントには `{"passed": true, "redirect": ...}`）、間違えると新しい CAPTCHA とともに 422 でページが再表示されます。永久 BAN された訪問者には、CAPTCHA をチェックせずに拒否ページが返されます。フォームはリクエスト（`application/x-www-form-urlencoded`）から読み取られ、先にボディパーサーが実行されている場合は `req.body` から読み取られます。
- **チャレンジフォームにはレート制限があります。** `challengePath` への POST はすべて、CAPTCHA ドライバーにかかわらず、クライアントの `challengeLimit`（デフォルトは PHP パッケージの `throttle:10,1` と同じく 1 分あたり 10 回）に対してカウントされます。制限がなければ、スクリプト化されたソルバーが解いて、カウントがリセットされた状態で再び通され、また同じことを繰り返せてしまいます。さらに reCAPTCHA と Turnstile のドライバーは、POST のたびに Google や Cloudflare を呼び出すことになります。制限を超えたクライアントには Retry-After 付きの 429 が返され、その POST はチェックされません。制限はオンのままにしてください。複数のプロセスで動作させる場合は、共有の `counters` を渡してまとめてカウントさせてください。
- **ページは決してキャッシュされません**（`Cache-Control: no-store, private`）。また表示されるのは `Verdict.visibleContext()`、つまり BAN の継続時間と待機順位だけです。
- **1 リクエストにつき 1 回。** 2 つのレイヤーでミドルウェアを使っていても、リクエストがファイアウォールを通るのは 1 回だけです。
- **CAPTCHA のスタイル。** スタイルを持つドライバー（スライダーパズル）のスタイルは、自動的にページの `<style>` に挿入されます。
- **最初に実行してください。** ルートや静的ファイルより前に、すべてのリクエストに対して実行します。スキャナープローブとハニーポットは、自分に届いたリクエストしか見ることができません。

## 判定の読み取り {#reading-the-verdict}

`verdictOf(req)` は、ファイアウォールが通過させたリクエストの判定を返します。たとえばログに記録したり、信頼されたクローラーに対して処理を省いたりするのに使えます。ファイアウォールが検査していないリクエストでは `undefined` になります：

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## 判定に自分で応答する {#answering-the-verdict-yourself}

独自のページを使う場合は、ミドルウェアを使わずに、`VisitorFactory` で `Visitor` を構築し、`Firewall` に問い合わせて、その判定に応答します：

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

チャレンジを受けた訪問者にはフォームが必要です。`captcha.form(visitor, options)` がそのフィールドを返し、`resolve.run(visitor, captcha, input)` が POST された回答をチェックして、一時的な BAN を解除し、カウントをリセットします。そのパスのレート制限は自分で行ってください。ミドルウェアを使えば、これらすべてを代わりに行ってくれます。

## 関連項目 {#see-also}

- [フレームワーク](frameworks.md)。
- [動作の仕組み](how-it-works.md)：ステージと判定。
- [設定](configuration.md#pages-and-translations)：ページの翻訳。
