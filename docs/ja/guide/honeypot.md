# ハニーポット

[すべてのドキュメント](README.md)

スキャナーはサイトのスクリプトから API エンドポイントを抽出し、それらへアクセスを試みます。ハニーポットはスキャナーに見つけさせるためのおとりを用意します：ビルドされた JavaScript 内に隠された、決済・注文・アカウントのエンドポイントに見えるおとり URL であり、通常の利用者がリクエストすることは決してありません。このページでは、おとりがリクエストされたときの動作、BAN せずに拒否だけ行うリクエスト、トラップのセットアップ方法、およびトラップを機能させ続ける方法について説明します。

![ハニーポット：TrapGenerator がおとりパスを shieldon-honeypot.json に書き出し、ビルド時にそれらを記述したおとりコードがビルド済み JavaScript に配置されます。おとりをリクエストしたスキャナーは拒否されて BAN され、他サイト向けのブラウザーのリクエストはデフォルトで拒否されるものの BAN されません。](../../images/honeypot.svg)

## トラップの動作 {#what-a-trap-does}

トラップへのリクエストは、どの HTTP メソッドであっても拒否され、そのアドレスが `banSeconds`（86,400、つまり 1 日間。`null` で永久 BAN となり、[エッジファイアウォール](edge-firewalls.md)にもプッシュされます。期限付きの BAN はアプリ内に留まります）のあいだ BAN されます。判定の理由は `honeypot` で、この BAN は `honeypot_ban` として[アラート通知](alerts.md)されます。

このステージは BAN を要求するだけです。BAN を保存するには `Firewall` に `RequestedBans` を渡してください。渡さない場合、トラップへの各リクエストは拒否されるだけで、それ以上のことは起こりません。

## BAN しないヒット {#hits-that-do-not-ban}

ハニーポットがあなた自身の訪問者に対して悪用されないよう、一部のヒットは BAN せずに拒否のみを行います：

- サイト自身のスクリプトによる fetch ではないブラウザーからのリクエスト：`Sec-Fetch-Site` が `same-origin`（または `none`）、`Sec-Fetch-Dest` が `empty`、`Sec-Fetch-Mode` が `cors`（または `same-origin`）であり、かつ `Sec-Purpose` がないリクエストのみが BAN されます。別サイト上の `<img>` がトラップを指している場合や、トラップへのリンク、ユーザーが投稿した HTML 内の `<a ping>` や `<link rel=prefetch>` で誰かが BAN されることはありません。これらのヘッダーを一切送らないリクエスト（スキャナー、スクリプト、コマンドラインクライアント）は、`Sec-Purpose`（プリフェッチやプリレンダー）を送らない限り BAN されます。

  これらのヘッダーはクライアント側の自己申告であるため、すべてのリクエストに `Sec-Fetch-Site: cross-site` を付与するスキャナーは BAN を免れます。トラップへの各リクエストは引き続き拒否されますが、そのアドレスがサイト全体から BAN されることはありません。それでも BAN したい場合は、`banCrossSite: true` を渡してください：`Sec-Fetch-Site: cross-site` または `same-site` を名乗るリクエストは、他のヘッダーに関わらず BAN されるようになります。ただしその代償として、デフォルトで防いでいた攻撃が可能になります：訪問者が開いた任意のページにトラップを指す `<img>` を置かれると、その訪問者が BAN されてしまいます。もっとも、トラップはスクリプト内に隠されているため、外部ページがそれを見つけるにはあなたのバンドルを読み取る必要があります。[他サイト向けリクエストの BAN](cross-site-bans.md) を参照してください。

- 内部アドレス（ループバック、プライベート、CGNAT）。`VisitorFactory` が信頼していないプロキシの背後では、すべてのクライアントがプロキシのアドレスに見えるため、それを BAN すると全員が遮断されてしまいます。まずプロキシを信頼設定してください（[インストール](installation.md#behind-a-cdn-or-a-load-balancer)を参照）。

## セットアップ {#setting-it-up}

1. トラップファイルを一度作成し、アプリと一緒に保管します（コミットするか、サーバー上に書き出してデプロイをまたいで保持します）：

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   これにより `/api/v2/orders/8507519/refund` や `/api/internal/invoices/9447806/pdf` のようなパスが、PHP パッケージの `shieldon-honeypot.json` と同じ形式で書き出されます。`generate()` に `allowed: (path) => boolean` を渡すと、アプリのルートが応答するパスを除外できます。

2. `HoneypotRule` をパイプラインの IP ルールと保存済みルールより下に配置し、`Firewall` に `RequestedBans` を渡します：

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. スキャナーがエンドポイントを探すビルド済みスクリプトに、トラップを配置します。`(await traps.load())?.traps` でトラップ一覧を取得できます（ファイルが存在しないか使用できない場合は `null`）。各 `Trap` には `path` と、エンドポイントらしく見える `name`（`ordersRefund`）があります。これらを、フロントエンドが副作用のためにインポートするモジュールに書き出し、バンドラーがそのモジュールを残すようにします：

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   このコードが呼び出されることはなく、何も実行せず、リクエストも送信しません。

4. デプロイし、すべてのリクエストを HTTP メソッドに関わらずファイアウォールに通します。トラップはあなたのどのルートにも一致しないため、ミドルウェアはルーターの 404 より前に実行される必要があります。

## トラップの管理 {#managing-the-traps}

`await traps.problem()` はトラップファイルを使用できない理由を返し、問題がなければ `null` を返します。`await traps.exists()` はファイルが存在するかどうかを返します。トラップをローテーションするには、新しいファイルを書き出し、フロントエンドを再ビルドして両方を同時にデプロイしてください。ステージは新しい、または編集されたトラップファイルを次のリクエストで読み込みます（リクエストごとに 1 回の `stat()` と、ファイルが変更された場合のみ解析）。トラップファイルがない場合、ステージは全員を通過させます。

ファイルはプレーンな JSON なので、パスを手動で編集することもできます。パスは英字、数字、`.`、`_`、`~`、`-` からなる 2～12 個のセグメントでなければなりません。リクエストは小文字に変換して照合されるため、`/API/V2/...` はトラップ `/api/v2/...` として扱われます。

## 順序における配置 {#where-it-sits-in-the-order}

`HoneypotRule` は IP ルール、保存済みルール、信頼されたクローラーよりも下に配置してください（そうでない場合は[順序チェック](rule-components.md#the-order-check)が警告します）。許可されたアドレスや、スクリプトをレンダリングして見つけた URL を辿る可能性がある信頼されたクローラーは、これによりハニーポットをスキップします。

信頼されたクローラーのユーザーエージェントを名乗っているものの、信頼されたクローラーステージで検証できなかったクライアント（ルックアップ予算の枯渇や DNS の失敗による）は、`crawlers` を渡した場合、最大 10 分間の BAN に留められます。`crawlers` を渡さない場合、またはなりすましを拒否する信頼されたクローラーステージが上にない場合は、その主張は検証されず、他のクライアントと同様に BAN されます。すでに一時的な BAN を受けている訪問者がトラップを踏んだ場合は、他のページと同様にチャレンジページが表示されます（ハニーポットの BAN は一時的な BAN より後に処理されるため）。自社の監視ツールやセキュリティスキャナーをサイトに向ける前には、あらかじめそれらを許可してください。

## 関連項目 {#see-also}

- [スキャナープローブ](scanner-probes.md)：通常の訪問者がアクセスしない URL に対して BAN を行うもう 1 つのステージ。
- [他サイト向けリクエストの BAN](cross-site-bans.md)。
