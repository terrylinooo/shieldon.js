# CAPTCHA ドライバー

[すべてのドキュメント](README.md)

チャレンジを受けた訪問者には CAPTCHA を含むページが表示されます。CAPTCHA を解くと一時的な BAN が解除され、フィルターのカウントがリセットされるため、次のリクエストが通過するようになります。ミドルウェアには、ドライバーを `captcha` として、`ResolveChallenge` を `resolve` として渡します。

## ドライバーの選択 {#choosing-a-driver}

| ドライバー                 | 訪問者の操作                                                                                               | サードパーティ |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------- |
| `ImageCaptcha`             | 画像に表示された文字を入力します。                                                                         | なし。         |
| `ProofOfWorkCaptcha`       | 操作不要。ブラウザーがしばらく計算を実行し、自動でフォームを送信します。                                   | なし。         |
| `SliderCaptcha`            | 画像の欠損箇所にパズルピースをドラッグします（または矢印キーで移動します）。                               | なし。         |
| `ReCaptcha`、`ReCaptchaV3` | Google のチェックボックスにチェックを入れるか、操作不要です（v3 はバックグラウンドでスコアを判定します）。 | Google。       |
| `Turnstile`                | 通常は操作不要で、Cloudflare が判定します。                                                                | Cloudflare。   |

```ts
import { FetchFormPoster, ImageCaptcha, ProofOfWorkCaptcha, SliderCaptcha, Turnstile } from 'shieldon';

const secret = process.env['SHIELDON_CAPTCHA_SECRET'] ?? ''; // at least 16 random bytes

const image = new ImageCaptcha(secret, counters, clock, { length: 6 });
const pow = new ProofOfWorkCaptcha(secret, counters, clock, { maxNumber: 250_000 });
const slider = await SliderCaptcha.create(secret, counters, clock, {
  backgrounds: ['/var/lib/myapp/puzzle.png'],
  cacheDirectory: '/var/cache/myapp/shieldon',
});
const turnstile = new Turnstile(
  new FetchFormPoster({ timeout: 5000 }),
  process.env['TURNSTILE_SITE_KEY'] ?? '',
  process.env['TURNSTILE_SECRET_KEY'] ?? '',
);
```

- 画像とスライダーパズルは、画像ライブラリを一切使わずに描画されます（ビットマップフォントと、`node:zlib` を利用した PNG エンコーダーを使用します）。スライダーの背景画像はインターレースされていない PNG ファイルである必要があります（パズルの約 2 倍のサイズがあれば十分です）。ただし `codec` を渡した場合は別です。`codec` は、すでに使用している画像ライブラリを利用する `SliderImageCodec` で、JPEG、GIF、WebP など任意の形式の背景画像を RGBA バイト列として読み込み、写真を JPEG として返すこともできます：

  ```ts
  import sharp from 'sharp';
  import type { SliderImageCodec } from 'shieldon';

  const codec: SliderImageCodec = {
    decode: async (bytes) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, data };
    },
    encode: async ({ width, height, data }) => ({
      type: 'image/jpeg',
      bytes: await sharp(data, { raw: { width, height, channels: 4 } })
        .jpeg({ quality: 70 })
        .toBuffer(),
    }),
  };

  const slider = await SliderCaptcha.create(secret, counters, clock, {
    backgrounds: ['/var/lib/myapp/puzzle.jpg'],
    codec,
  });
  ```

  codec で読み込んだ背景画像は、プロセスごとに一度だけデコードされ、`cacheDirectory` には保存されません。

- reCAPTCHA と Turnstile は、グローバルな `fetch` を利用する `FetchFormPoster` を通じて検証を行います。タイムアウトが設定され、リダイレクトは拒否されます。`ReCaptchaV3` では、スコアが `minScore`（0.5）未満となった訪問者にはフォールバック用のパズルが用意されていないため、人間が確実に到達できなければならないページではこれのみに頼らないでください。
- reCAPTCHA または Turnstile の回答が 1 回送信されるたびに、Google または Cloudflare へのリクエストが 1 回発生します。ミドルウェアのチャレンジ制限（デフォルトではクライアントごとに 1 分間に 10 回まで）は、クライアントがチャレンジのパスを通じてプロバイダーへリクエストを大量送信するのを防ぎます。これらのドライバーを使う場合は、この制限をオフにしないでください。ミドルウェアではなく独自のコードでチャレンジフォームを処理する場合は、その前段にレート制限を設けてください。
- プロバイダーのスクリプトは、あなたのサイトの Content-Security-Policy で許可されている必要があります。ページの nonce を `nonce` としてミドルウェアに渡してください。

