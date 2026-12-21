# 邊緣防火牆

[所有文件](README.md)

Shieldon 負責決定誰該被封鎖；邊緣防火牆（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF）則能在這些用戶端抵達伺服器前就將其攔截。本頁說明哪些項目會被推送、哪些絕不會被推送、如何設定同步、各家供應商的設定步驟與限制，以及如何在邊緣服務後方讀取用戶端的真實位址。

- [會推送哪些項目](#what-is-pushed)
- [不會推送哪些項目](#what-is-never-pushed)
- [同步的運作方式](#how-the-sync-works)
- [設定方式](#setting-it-up)
- [供應商](#providers)
- [邊緣服務後方的真實用戶端 IP](#the-real-client-ip-behind-an-edge)

## 會推送哪些項目 {#what-is-pushed}

- **永久封鎖與手動封鎖**：所有手動封鎖（無論是否設有到期時間）、由暫時封鎖升級而成的永久封鎖，以及階段所要求的無期限封鎖（[蜜罐陷阱](honeypot.md)與[掃描器探測](scanner-probes.md)所觸發的封鎖）。階段所要求但帶有到期時間的封鎖不會被推送：這類封鎖會造成邊緣清單頻繁變動，並可能將手動封鎖擠出上限之外。
- **暫時封鎖留在應用程式內。** 防火牆會對這些訪客要求驗證，只要解開驗證碼就能解除封鎖；如果在邊緣層就直接攔截，用戶端將永遠無法完成驗證。
- **手動封鎖優先，其次為最新封鎖，最多推送至上限為止**（`maxEntries`，預設 1,000 筆），確保自動封鎖絕不會取代手動封鎖的位置。超過上限的較舊封鎖仍會保留在防火牆中，繼續拒絕該用戶端。請將此上限控制在供應商允許的限制內（參閱各[供應商](#providers)說明）。

`DesiredBlocklist.pushes(rule)` 就是針對單筆已儲存規則進行的這項判斷。

## 不會推送哪些項目 {#what-is-never-pushed}

當項目與以下任何位址重疊時，絕不會被推送：

- 特殊用途網段：私有網路（private）、迴環位址（loopback）、鏈路本地（link-local）、CGNAT、文件範例、基準測試、多播（multicast）及保留位址空間；
- `neverBlock`：您列出的位址與網段，例如伺服器本身的位址、負載平衡器與辦公室網路；
- `allowed`：您的 `IpRule` 所使用的 IP 允許名單；
- 經 `TrustedBotRule` 驗證通過的爬蟲（需傳入 `isTrustedBot`）。

## 同步的運作方式 {#how-the-sync-works}

每次執行都會讀取供應商的現有清單，與應存在的封鎖項目比對後套用差異，因此解除封鎖與過期的項目會從清單移除，而先前失敗的執行、供應商異常或人工修改都會在下一次執行時自動修正。Shieldon 會移除任何非由它寫入的項目，因此**請為 Shieldon 建立專用的獨立清單**，並由單一 WAF 規則套用封鎖。即使供應商發生斷線，也絕不會拖慢請求速度：這些工作完全不會在請求處理路徑上執行。也不需要安裝任何雲端 SDK：驅動程式透過全域的 `fetch` 呼叫各供應商的 REST API。

## 設定方式 {#setting-it-up}

請以 cron 執行同步，例如每五分鐘一次，並使用與伺服器相同的設定與規則儲存區：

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

- 其他供應商的設定鍵遵循相同規則（`aws_*`、`google_*` 與 `azure_*`），並列於[供應商](#providers)章節中。所有設定皆為空的供應商會被悄悄略過；有設定但格式有誤或不完整的供應商則會被略過並回報（輸出至標準錯誤，或交給 `fromSettings()` 的第三個參數，也就是 `report` 回呼），並指明出錯的設定，而其他供應商仍會正常同步。
- 請先以 `--dry-run` 執行：它能驗證憑證與權限，並顯示同步會進行哪些變更，而不會改動任何東西。
- `run()` 絕不會 reject：每個供應商的結果都會說明變更了什麼，失敗時也會說明原因，且憑證已遮蔽。
- 每份清單同一時間只執行一個同步：從單一伺服器執行，或使用您自己的鎖定機制。
- `SyncEdge` 會執行同步，並將每次執行的結果保存在 `EdgeStateRepository`（`SqlEdgeStateRepository`）中，供您自行打造儀表板使用。`KeepOffEdge` 會將位址加入 `edge.never_block` 執行期設定，讓下一次同步將它們移除。
- 將 `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` 傳給 `EdgeSafety`，即可讓經 `TrustedBotRule` 驗證的爬蟲也不會被加入清單。

## 供應商 {#providers}

供應商名稱為 `cloudflare`、`aws`、`google` 與 `azure`。各節會提供以最小權限完成的設定步驟、設定項目，以及 `maxEntries` 應遵守的限制。

### Cloudflare {#cloudflare}

一份帳戶層級的 **IP 清單**，由每個需要攔截這些用戶端的區域（zone）上的一條 **WAF 自訂規則**使用。

1. 在帳戶中建立一份類型為 IP 的自訂清單（Manage Account > Configurations > Lists），例如 `shieldon_bans`。請勿將它用於其他用途：同步會移除任何非由它寫入的項目。
2. 在區域中新增一條 WAF 自訂規則，運算式為 `ip.src in $shieldon_bans`，動作為 Block（[在運算式中使用清單](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)）。
3. 為該帳戶建立一個 API Token，僅授予單一權限 **Account Filter Lists Edit**（[items 端點所需的權限](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)）。
4. 設定 `cloudflare_api_token`、`cloudflare_account_id` 與 `cloudflare_list_id`（兩個 ID 皆為 32 個十六進位字元；清單 ID 可在儀表板中該清單的網址裡找到，或透過 `GET /accounts/{account_id}/rules/lists` 取得）。

限制（[自訂清單](https://developers.cloudflare.com/waf/tools/lists/custom-lists/)、[可用性](https://developers.cloudflare.com/waf/tools/lists/#availability)、[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)）：

- IP 清單接受 IPv4 位址及 /8 到 /32 的網段，以及 IPv6 位址及 /12 到 /128 的網段；更大的網段會被拒絕。
- 所有自訂清單的項目總數：Free、Pro 與 Business 方案為 10,000 筆，Enterprise 方案為 500,000 筆；Free 方案只能有一份自訂清單。請將 `maxEntries` 設定為低於您方案的上限扣除其他清單已占用的數量。
- 每 12 小時內最多 1,000,000 次項目變更，以及最多 30,000 次變更項目的 API 請求。每個批次為一次請求，因此請保持較大的批次大小：在預設值 1000 且每五分鐘執行一次的情況下，兩項限制都遠遠不會觸及。
- Cloudflare 並未記載每次請求的項目上限；批次大小（`CloudflareIpList` 的 `batchSize`，預設 1000，最多 10,000）是驅動程式自行決定的。

### AWS WAF {#aws-waf}

兩個 **IP 集合（IP set）**，一個 `IPV4`、一個 `IPV6`（一個 IP 集合只能存放一種位址版本），各自由 web ACL 中一條 Block 規則的 IP set reference statement 參照。一個驅動程式會同時維護兩者；若只提供其中一個集合，另一個版本的封鎖會因不支援而被排除。

1. 在 web ACL 所在的 Region 建立空的 IP 集合（若用於 CloudFront，範圍為 `us-east-1` 的 `CLOUDFRONT`），例如 `shieldon-v4`（IPv4）與 `shieldon-v6`（IPv6）。請勿將它們用於其他用途。
2. 在 web ACL 中新增規則：對每個集合使用「IP set」比對，動作為 Block（或以一條 OR 陳述式涵蓋兩者的規則）。
3. 為同步建立一個僅具備以下政策的 IAM 身分（兩個 ARN 可在各 IP 集合的頁面上找到）：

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

   當 `aws_scope` 為 `CLOUDFRONT` 時，集合屬於全域範圍，因此其 ARN 為 `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`（[AWS WAF V2 的動作、資源與條件鍵](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)）。

4. 設定 `aws_access_key_id`、`aws_secret_access_key`、`aws_region`、`aws_ipv4_set_name` 與 `aws_ipv4_set_id`、`aws_ipv6_set_name` 與 `aws_ipv6_set_id`，以及 `aws_scope`（`REGIONAL`（預設）或 `CLOUDFRONT`）。若使用臨時憑證，還需設定 `aws_session_token`；臨時憑證會過期，因此執行同步的程式必須負責更新它們。

支援商業 Region 與 GovCloud（`us-gov-*`）Region（[AWS WAF 端點](https://docs.aws.amazon.com/general/latest/gr/waf.html)）；中國（`cn-*`）與隔離（`*-iso*-*`）Region 會被視為 `aws_region` 設定錯誤而拒絕。位址以 CIDR 表示法送出（`192.0.2.44/32`）。

限制（[AWS WAF 配額](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)）：每個 IP 集合最多 10,000 個 CIDR 表示法的位址（固定值；驅動程式會拒絕寫入更多，因此請將每個版本的 `maxEntries` 控制在 10,000 以內）；每個帳戶與 Region 預設最多 100 個 IP 集合；每個帳戶與 Region 對 Update 動作每秒 1 次呼叫、對 Get 動作每秒 5 次呼叫，而 10,000 的批次大小（預設值亦為上限）能讓每次執行都遠低於這些限制。

### Google Cloud Armor {#google-cloud-armor}

一條 Cloud Armor 安全性政策規則只能存放十個網段（[配額](https://docs.cloud.google.com/armor/quotas)），因此封鎖會寫入由一條 deny 規則參照的 Network Security **位址群組（address group）**。群組在建立時就固定為 IPv4 或 IPv6，容量也是（[總覽](https://docs.cloud.google.com/armor/docs/address-groups-overview)），因此驅動程式會維護兩個群組，每個版本各一個（任一個都可以省略）。位址群組需要 **Cloud Armor Enterprise**，且僅適用於全域後端安全性政策。驅動程式會透過 `node:crypto` 以服務帳戶的金鑰登入。

設定步驟（[設定位址群組](https://docs.cloud.google.com/armor/docs/address-groups-using)）：

1. 啟用 Network Security API（`networksecurity.googleapis.com`）。
2. 建立群組，例如：

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. 在後端安全性政策中新增一條 deny 規則，運算式為 `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`。
4. 建立一個服務帳戶及其 JSON 金鑰，並在專案層級授予它一個自訂角色，只包含 `networksecurity.addressGroups.get`、`networksecurity.addressGroups.update` 與 `networksecurity.operations.get`（也就是 [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get)、[addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems) 與 [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems) 參考文件中所列的權限，以及讀取它們所啟動之作業的權限）。預先定義的 Compute Network Admin 角色也可以運作，但授予的權限多得多。
5. 設定 `google_credentials`（JSON 金鑰本身，或存放金鑰的檔案路徑，且該檔案應僅限同步程式讀取）、`google_ipv4_group` 和／或 `google_ipv6_group`，並可選擇設定 `google_project_id`（預設為金鑰中的 `project_id`）與 `google_location`（`global`）。

限制（[配額](https://docs.cloud.google.com/armor/quotas)）：一個群組最多可存放其建立時設定的容量，上限為 150,000 個 IPv4 或 50,000 個 IPv6 網段；一次呼叫最多變更 50,000 個 IPv4 或 20,000 個 IPv6 網段，因此批次大小（預設 1000）最多為 20,000。所有專案範圍群組的容量也會計入每個專案與每個組織的配額，其中一個 IPv6 網段算作三個。請將 `maxEntries` 控制在群組容量之內；超過時 Google 會拒絕變更，結果中也會說明。

### Azure WAF {#azure-waf}

在 **Front Door** 或 **Application Gateway** WAF 政策中，使用帶有 `IPMatch` 條件的自訂規則。驅動程式擁有名為 `{prefix}1`、`{prefix}2`、...（預設為 `ShieldonBans1`、...）的規則，其優先順序從 `azure_first_priority` 起遞增（預設為 90 到 99），並保留政策中所有其他規則與設定的原樣。一條規則最多可存放 600 個網段，因此封鎖會視需要分散到多條規則中，上限為 `azure_max_rules`（預設 10 條）。

1. 建立（或選擇）與 Front Door 端點或 Application Gateway 關聯的 WAF 政策。請保留優先順序 `azure_first_priority` 到 `azure_first_priority + azure_max_rules - 1` 不被占用：只要有其他規則占用其中任一個，同步就會拒絕執行。
2. 在 Entra ID 中註冊一個應用程式，為它建立用戶端密碼，並僅在該政策上授予其服務主體一個自訂角色，包含：
   - Front Door：`Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read` 與 `/write`；
   - Application Gateway：`Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read` 與 `/write`（[網路權限](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)）。
3. 設定 `azure_tenant_id`、`azure_client_id`、`azure_client_secret`、`azure_subscription_id`、`azure_resource_group`、`azure_policy_name`、`azure_policy_type`（`front_door`（預設）或 `application_gateway`），並可選擇設定 `azure_rule_prefix`、`azure_first_priority`、`azure_max_rules`、`azure_values_per_rule`、`azure_match_variable` 與 `azure_ipv6`（見下文）。

規則所比對的位址：

- Front Door 有 `SocketAddr`，即連線到 Front Door 的位址；以及 `RemoteAddr`，即原始用戶端位址，通常取自 `X-Forwarded-For`，而這個標頭可由用戶端自行寫入（[IP 限制規則](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)）。驅動程式預設使用 `SocketAddr`，這是遭封鎖的用戶端無法更改的位址。`azure_match_variable` 必須與 Shieldon 讀取用戶端 IP 的標頭一致：使用 `SocketAddr` 時，請讀取 `X-Azure-SocketIP`，絕不要讀取 `X-Azure-ClientIP`，否則 Shieldon 封鎖的是用戶端自行寫入的位址，而邊緣規則比對的卻是另一個位址。`TrustedEdge.Azure` 讀取的是 `X-Azure-SocketIP`。只有在 Front Door 前方有受信任的代理伺服器，且 Shieldon 讀取的是該代理轉送的位址時，才設定 `RemoteAddr`。
- Application Gateway 規則比對的是 `RemoteAddr`，也就是連線的位址，且其 `IPMatch` 只接受 IPv4（[自訂規則](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview)）；IPv6 封鎖會因不支援而被排除。
- Front Door 的參考文件並未說明 `IPMatch` 是否接受 IPv6，因此除非設定了 `azure_ipv6`，否則在 Front Door 上 IPv6 封鎖同樣會被排除；設定前請先在您的政策上試過，因為一旦寫入被拒絕，IPv4 封鎖也會一併停擺。

限制（[Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits)、[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)）：兩者每個政策皆最多 100 條自訂規則，並與您自己的規則共用；每條自訂規則（Front Door classic）或每個比對條件（Front Door Standard 與 Premium）最多 600 個 IP 網段；Application Gateway 每個比對條件最多 540 個 IP 網段，使用 CRS 3.2 或 DRS 時為 600 個。`azure_values_per_rule` 在 Front Door 上預設為 600，在 Application Gateway 上預設為 540（最多 600），而 Application Gateway 的優先順序範圍為 1 到 100。驅動程式會拒絕寫入超過 `azure_max_rules × azure_values_per_rule` 筆項目（預設為 6,000 或 5,400 筆）；請將 `maxEntries` 控制在此範圍內。

## 邊緣服務後方的真實用戶端 IP {#the-real-client-ip-behind-an-edge}

在邊緣服務後方，連線來自邊緣服務：每一筆封鎖都會落在邊緣服務的位址上。請以 `VisitorFactory.forEdge(edge, { proxies: [...] })` 建立訪客，並以 `visitors` 傳給中介軟體：

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

如此一來，只有當連線來自邊緣服務公布的網段（或您列出的 `proxies`）時，Shieldon 才會從邊緣服務的標頭讀取用戶端位址，並從右側開始逐一檢視 `X-Forwarded-For`。一次只能設定一個邊緣服務：各家邊緣服務送出的標頭不同。

| 邊緣服務                 | 標頭                                        | 信任的網段                                                | 來源                                                                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                          | Cloudflare 的 IP 網段                                     | [HTTP 標頭](https://developers.cloudflare.com/fundamentals/reference/http-headers/)、[IP 清單 API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                            |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                           | CloudFront 面向源站的伺服器（`CLOUDFRONT_ORIGIN_FACING`） | [自訂源站行為](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html)、[ip-ranges.json 語法](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                       |
| `TrustedEdge.Google`     | `X-Forwarded-For`，扣除負載平衡器本身的位址 | `130.211.0.0/22`、`35.191.0.0/16`、`2600:2d00:1:1::/64`   | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                    |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                          | `AzureFrontDoor.Backend` 服務標籤                         | [Front Door 標頭](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol)、[源站安全性](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security)、[服務標籤下載](https://www.microsoft.com/download/details.aspx?id=56519) |

- Google 的負載平衡器會在 `X-Forwarded-For` 後方附加 `client, load-balancer`，因此工廠在每經過一個來自 Google 網段的跳點後，會多略過一個項目，而且只在這種情況下才這麼做；您自己放在 Node.js 前方的反向代理伺服器不會讓用戶端位置發生偏移。
- `X-Azure-SocketIP` 就是 Front Door 的 `SocketAddr` 規則所比對的位址；可由用戶端寫入的 `X-Azure-ClientIP` 絕不會被讀取。
- AWS Application Load Balancer 沒有公布的網段：請將其子網路加入 `proxies`。在 CloudFront 與 ALB 後方時，工廠會同時信任兩者。
- 這些網段隨 Shieldon 一起發佈，並附有其公布日期。Google 僅以文字敘述記載其網段，因此這些網段會隨 Shieldon 的版本更新而變動；Cloudflare 與 AWS 的網段則可以自行更新（見下文）。

若要使用比隨附版本更新的網段，請由排程工作每週在每台伺服器上（或寫入它們共用的目錄）抓取供應商的清單，並在伺服器啟動時載入：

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

Azure 的檔案位置每週都會變動，因此請從 `EdgeRanges.AZURE_DOWNLOAD` 手動下載，再將其內容傳給 `parse()`。若想將網段存放在您自己的儲存區而非檔案中，可使用 `EdgeRanges.toArray()` 與 `fromArray()`。

這只適用於 Shieldon 自己的 `Visitor`：Express 的 `trust proxy` 與 `req.ip` 不受影響，因此請另外為應用程式的其他部分設定它們。若邊緣服務與 Node.js 之間還有負載平衡器，請參閱[多伺服器部署](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)。

## 延伸閱讀 {#see-also}

- [fail2ban](fail2ban.md)：在訪客直接連線、沒有邊緣服務的單台伺服器上進行封鎖。
- [組態設定](configuration.md#run-time-settings)：以執行期設定進行邊緣服務設定，並將其憑證加密保存。
