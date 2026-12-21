# JavaScript Cookie

[すべてのドキュメント](README.md)

`CookieFilter` は、JavaScript を実行しないクライアントに対してチャレンジを課します。このページでは、このフィルターの有効化方法、Cookie を設定するスクリプト、Cookie が送信されるリクエスト（AJAX、シングルページアプリケーション、別ホスト、API クライアント）、そしてこのフィルターでは防げないものについて説明します。

## 有効化する {#turning-it-on}

1. ほかのフィルターと一緒に、このフィルターをパイプラインに追加します：

   ```ts
   import { CookieFilter } from 'shieldon';

   const cookieFilter = new CookieFilter(counters, clock); // { name: 'ssjd', value: '1', limit: 5, window: 3600 }

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // ... the other rules and filters
     cookieFilter,
   ]);
   ```

2. レンダリングするすべてのページの `<head>` 内に、独自のスクリプトよりも前にこのフィルターのスクリプトを出力します：

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   これは有効期限 30 日の Cookie を設定する、1 つのインラインスクリプトです：

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

その後、ブラウザーは同じホストへのすべてのリクエスト（ページからの `fetch` や XHR 呼び出しを含む）にこの Cookie を付与して送信するため、リクエストは通過します。この Cookie を持たないリクエストはクライアントごとにカウントされます。初回アクセス時にはまだ Cookie を持っていないため、`window` 秒（1 時間）以内に `limit` 回（5 回）までは通過します。それを超えた次のリクエストでチャレンジが発生し、チャレンジを受けた他の訪問者と同様にクライアントが BAN されます。

## AJAX と API {#ajax-and-apis}

重要なのはリクエストが AJAX かどうかではなく、クライアントがスクリプトを実行したかどうかです：

| リクエスト                                                                         | Cookie を持つか？                                       |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------- |
| スクリプトを出力したページからの `fetch` / XHR                                     | はい（同一ホストの場合）。                              |
| 同一ホスト上で、サーバーが HTML をレンダリングしないシングルページアプリケーション | アプリ自身が Cookie を設定する場合のみ（後述）。        |
| 別ホスト上のフロントエンド（`app.example.com` から `api.example.com` を呼び出す）  | いいえ。Cookie はそのページのホスト専用に設定されます。 |
| curl、モバイルアプリ、Webhook、他サーバー、API クライアント                        | いいえ。                                                |

Cookie を持たないクライアントは `limit` 回のリクエスト後にチャレンジを受けます。JSON を要求するクライアントはステータス 403 の `{"message", "action": "challenge"}` を受け取りますが、API クライアントはこれを解くことができません。そのため、このようなクライアント向けのルートは、このフィルターを実行するファイアウォールの対象外にしてください。ミドルウェアをページにのみマウントするか、API にはこのフィルターを含まないパイプラインを持つ 2 つ目の `Firewall` を用意します。ミドルウェアの `skip` オプション（`(req) => boolean`）を使うと、リクエストをすべてのステージの対象外にできます。

## サーバーがレンダリングしないフロントエンド {#a-front-end-your-server-does-not-render}

サーバーがレンダリングしないフロントエンド（静的なシングルページアプリケーション）では、最初のリクエストを送信する前に、フィルターの `name` と `value` に一致する名前と値で同じ Cookie を設定します：

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## このフィルターで防げないもの {#what-it-does-not-stop}

この Cookie には秘密情報が含まれておらず、JavaScript から書き込むため `HttpOnly` にすることもできません。そのため、手動でこの Cookie を設定するボットは通過します。このフィルターはスクリプトを一切実行しないクライアントをふるい落とすためのものであり、頻度フィルターによるカウントはすべてのクライアントに対して引き続き適用されます。

## 関連項目 {#see-also}

- [動作の仕組み](how-it-works.md#filters)：その他のフィルター。
- [CAPTCHA ドライバー](captcha.md)：チャレンジを受けたクライアントに表示される画面。