## セルフホスト型トークン {#self-hosted-tokens}

3 種類のセルフホスト型ドライバーはセッションを使用しません。フォームには訪問者の IP アドレスに紐づけられたトークンが含まれ、1 回の試行のみ有効で、使用されるとカウンターストアで使用済みとして記録されます。トークンは、ドライバーに渡したシークレットで署名されます。複数サーバーで運用する場合は、各サーバーで同じシークレットと同じカウンターストアを共有する必要があります。

## Proof of Work {#proof-of-work}

ページがランダムなソルトと秘密の数値の SHA-256 ハッシュを公開し、ブラウザー上のスクリプトがその数値が見つかるまで数値を試してから、フォームを送信します。サーバーは 1 回のハッシュ計算で回答を検証します。スクリプトはページにインラインで埋め込まれ、外部ファイル、Cookie、トラッキングは一切使用しません。

この方式が証明するのは「クライアントが JavaScript を実行できること」であり、CPU 負荷をかけること自体が目的ではありません。自動化されたソルバーはトークン 1 つあたり数ミリ秒のコストで解くことができ、解けばチャレンジが解除されます。スクレイパーがそれを行える頻度を抑えるのは、ミドルウェアのチャレンジ制限（デフォルトではクライアントごとに 1 分間に 10 回まで。[ミドルウェアのオプション](middleware.md#options)の `challengeLimit`）です。それ以上の対策が必要な場合は、画像、Turnstile、または reCAPTCHA を使用してください。`maxNumber` は難易度を設定します（1,000〜10,000,000）。デフォルトの 250,000 では、最悪の場合でもデスクトップブラウザーで約 0.3 秒、スマートフォンで 1〜3 秒程度です。

## スライダーパズル {#slider-puzzle}

画像からジグソーパズル形の欠損部分が切り抜かれ、訪問者はマウス、指、ペンでピースをそこへドラッグするか、矢印キーで移動して Enter キーを押します。画像 CAPTCHA に対する利点はタッチスクリーンでの使いやすさだけで、それ以上のものではありません。当てずっぽうで推測するスクリプトでも試行の約 5% は通過でき、欠損箇所はテンプレートマッチングで見つけられ、ドラッグ操作のチェックは訪問者のブラウザーで行われます。スクリプトを抑止するのは **ミス上限** です。誤った回答が `maxMisses`（3 回）に達すると、クライアントは最大 `missWindow` 秒（600 秒）待たされます。ここでは同じアドレスの背後にいる全員が 1 つのクライアントとして扱われるため、共有アドレスを使う訪問者は、他の人のミスによって締め出される場合があります。`maxMisses: 0` にするとこの上限はオフになります。

このドライバーは独自のスタイルを持っています（`hasStyles(captcha)`）。ミドルウェアはそれを自身のページの `<style>` に挿入します。各背景画像をパズルの 2 倍のサイズに縮小したコピーがプロセス内に保持され、`cacheDirectory` を指定した場合はディスクにも保存されます（所有者のみが読み取り可能）。

## 翻訳 {#translations}

各ドライバーの文言は、ドライバーごとのキー（`noscript`、`image.label`、`pow.working`、`slider.hint` など。`FormOptions` を参照）で管理されています。翻訳はミドルウェアの `captchaTexts` として、言語は `locale` として渡してください。

## 独自のドライバー {#your-own-driver}

`CaptchaInterface` を実装します。`form(visitor, options)` はフォームのフィールドを HTML として返し（すべての値はエスケープします）、`verify(visitor, input)` は送信されたフィールドが正解かどうかを返します。どちらも非同期にできます。エラーは必ず失敗として扱い、決して通過させてはいけません。フォームにスタイルが必要なドライバーは、`styles()` メソッドも持ちます。

## 関連項目 {#see-also}

- [ミドルウェア](middleware.md#what-the-middleware-does)：チャレンジフォーム。
- [動作の仕組み](how-it-works.md#verdicts)。
