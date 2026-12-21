# エッジファイアウォール

[すべてのドキュメント](README.md)

Shieldon はどのクライアントを BAN するかを判定し、エッジファイアウォール（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF）はそれらのクライアントがサーバーに到達する前に遮断できます。このページでは、プッシュされるものと決してプッシュされないもの、同期の設定方法、各プロバイダーの設定と制限、そしてエッジ配下での実際のクライアント IP アドレスの読み取り方について説明します。

- [プッシュされる内容](#what-is-pushed)
- [プッシュされない内容](#what-is-never-pushed)
- [同期の仕組み](#how-the-sync-works)
- [セットアップ](#setting-it-up)
- [プロバイダー](#providers)
- [エッジ配下での実際のクライアント IP](#the-real-client-ip-behind-an-edge)

## プッシュされる内容 {#what-is-pushed}

- **永久 BAN と手動 BAN**：すべての手動 BAN（有効期限の有無を問わない）、永久 BAN へエスカレーションされた一時的な BAN、およびステージが要求した無期限の BAN（[ハニーポット](honeypot.md)や[スキャナープローブ](scanner-probes.md)によるもの）。ステージが有効期限付きで要求した BAN はプッシュされません。エッジのリストが頻繁に書き換わってしまい、手動 BAN が上限を超えて押し出されるおそれがあるためです。
- **一時的な BAN はアプリケーション側に留まります。** ファイアウォールはそうした訪問者にチャレンジを提示し、CAPTCHA を解くことで BAN が解除されます。エッジで遮断されたクライアントには、それができません。
- **手動 BAN を優先し、次に新しいものから順に、上限件数までプッシュします**（`maxEntries`、デフォルト 1,000）。これにより、自動 BAN が手動 BAN の枠を奪うことはありません。上限を超えた古い BAN はファイアウォール側に残り、引き続き拒否されます。上限値はプロバイダーの制限内に収めてください（各[プロバイダー](#providers)を参照）。

`DesiredBlocklist.pushes(rule)` は、保存された 1 つのルールに対してこの判定を行います。

## プッシュされない内容 {#what-is-never-pushed}

以下のいずれかと IP アドレスが重複するエントリは、決してプッシュされません：

- 特殊用途のアドレス範囲：プライベート、ループバック、リンクローカル、CGNAT、ドキュメント用、ベンチマーク用、マルチキャスト、および予約済みアドレス空間。
- `neverBlock`：サーバー自身のアドレス、ロードバランサー、オフィスなど、あなたが指定したアドレスや範囲。
- `allowed`：`IpRule` が使用する IP 許可リスト。
- `isTrustedBot` を渡した場合、`TrustedBotRule` によって検証されたクローラー。

## 同期の仕組み {#how-the-sync-works}

各実行では、プロバイダーのリストを読み取り、そこにあるべき BAN と比較して差分を適用します。そのため、解除された BAN や期限切れの BAN はリストから削除され、失敗した実行、プロバイダー側の障害、あるいは手動編集によるズレも次回の実行で正しく修正されます。Shieldon は自身が登録したもの以外をすべて削除するため、**Shieldon 専用のリストを 1 つ用意し**、それを 1 つの WAF ルールでブロックするようにしてください。ここでの処理はリクエスト経路上では一切動作しないため、プロバイダーがダウンしていてもリクエスト処理が遅くなることはありません。クラウド事業者の SDK も不要です。ドライバーはグローバルな `fetch` を通じて各プロバイダーの REST API を呼び出します。

## セットアップ {#setting-it-up}

サーバーと同じ設定とルールストアを使い、cron から同期を実行します（たとえば 5 分ごと）：

<!-- test/plain-node-edge.test.ts runs this example. -->

```ts
import { DesiredBlocklist, EdgeProviders, EdgeSafety, EdgeSync, FetchEdgeHttp } from 'shieldon';

const http = new FetchEdgeHttp({ timeout: 10_000 });

const sync = new EdgeSync(
  new DesiredBlocklist(rules, {
    // Never pushed: your own servers and load balancers, and the list IpRule allows.
    safety: new EdgeSafety({ neverBlock: ['198.51.100.10', '2001:db8::10'], allowed: config.ipAllow }),
    maxEntries: 5000, // the most recent bans first; keep it within your plan's list limit
  }),
  await EdgeProviders.fromSettings(http, {
    cloudflare_api_token: process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] ?? null,
    cloudflare_account_id: process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] ?? null,
    cloudflare_list_id: process.env['SHIELDON_CLOUDFLARE_LIST_ID'] ?? null,
  }),
);

// node shieldon-edge.js --dry-run shows the difference and changes nothing.
for (const result of (await sync.run(process.argv.includes('--dry-run'))).values()) {
  console.log(result.summary());
}
```

- 他のプロバイダーの設定キーも同じ規則（`aws_*`、`google_*`、`azure_*`）に従い、[プロバイダー](#providers)に一覧があります。設定がすべて空のプロバイダーは黙って除外されます。設定されているものの不正または不完全なプロバイダーは除外されたうえで、問題のある設定名とともに報告されます（標準エラー出力、または `fromSettings()` の第 3 引数の `report` コールバックへ）。他のプロバイダーの同期は継続されます。
- まず `--dry-run` 付きで実行してください。認証情報と権限を確認でき、同期で何が変更されるかを、何も変更せずに表示します。
- `run()` は決して reject しません。各プロバイダーの結果には、何が変更されたか、失敗した場合はその理由が、認証情報を伏せた形で示されます。
- 同期は 1 つのリストにつき同時に 1 つだけ実行してください。1 台のサーバーから実行するか、独自のロックの下で実行します。
- `SyncEdge` は同期を実行し、各実行の内容を `EdgeStateRepository`（`SqlEdgeStateRepository`）に記録します。独自のダッシュボードに利用できます。`KeepOffEdge` はアドレスを実行時設定 `edge.never_block` に追加し、次回の同期でそれらを削除させます。
- `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` を `EdgeSafety` に渡すと、`TrustedBotRule` が検証したクローラーもリストから除外されます。

## プロバイダー {#providers}

プロバイダー名は `cloudflare`、`aws`、`google`、`azure` です。各セクションでは、最小権限での設定方法、設定項目、そして `maxEntries` を収めるべき制限について説明します。

### Cloudflare {#cloudflare}

アカウントレベルの **IP リスト** を 1 つ用意し、クライアントを遮断したい各ゾーンで 1 つの **WAF カスタムルール** からそれを使用します。

1. アカウントに IP 型のカスタムリストを作成します（Manage Account > Configurations > Lists）。名前はたとえば `shieldon_bans` とします。他の用途には使わないでください。同期は自身が登録したもの以外をすべて削除します。
2. ゾーンに WAF カスタムルールを追加します。式は `ip.src in $shieldon_bans`、アクションは Block です（[式でのリストの使用](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)）。
3. そのアカウントに対して **Account Filter Lists Edit** の権限だけを持つ API トークンを作成します（[items エンドポイントの権限](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)）。
4. `cloudflare_api_token`、`cloudflare_account_id`、`cloudflare_list_id` を設定します（ID はそれぞれ 16 進数 32 文字です。リスト ID はダッシュボードのリストの URL に含まれているほか、`GET /accounts/{account_id}/rules/lists` からも取得できます）。

制限（[カスタムリスト](https://developers.cloudflare.com/waf/tools/lists/custom-lists/)、[利用可能なプラン](https://developers.cloudflare.com/waf/tools/lists/#availability)、[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)）：

- IP リストには、IPv4 アドレスと /8〜/32 の範囲、IPv6 アドレスと /12〜/128 の範囲を登録できます。それより広い範囲は拒否されます。
- すべてのカスタムリストを合わせたリスト項目数：Free、Pro、Business では 10,000、Enterprise では 500,000 です。Free ではカスタムリストは 1 つだけです。`maxEntries` は、プランの上限から他のリストが使用している件数を差し引いた値より小さく設定してください。
- 12 時間あたり、項目の変更は最大 1,000,000 件、項目を変更する API リクエストは最大 30,000 回です。バッチ 1 つが 1 リクエストになるため、バッチサイズは大きくしてください。デフォルトの 1000 で 5 分ごとに実行する場合、どちらの制限にも遠く及びません。
- Cloudflare はリクエストあたりの項目数の上限を公表していません。バッチサイズ（`CloudflareIpList` の `batchSize`、デフォルト 1000、最大 10,000）はドライバー側の選択です。

### AWS WAF {#aws-waf}

2 つの **IP セット**（`IPV4` と `IPV6` を 1 つずつ。1 つの IP セットは 1 つのアドレスバージョンしか保持できません）を用意し、それぞれを Web ACL の Block ルール内の IP セット参照ステートメントから参照します。1 つのドライバーが両方を管理します。セットを 1 つしか渡さなかった場合、もう一方のバージョンの BAN はサポート外として除外されます。

1. Web ACL のリージョン（CloudFront の場合は `us-east-1` でスコープ `CLOUDFRONT`）に、空の IP セットを作成します。たとえば `shieldon-v4`（IPv4）と `shieldon-v6`（IPv6）です。他の用途には使わないでください。
2. Web ACL にルールを追加します。各セットに対する「IP set」マッチで、アクションは Block です（または、両方を OR ステートメントでまとめた 1 つのルール）。
3. 同期用の IAM ID を作成し、次のポリシーだけを付与します（2 つの ARN は各 IP セットのページに記載されています）：

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["wafv2:GetIPSet", "wafv2:UpdateIPSet"],
         "Resource": [
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v4/a1b2c3d4-...",
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v6/a1b2c3d4-..."
         ]
       }
     ]
   }
   ```

   `aws_scope` が `CLOUDFRONT` の場合、セットはグローバルになるため、ARN は `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...` の形式になります（[AWS WAF V2 のアクション、リソース、および条件キー](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)）。

4. `aws_access_key_id`、`aws_secret_access_key`、`aws_region`、`aws_ipv4_set_name` と `aws_ipv4_set_id`、`aws_ipv6_set_name` と `aws_ipv6_set_id`、そして `aws_scope`（デフォルトの `REGIONAL`、または `CLOUDFRONT`）を設定します。一時的な認証情報を使う場合は `aws_session_token` も設定します。一時的な認証情報は期限切れになるため、同期を実行する仕組みの側で更新する必要があります。

商用リージョンと GovCloud（`us-gov-*`）リージョンがサポートされています（[AWS WAF のエンドポイント](https://docs.aws.amazon.com/general/latest/gr/waf.html)）。中国（`cn-*`）リージョンと分離（`*-iso*-*`）リージョンは、`aws_region` の設定エラーとして拒否されます。アドレスは CIDR 表記（`192.0.2.44/32`）で送信されます。

制限（[AWS WAF のクォータ](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)）：IP セットあたり CIDR 表記で 10,000 アドレス（固定値。ドライバーはそれ以上の書き込みを拒否するため、`maxEntries` はバージョンごとに 10,000 以内に収めてください）。アカウントとリージョンあたりの IP セット数はデフォルトで 100。Update 系アクションの呼び出しは毎秒 1 回、Get 系アクションは毎秒 5 回まで（アカウントとリージョンごと）ですが、バッチサイズ 10,000（デフォルトかつ最大値）であれば、1 回の実行はこの範囲に十分収まります。

### Google Cloud Armor {#google-cloud-armor}

Cloud Armor のセキュリティポリシーのルールには 10 個の範囲しか登録できない（[クォータ](https://docs.cloud.google.com/armor/quotas)）ため、BAN は 1 つの拒否ルールから参照される Network Security の **アドレスグループ** に登録されます。グループは IPv4 か IPv6 のどちらかで、容量と同様に作成時に固定されます（[概要](https://docs.cloud.google.com/armor/docs/address-groups-overview)）。そのため、ドライバーはバージョンごとに 1 つずつ、計 2 つのグループを管理します（どちらか一方を省略することもできます）。アドレスグループには **Cloud Armor Enterprise** が必要で、グローバルなバックエンドセキュリティポリシーでのみ機能します。ドライバーは `node:crypto` を使い、サービスアカウントのキーでサインインします。

セットアップ（[アドレスグループの構成](https://docs.cloud.google.com/armor/docs/address-groups-using)）：

1. Network Security API（`networksecurity.googleapis.com`）を有効にします。
2. グループを作成します。たとえば次のようにします：

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. バックエンドセキュリティポリシーに拒否ルールを追加します。式は `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)` です。
4. サービスアカウントとその JSON キーを作成し、プロジェクトに対して、`networksecurity.addressGroups.get`、`networksecurity.addressGroups.update`、`networksecurity.operations.get` のみを含むカスタムロールを付与します（[get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get)、[addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)、[removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems) のリファレンスに記載された権限と、それらが開始するオペレーションを読み取るための権限です）。事前定義の Compute Network Admin ロールでも動作しますが、はるかに多くの権限が付与されます。
5. `google_credentials`（JSON キーそのもの、またはそれを保存したファイルのパス。同期処理だけが読み取れるようにします）、`google_ipv4_group` と `google_ipv6_group` のいずれかまたは両方、そして任意で `google_project_id`（デフォルトはキーの `project_id`）と `google_location`（`global`）を設定します。

制限（[クォータ](https://docs.cloud.google.com/armor/quotas)）：1 つのグループには作成時に設定した容量まで登録でき、その上限は IPv4 で 150,000 範囲、IPv6 で 50,000 範囲です。1 回の呼び出しで変更できるのは IPv4 で最大 50,000 範囲、IPv6 で最大 20,000 範囲なので、バッチサイズ（デフォルト 1000）は最大 20,000 です。プロジェクトスコープのすべてのグループの容量は、プロジェクト単位および組織単位のクォータにも計上され、IPv6 の範囲は 3 倍として数えられます。`maxEntries` はグループの容量内に収めてください。容量を超えると Google が変更を拒否し、結果にその旨が示されます。

### Azure WAF {#azure-waf}

**Front Door** または **Application Gateway** の WAF ポリシー内の、`IPMatch` 条件を持つカスタムルールを使用します。ドライバーは `{prefix}1`、`{prefix}2`、……（デフォルトでは `ShieldonBans1`、……）という名前で、`azure_first_priority` から始まる優先度（デフォルトでは 90〜99）のルールを管理し、ポリシー内のそれ以外のルールや設定は読み取ったまま変更しません。1 つのルールには最大 600 個の範囲しか登録できないため、BAN は必要な数のルールに分割されます（最大 `azure_max_rules`、デフォルト 10）。

1. Front Door エンドポイントまたは Application Gateway に関連付けられた WAF ポリシーを作成（または選択）します。優先度 `azure_first_priority` から `azure_first_priority + azure_max_rules - 1` までは空けておいてください。他のルールがそのいずれかを使用している間、同期は実行を拒否します。
2. Entra ID にアプリを登録してクライアントシークレットを作成し、そのサービスプリンシパルに、ポリシーに対してのみ、次の権限を持つカスタムロールを付与します：
   - Front Door：`Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read` と `/write`
   - Application Gateway：`Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read` と `/write`（[ネットワークの権限](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)）
3. `azure_tenant_id`、`azure_client_id`、`azure_client_secret`、`azure_subscription_id`、`azure_resource_group`、`azure_policy_name`、`azure_policy_type`（デフォルトの `front_door`、または `application_gateway`）を設定し、必要に応じて `azure_rule_prefix`、`azure_first_priority`、`azure_max_rules`、`azure_values_per_rule`、`azure_match_variable`、`azure_ipv6`（後述）を設定します。

ルールが比較するアドレス：

- Front Door には、Front Door に接続してきたアドレスである `SocketAddr` と、元のクライアントアドレスである `RemoteAddr` があります。後者は通常 `X-Forwarded-For` から取得され、クライアントが書き換えることができます（[IP 制限ルール](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)）。ドライバーはデフォルトで、BAN されたクライアントが変更できない `SocketAddr` を使用します。`azure_match_variable` は、Shieldon がクライアント IP を読み取るヘッダーと一致させる必要があります。`SocketAddr` を使う場合は `X-Azure-SocketIP` を読み取り、決して `X-Azure-ClientIP` を読み取らないでください。そうしないと、Shieldon はクライアントが書き込んだアドレスを BAN し、エッジのルールは別のアドレスを比較することになります。`TrustedEdge.Azure` は `X-Azure-SocketIP` を読み取ります。`RemoteAddr` を設定するのは、Front Door の前段に信頼済みプロキシがあり、Shieldon がそのプロキシが転送するアドレスを読み取る場合だけにしてください。
- Application Gateway のルールは接続元のアドレスである `RemoteAddr` を比較し、その `IPMatch` は IPv4 のみに対応しています（[カスタムルール](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview)）。IPv6 の BAN はサポート外として除外されます。
- Front Door のリファレンスには `IPMatch` が IPv6 に対応しているかどうかが記載されていないため、`azure_ipv6` を設定しない限り、こちらでも IPv6 の BAN は除外されます。書き込みが拒否されると IPv4 の BAN も反映されなくなるため、設定する前に自分のポリシーで試してください。

制限（[Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits)、[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)）：どちらもポリシーあたりのカスタムルールは 100 個までで、独自のルールと共有されます。IP 範囲はカスタムルールあたり（Front Door classic）またはマッチ条件あたり（Front Door Standard / Premium）600 個まで、Application Gateway ではマッチ条件あたり 540 個（CRS 3.2 または DRS では 600 個）までです。`azure_values_per_rule` のデフォルトは Front Door で 600、Application Gateway で 540（最大 600）で、Application Gateway の優先度は 1〜100 です。ドライバーは `azure_max_rules × azure_values_per_rule` 件（デフォルトでは 6,000 件または 5,400 件）を超える書き込みを拒否します。`maxEntries` はその範囲内に収めてください。

## エッジ配下での実際のクライアント IP {#the-real-client-ip-behind-an-edge}

エッジの配下では、接続はエッジから来るため、すべての BAN がエッジのアドレスに対して行われてしまいます。`VisitorFactory.forEdge(edge, { proxies: [...] })` で訪問者を構築し、それを `visitors` としてミドルウェアに渡してください：

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

これにより、Shieldon は接続がエッジの公開している範囲（または指定した `proxies`）から来た場合に限り、`X-Forwarded-For` を右から辿りながら、エッジのヘッダーからクライアントを読み取ります。エッジは一度に 1 つだけ指定できます。エッジごとに送信するヘッダーが異なるためです。

| エッジ                   | ヘッダー                                                  | 信頼する範囲                                                    | 出典                                                                                                                                                                                                                                                                                             |
| ------------------------ | --------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                        | Cloudflare の IP 範囲                                           | [HTTP ヘッダー](https://developers.cloudflare.com/fundamentals/reference/http-headers/)、[IP list API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                                        |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                         | CloudFront のオリジン向けサーバー（`CLOUDFRONT_ORIGIN_FACING`） | [カスタムオリジンの動作](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html)、[ip-ranges.json の構文](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                                           |
| `TrustedEdge.Google`     | `X-Forwarded-For`（ロードバランサー自身のアドレスを除く） | `130.211.0.0/22`、`35.191.0.0/16`、`2600:2d00:1:1::/64`         | [外部アプリケーションロードバランサー](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                                  |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                        | `AzureFrontDoor.Backend` サービスタグ                           | [Front Door のヘッダー](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol)、[オリジンのセキュリティ](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security)、[サービスタグのダウンロード](https://www.microsoft.com/download/details.aspx?id=56519) |

- Google のロードバランサーは `X-Forwarded-For` に `client, load-balancer` を追記するため、ファクトリーは Google の範囲からのホップの後に限り、エントリを 1 つ読み飛ばします。Node.js の前段に置いた独自のリバースプロキシによって、クライアントの位置がずれることはありません。
- `X-Azure-SocketIP` は Front Door の `SocketAddr` ルールが比較するアドレスであり、クライアントが書き換え可能な `X-Azure-ClientIP` が読み取られることはありません。
- AWS Application Load Balancer には公開された IP 範囲がないため、そのサブネットを `proxies` に追加してください。CloudFront と ALB の背後では、ファクトリーは両方を信頼します。
- これらの範囲は公開日とともに Shieldon に同梱されています。Google は IP 範囲を文章でしか公開していないため、Shieldon のリリースとともに更新されます。Cloudflare と AWS の範囲は更新できます（後述）。

同梱されているものより新しい範囲を使うには、スケジュールされたジョブから週に一度、すべてのサーバーで（またはサーバー間で共有するディレクトリに）プロバイダーのリストを取得し、サーバー起動時に読み込みます：

```ts
import { EdgeRanges, TrustedEdge, VisitorFactory } from 'shieldon';

const directory = '/var/lib/myapp/edge-ranges';

// Weekly, from a scheduled job:
const source = EdgeRanges.SOURCES[TrustedEdge.Cloudflare] ?? '';
const ranges = EdgeRanges.parse(TrustedEdge.Cloudflare, await (await fetch(source)).text());
await EdgeRanges.write(TrustedEdge.Cloudflare, ranges, new Date().toISOString().slice(0, 10), source, directory);

// At start-up: the refreshed file when it can be read, the shipped ranges otherwise.
const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare, {
  ranges: await EdgeRanges.load(TrustedEdge.Cloudflare, directory),
});
```

Azure のファイルは URL が毎週変わるため、`EdgeRanges.AZURE_DOWNLOAD` から手動でダウンロードし、その内容を `parse()` に渡してください。`EdgeRanges.toArray()` と `fromArray()` を使えば、ファイルではなく独自のストアに範囲を保存できます。

これが対象とするのは Shieldon 自身の `Visitor` だけです。Express の `trust proxy` や `req.ip` には影響しないため、アプリケーションの他の部分のためにそれらも設定してください。エッジと Node.js の間にロードバランサーがある場合は、[複数サーバーでの運用](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)を参照してください。

## 関連項目 {#see-also}

- [fail2ban](fail2ban.md)：エッジを介さず直接アクセスされる単一サーバー上でのブロック。
- [設定](configuration.md#run-time-settings)：認証情報を暗号化した状態で保存する、実行時設定としてのエッジ設定。
