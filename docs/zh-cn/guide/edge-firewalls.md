# 边缘防火墙

[全部文档](README.md)

Shieldon 负责决定哪些客户端被封禁；而边缘防火墙（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF）可以在这些客户端到达服务器之前就将它们拦截。本页介绍哪些封禁会被推送、哪些绝不会推送、如何配置同步、各提供商的配置方式与限制，以及如何在边缘节点之后读取客户端的真实地址。

- [推送内容](#what-is-pushed)
- [永不推送的内容](#what-is-never-pushed)
- [同步工作原理](#how-the-sync-works)
- [配置方式](#setting-it-up)
- [提供商](#providers)
- [边缘节点后的真实客户端 IP](#the-real-client-ip-behind-an-edge)

## 推送内容 {#what-is-pushed}

- **永久封禁与手动封禁**：所有手动封禁（无论是否带有过期时间）、从临时封禁升级而来的永久封禁，以及由某个阶段请求的永久封禁（例如[蜜罐](honeypot.md)和[扫描器探测](scanner-probes.md)触发的封禁）。由阶段请求的带有过期时间的封禁不会被推送：否则会导致边缘列表频繁变动，甚至可能把手动封禁挤出数量上限。
- **临时封禁保留在应用层处理。** 防火墙会对这类访客发起质询，完成验证码即可解除封禁；而在边缘节点被直接丢弃的客户端永远无法做到这一点。
- **优先保留手动封禁，其次是最新的封禁，直至达到上限**（`maxEntries`，默认 1,000），从而确保自动封禁绝不会挤掉手动封禁。超出上限的较早封禁仍保留在防火墙中，防火墙依然会拒绝它们。请将该上限保持在提供商的限制之内（参见各[提供商](#providers)）。

`DesiredBlocklist.pushes(rule)` 就是针对单条已存储规则的这项判断。

## 永不推送的内容 {#what-is-never-pushed}

如果某个条目与以下任意地址存在重叠，绝不会被推送：

- 特殊用途网段：私有地址、回环地址、链路本地地址、CGNAT、文档专用地址、基准测试地址、组播地址及保留地址空间；
- `neverBlock`：你列出的地址和网段，例如服务器自身的地址、其负载均衡器以及办公室；
- `allowed`：你的 `IpRule` 所使用的 IP 允许列表；
- 经 `TrustedBotRule` 验证的爬虫（需传入 `isTrustedBot`）。

## 同步工作原理 {#how-the-sync-works}

每次运行都会读取提供商的列表，与应有的封禁进行比对，并只应用差异部分，因此已解除或已过期的封禁会从列表中移除，而某次运行失败、提供商故障或人工修改造成的偏差，也会在下一次运行时被修正。Shieldon 会移除所有不是由它写入的条目，因此**请为 Shieldon 分配一个专用列表**，并由一条 WAF 规则进行拦截。提供商宕机绝不会拖慢请求：同步完全不在请求路径上运行。也不需要任何云厂商 SDK：驱动通过全局 `fetch` 调用各提供商的 REST API。

## 配置方式 {#setting-it-up}

通过 cron 运行同步，例如每五分钟一次，并使用与服务器相同的配置和规则存储：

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

- 其他提供商的配置键遵循相同规律：`aws_*`、`google_*` 和 `azure_*`，并在[提供商](#providers)一节中列出。所有配置都为空的提供商会被静默略过；已配置但格式有误或不完整的提供商会被略过并报告（输出到标准错误，或交给 `fromSettings()` 的第三个参数，即一个 `report` 回调），同时指明出错的配置项，其他提供商仍会正常同步。
- 请先用 `--dry-run` 运行：它可以验证凭据和权限，并显示同步将会做出的更改，而不修改任何内容。
- `run()` 永远不会 reject：每个提供商的结果都会说明更改了什么，失败时还会说明原因，并隐去凭据。
- 每个列表同一时间只运行一个同步：只从一台服务器运行，或者在你自己的锁之下运行。
- `SyncEdge` 会运行同步，并将每次运行的结果保存在 `EdgeStateRepository`（`SqlEdgeStateRepository`）中，供你自己的仪表盘使用。`KeepOffEdge` 会将地址加入运行时设置 `edge.never_block`，这样下一次同步就会把它们移除。
- 向 `EdgeSafety` 传入 `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)`，即可让经你的 `TrustedBotRule` 验证的爬虫同样不进入列表。

## 提供商 {#providers}

提供商名称为 `cloudflare`、`aws`、`google` 和 `azure`。每一节都给出权限最小的配置方式、配置项，以及 `maxEntries` 需要遵守的限制。

### Cloudflare {#cloudflare}

使用一个账户级的 **IP 列表**，由每个需要拦截客户端的区域（zone）上的一条 **WAF 自定义规则**引用。

1. 在账户中创建一个类型为 IP 的自定义列表（Manage Account > Configurations > Lists），例如 `shieldon_bans`。不要将它用于其他用途：同步会移除所有不是由它写入的条目。
2. 在区域中添加一条 WAF 自定义规则，表达式为 `ip.src in $shieldon_bans`，动作为 Block（[在表达式中使用列表](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)）。
3. 为该账户创建一个只有 **Account Filter Lists Edit** 这一项权限的 API 令牌（[items 端点所需的权限](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)）。
4. 设置 `cloudflare_api_token`、`cloudflare_account_id` 和 `cloudflare_list_id`（两个 ID 均为 32 个十六进制字符；列表 ID 可以在控制台中该列表的 URL 里找到，或通过 `GET /accounts/{account_id}/rules/lists` 获取）。

限制（[自定义列表](https://developers.cloudflare.com/waf/tools/lists/custom-lists/)、[可用性](https://developers.cloudflare.com/waf/tools/lists/#availability)、[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)）：

- IP 列表接受 IPv4 地址及 /8 到 /32 的网段，以及 IPv6 地址及 /12 到 /128 的网段；更宽的网段会被拒绝。
- 所有自定义列表的条目总数：Free、Pro 和 Business 为 10,000，Enterprise 为 500,000；Free 只能有一个自定义列表。请将 `maxEntries` 设置为低于你的套餐上限减去其他列表已占用的数量。
- 12 小时内最多 1,000,000 次条目更改，以及最多 30,000 次更改条目的 API 请求。每个批次算一次请求，因此请保持较大的批次大小：使用默认的 1000 并每五分钟运行一次，两项限制都远远不会触及。
- Cloudflare 没有规定每次请求的条目上限；批次大小（`CloudflareIpList` 的 `batchSize`，默认 1000，最大 10,000）是驱动自己的选择。

### AWS WAF {#aws-waf}

使用两个 **IP 集**，一个 `IPV4`、一个 `IPV6`（一个 IP 集只能容纳一种地址版本），各自由 Web ACL 中一条 Block 规则里的 IP 集引用语句引用。同一个驱动负责维护这两个 IP 集；如果只提供其中一个，另一种版本的封禁会因不受支持而被略过。

1. 在 Web ACL 所在的区域（Region）中创建 IP 集（如果用于 CloudFront，则在 `us-east-1` 中使用范围 `CLOUDFRONT`），例如 `shieldon-v4`（IPv4）和 `shieldon-v6`（IPv6），保持为空。不要将它们用于其他用途。
2. 在 Web ACL 中添加一条规则：对每个 IP 集使用“IP set”匹配，动作为 Block（或者用一条带 OR 语句的规则同时匹配两者）。
3. 为同步创建一个 IAM 身份，只附加以下策略（两个 ARN 可在各 IP 集的页面上找到）：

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

   当 `aws_scope` 为 `CLOUDFRONT` 时，IP 集是全局的，因此其 ARN 形如 `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`（[AWS WAF V2 的操作、资源和条件键](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)）。

4. 设置 `aws_access_key_id`、`aws_secret_access_key`、`aws_region`、`aws_ipv4_set_name` 与 `aws_ipv4_set_id`、`aws_ipv6_set_name` 与 `aws_ipv6_set_id`，以及 `aws_scope`（`REGIONAL`（默认）或 `CLOUDFRONT`）。使用临时凭据时，还需设置 `aws_session_token`；临时凭据会过期，因此运行同步的程序必须负责刷新它们。

支持商业区域和 GovCloud（`us-gov-*`）区域（[AWS WAF 端点](https://docs.aws.amazon.com/general/latest/gr/waf.html)）；中国区域（`cn-*`）和隔离区域（`*-iso*-*`）会被视为 `aws_region` 配置错误而拒绝。地址以 CIDR 表示法发送（`192.0.2.44/32`）。

限制（[AWS WAF 配额](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)）：每个 IP 集最多 10,000 个 CIDR 表示法的地址（固定值；驱动会拒绝写入更多，因此请将每种版本的 `maxEntries` 保持在 10,000 以内）；每个账户每个区域默认最多 100 个 IP 集；每个账户每个区域对 Update 操作每秒一次调用、对 Get 操作每秒五次调用，而 10,000 的批次大小（默认值也是最大值）能让每次运行远低于这些限制。

### Google Cloud Armor {#google-cloud-armor}

一条 Cloud Armor 安全策略规则只能容纳十个网段（[配额](https://docs.cloud.google.com/armor/quotas)），因此封禁会写入由一条 deny 规则引用的 Network Security **地址组**。地址组是 IPv4 还是 IPv6 在创建时就已固定，容量也是如此（[概览](https://docs.cloud.google.com/armor/docs/address-groups-overview)），因此驱动维护两个地址组，每种版本一个（可以省略其中任意一个）。地址组需要 **Cloud Armor Enterprise**，并且只适用于全局后端安全策略。驱动通过 `node:crypto` 使用服务账号的密钥进行登录。

配置方式（[配置地址组](https://docs.cloud.google.com/armor/docs/address-groups-using)）：

1. 启用 Network Security API（`networksecurity.googleapis.com`）。
2. 创建地址组，例如：

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. 在后端安全策略中添加一条 deny 规则，表达式为 `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`。
4. 创建一个服务账号及其 JSON 密钥，并在项目上为它授予一个自定义角色，只包含 `networksecurity.addressGroups.get`、`networksecurity.addressGroups.update` 和 `networksecurity.operations.get`（即 [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get)、[addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems) 和 [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems) 参考文档中列出的权限，以及读取它们所启动操作的权限）。预定义的 Compute Network Admin 角色同样可用，但授予的权限要多得多。
5. 设置 `google_credentials`（JSON 密钥本身，或存放该密钥的文件路径，且该文件只能由同步程序读取）、`google_ipv4_group` 和/或 `google_ipv6_group`，以及可选的 `google_project_id`（默认取密钥中的 `project_id`）和 `google_location`（`global`）。

限制（[配额](https://docs.cloud.google.com/armor/quotas)）：一个地址组最多容纳创建时设定的容量，最大为 150,000 个 IPv4 网段或 50,000 个 IPv6 网段；一次调用最多更改 50,000 个 IPv4 网段或 20,000 个 IPv6 网段，因此批次大小（默认 1000）最大为 20,000。所有项目级地址组的容量还会计入每个项目和每个组织的配额，其中一个 IPv6 网段按三个计算。请将 `maxEntries` 保持在地址组的容量之内；超出时 Google 会拒绝更改，结果中会说明这一点。

### Azure WAF {#azure-waf}

在 **Front Door** 或 **Application Gateway** 的 WAF 策略中使用带有 `IPMatch` 条件的自定义规则。驱动负责管理名为 `{prefix}1`、`{prefix}2`……的规则（默认为 `ShieldonBans1`……），优先级从 `azure_first_priority` 开始往上（默认为 90 到 99），并且对策略中的其他所有规则和设置原样保留。一条规则最多容纳 600 个网段，因此封禁会按需拆分到多条规则中，最多 `azure_max_rules` 条（默认 10 条）。

1. 创建（或选择）与 Front Door 端点或 Application Gateway 关联的 WAF 策略。请保持 `azure_first_priority` 到 `azure_first_priority + azure_max_rules - 1` 的优先级空闲：只要有其他规则占用其中某个优先级，同步就会拒绝运行。
2. 在 Entra ID 中注册一个应用，为它创建客户端密码，并仅在该策略上为它的服务主体授予一个自定义角色，包含：
   - Front Door：`Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read` 和 `/write`；
   - Application Gateway：`Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read` 和 `/write`（[网络权限](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)）。
3. 设置 `azure_tenant_id`、`azure_client_id`、`azure_client_secret`、`azure_subscription_id`、`azure_resource_group`、`azure_policy_name`、`azure_policy_type`（`front_door`（默认）或 `application_gateway`），以及可选的 `azure_rule_prefix`、`azure_first_priority`、`azure_max_rules`、`azure_values_per_rule`、`azure_match_variable` 和 `azure_ipv6`（见下文）。

规则所比对的地址：

- Front Door 提供 `SocketAddr`（连接到 Front Door 的地址）和 `RemoteAddr`（原始客户端地址，通常取自 `X-Forwarded-For`，而该头可由客户端自行填写）（[IP 限制规则](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)）。驱动默认使用 `SocketAddr`，被封禁的客户端无法更改它。`azure_match_variable` 必须与 Shieldon 读取客户端 IP 所用的请求头一致：使用 `SocketAddr` 时，请读取 `X-Azure-SocketIP`，绝不要读取 `X-Azure-ClientIP`，否则 Shieldon 封禁的是客户端自己填写的地址，而边缘规则比对的却是另一个地址。`TrustedEdge.Azure` 读取的是 `X-Azure-SocketIP`。只有当 Front Door 前面还有一个可信代理，且 Shieldon 读取的是该代理转发的地址时，才设置为 `RemoteAddr`。
- Application Gateway 的规则比对的是 `RemoteAddr`，即连接的地址，而且它的 `IPMatch` 只接受 IPv4（[自定义规则](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview)）；IPv6 封禁会因不受支持而被略过。
- Front Door 的参考文档没有说明 `IPMatch` 是否接受 IPv6，因此除非设置了 `azure_ipv6`，否则在 Front Door 上 IPv6 封禁同样会被略过；设置之前请先在你的策略上试一试，因为一旦写入被拒绝，IPv4 封禁也会一并失败。

限制（[Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits)、[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)）：两者每个策略最多 100 条自定义规则，与你自己的规则共用；每条自定义规则（Front Door 经典版）或每个匹配条件（Front Door 标准版和高级版）最多 600 个 IP 网段；Application Gateway 每个匹配条件最多 540 个 IP 网段，使用 CRS 3.2 或 DRS 时为 600 个。`azure_values_per_rule` 在 Front Door 上默认为 600，在 Application Gateway 上默认为 540（最大 600），而 Application Gateway 的优先级范围为 1 到 100。驱动会拒绝写入超过 `azure_max_rules × azure_values_per_rule` 个条目（默认为 6,000 或 5,400）；请将 `maxEntries` 保持在此范围内。

## 边缘节点后的真实客户端 IP {#the-real-client-ip-behind-an-edge}

在边缘节点之后，连接来自边缘节点：每一次封禁都会落在边缘节点的地址上。请用 `VisitorFactory.forEdge(edge, { proxies: [...] })` 构建访客，并将其作为 `visitors` 传给中间件：

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

这样 Shieldon 只会在连接来自边缘节点公布的网段（或你列出的 `proxies`）时，才从边缘节点的请求头中读取客户端地址，并从右往左遍历 `X-Forwarded-For`。同一时间只能使用一种边缘：不同的边缘发送的请求头各不相同。

| 边缘                     | 请求头                                      | 可信网段                                                  | 来源                                                                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                          | Cloudflare 的 IP 网段                                     | [HTTP 请求头](https://developers.cloudflare.com/fundamentals/reference/http-headers/)、[IP 列表 API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                          |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                           | CloudFront 面向源站的服务器（`CLOUDFRONT_ORIGIN_FACING`） | [自定义源站行为](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html)、[ip-ranges.json 语法](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                     |
| `TrustedEdge.Google`     | `X-Forwarded-For`，去掉负载均衡器自身的地址 | `130.211.0.0/22`、`35.191.0.0/16`、`2600:2d00:1:1::/64`   | [外部应用负载均衡器](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                    |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                          | `AzureFrontDoor.Backend` 服务标记                         | [Front Door 请求头](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol)、[源站安全](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security)、[服务标记下载](https://www.microsoft.com/download/details.aspx?id=56519) |

- Google 的负载均衡器会在 `X-Forwarded-For` 末尾追加 `client, load-balancer`，因此工厂在每经过一个来自 Google 网段的跃点后会跳过一个条目，且仅在这种情况下才跳过；你自己在 Node.js 前面部署的反向代理不会使客户端地址发生偏移。
- `X-Azure-SocketIP` 是 Front Door 的 `SocketAddr` 规则所比对的地址；可由客户端填写的 `X-Azure-ClientIP` 永远不会被读取。
- AWS Application Load Balancer 没有公布的网段：请将它的子网加入 `proxies`。在 CloudFront 和 ALB 之后，工厂会同时信任两者。
- 这些网段随 Shieldon 一起发布，并附有其公布日期。Google 只以文字形式说明其网段，因此它们会随 Shieldon 的版本发布而更新；Cloudflare 和 AWS 的网段则可以自行刷新（见下文）。

若要使用比内置版本更新的网段，请通过定时任务每周在每台服务器上（或写入它们共用的目录）获取提供商的列表，并在服务器启动时加载：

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

Azure 的文件每周都会更换地址，因此请从 `EdgeRanges.AZURE_DOWNLOAD` 手动下载，并将其内容传给 `parse()`。`EdgeRanges.toArray()` 和 `fromArray()` 可以把网段保存在你自己的存储中，而不是文件里。

这只作用于 Shieldon 自己的 `Visitor`：Express 的 `trust proxy` 和 `req.ip` 不受影响，因此请同时为应用的其余部分配置它们。如果边缘节点与 Node.js 之间还有负载均衡器，请参阅[在多台服务器上运行](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)。

## 另请参阅 {#see-also}

- [fail2ban](fail2ban.md)：在直接对外访问、没有边缘节点的单台服务器上进行拦截。
- [配置](configuration.md#run-time-settings)：将边缘配置作为运行时设置，其凭据会被加密保存。
