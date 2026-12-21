# Tường lửa biên

[Tất cả tài liệu](README.md)

Shieldon quyết định ai bị cấm; một tường lửa biên (Cloudflare, AWS WAF,
Google Cloud Armor, Azure WAF) có thể loại bỏ các client đó trước khi chúng
chạm tới máy chủ. Trang này trình bày những gì được đẩy lên và những gì không
bao giờ được đẩy, cách thiết lập đồng bộ, cách cấu hình cùng giới hạn của
từng nhà cung cấp, và cách đọc địa chỉ thực của client phía sau tầng biên.

- [Những gì được đẩy lên](#what-is-pushed)
- [Những gì không bao giờ được đẩy lên](#what-is-never-pushed)
- [Cách đồng bộ hoạt động](#how-the-sync-works)
- [Thiết lập](#setting-it-up)
- [Các nhà cung cấp](#providers)
- [IP thực của client phía sau tầng biên](#the-real-client-ip-behind-an-edge)

## Những gì được đẩy lên {#what-is-pushed}

- **Lệnh cấm vĩnh viễn và lệnh cấm thủ công**: mọi lệnh cấm thủ công (có
  hoặc không có thời hạn), các lệnh cấm tạm thời đã leo thang thành vĩnh
  viễn, và các lệnh cấm vĩnh viễn do một bước yêu cầu (của
  [honeypot](honeypot.md), của [probe quét lỗ hổng](scanner-probes.md)).
  Một lệnh cấm có thời hạn do một bước yêu cầu sẽ không được đẩy lên: nó sẽ
  gây xáo trộn liên tục cho danh sách ở tầng biên và có thể đẩy các lệnh cấm
  thủ công vượt quá ngưỡng giới hạn.
- **Lệnh cấm tạm thời ở lại trong ứng dụng.** Tường lửa sẽ thử thách những
  khách truy cập đó, và việc giải CAPTCHA sẽ gỡ bỏ lệnh cấm, điều mà một
  client bị loại bỏ ở tầng biên không bao giờ làm được.
- **Ưu tiên lệnh cấm thủ công trước, rồi đến các lệnh mới nhất, tối đa một
  ngưỡng giới hạn** (`maxEntries`, 1.000), để các lệnh cấm tự động không bao
  giờ chiếm chỗ của lệnh cấm thủ công. Các lệnh cấm cũ hơn vượt quá ngưỡng
  vẫn nằm lại ở tường lửa, nơi chúng tiếp tục bị từ chối. Hãy giữ ngưỡng này
  trong giới hạn của nhà cung cấp (xem từng [nhà cung cấp](#providers)).

`DesiredBlocklist.pushes(rule)` chính là phép kiểm tra đó, cho một quy tắc đã
lưu.

## Những gì không bao giờ được đẩy lên {#what-is-never-pushed}

Một mục không bao giờ được đẩy lên nếu nó trùng bất kỳ địa chỉ nào với:

- một dải địa chỉ mục đích đặc biệt: private, loopback, link-local, CGNAT,
  tài liệu (documentation), benchmark, multicast và vùng dành riêng;
- `neverBlock`: các địa chỉ và dải bạn liệt kê, chẳng hạn như địa chỉ của
  chính máy chủ, bộ cân bằng tải và văn phòng;
- `allowed`: danh sách IP cho phép (allow list) mà `IpRule` của bạn sử dụng;
- một trình thu thập dữ liệu đã được `TrustedBotRule` xác minh, khi bạn
  truyền `isTrustedBot`.

## Cách đồng bộ hoạt động {#how-the-sync-works}

Mỗi lần chạy sẽ đọc danh sách của nhà cung cấp, so sánh với các lệnh cấm lẽ
ra phải có ở đó và áp dụng phần chênh lệch, nhờ vậy các lệnh cấm đã gỡ hoặc
đã hết hạn sẽ rời khỏi danh sách, còn một lần chạy thất bại, một sự cố ở nhà
cung cấp hay một chỉnh sửa thủ công sẽ được lần chạy kế tiếp sửa lại. Shieldon
xóa mọi thứ không phải do nó đặt vào, vì vậy **hãy dành riêng cho Shieldon
một danh sách**, được chặn bởi một quy tắc WAF. Nhà cung cấp gặp sự cố không
bao giờ làm chậm yêu cầu: không có phần nào ở đây chạy trên đường xử lý yêu
cầu. Không cần SDK đám mây nào: các trình điều khiển gọi REST API của nhà cung cấp thông
qua `fetch` toàn cục.

## Thiết lập {#setting-it-up}

Chạy đồng bộ từ cron, ví dụ năm phút một lần, với cùng cấu hình và kho quy tắc
như máy chủ của bạn:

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

- Các khóa cài đặt của những nhà cung cấp khác theo cùng một mẫu, `aws_*`,
  `google_*` và `azure_*`, và được liệt kê trong mục
  [Các nhà cung cấp](#providers). Nhà cung cấp có toàn bộ cài đặt để trống sẽ
  được âm thầm bỏ qua; nhà cung cấp đã được thiết lập nhưng sai định dạng hoặc
  thiếu thông tin sẽ bị bỏ qua và được báo cáo (ra standard error, hoặc tới
  tham số thứ ba của `fromSettings()`, một callback `report`), kèm tên của cài
  đặt bị lỗi, và các nhà cung cấp khác vẫn đồng bộ.
- Hãy chạy với `--dry-run` trước: nó kiểm chứng thông tin xác thực và quyền
  truy cập, đồng thời cho thấy một lần đồng bộ sẽ thay đổi những gì, mà không
  thay đổi bất cứ thứ gì.
- `run()` không bao giờ reject: kết quả của từng nhà cung cấp cho biết những
  gì đã thay đổi và, khi thất bại, lý do vì sao, với thông tin xác thực đã
  được che đi.
- Mỗi danh sách chỉ chạy một lần đồng bộ tại một thời điểm: từ một máy chủ,
  hoặc dưới một khóa của riêng bạn.
- `SyncEdge` chạy đồng bộ và lưu những gì mỗi lần chạy đã làm vào một
  `EdgeStateRepository` (`SqlEdgeStateRepository`), phục vụ cho một bảng điều
  khiển của riêng bạn. `KeepOffEdge` thêm các địa chỉ vào cài đặt khi chạy
  `edge.never_block`, để lần đồng bộ kế tiếp xóa chúng đi.
- Truyền `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` cho
  `EdgeSafety` để các trình thu thập dữ liệu mà `TrustedBotRule` của bạn đã xác minh cũng
  không bị đưa vào danh sách.

## Các nhà cung cấp {#providers}

Tên các nhà cung cấp là `cloudflare`, `aws`, `google` và `azure`. Mỗi phần
trình bày cách thiết lập với ít quyền nhất, các cài đặt, và các giới hạn cần
giữ `maxEntries` nằm trong đó.

### Cloudflare {#cloudflare}

Một **danh sách IP** (IP list) ở cấp tài khoản, được dùng bởi một **quy tắc
tùy chỉnh WAF** trên mỗi zone cần loại bỏ các client.

1. Tạo một danh sách tùy chỉnh loại IP trong tài khoản (Manage Account >
   Configurations > Lists), ví dụ `shieldon_bans`. Không dùng nó cho việc gì
   khác: quá trình đồng bộ sẽ xóa mọi thứ không phải do nó đặt vào.
2. Thêm một quy tắc tùy chỉnh WAF vào zone, biểu thức `ip.src in $shieldon_bans`,
   hành động Block
   ([dùng danh sách trong biểu thức](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Tạo một API token chỉ với một quyền duy nhất **Account Filter Lists
   Edit** cho tài khoản đó
   ([quyền của các endpoint items](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Đặt `cloudflare_api_token`, `cloudflare_account_id` và
   `cloudflare_list_id` (mỗi ID gồm 32 ký tự thập lục phân; ID của danh sách
   nằm trong URL của danh sách trên dashboard, hoặc lấy từ
   `GET /accounts/{account_id}/rules/lists`).

Giới hạn ([danh sách tùy chỉnh](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[tính khả dụng](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- Một danh sách IP nhận địa chỉ và dải IPv4 từ /8 đến /32, địa chỉ và dải
  IPv6 từ /12 đến /128; các dải rộng hơn sẽ bị từ chối.
- Số mục trên tất cả danh sách tùy chỉnh: 10.000 với gói Free, Pro và
  Business, 500.000 với Enterprise; gói Free chỉ có một danh sách tùy chỉnh.
  Hãy đặt `maxEntries` thấp hơn giới hạn của gói trừ đi số mục các danh sách
  khác đang giữ.
- Tối đa 1.000.000 thay đổi mục, và tối đa 30.000 yêu cầu API thay đổi mục,
  trong 12 giờ. Mỗi lô (batch) là một yêu cầu, nên hãy giữ kích thước lô lớn:
  với mặc định 1000 và chạy năm phút một lần thì không giới hạn nào bị chạm
  tới.
- Cloudflare không công bố số mục tối đa cho mỗi yêu cầu; kích thước lô
  (`batchSize` của `CloudflareIpList`, mặc định 1000, tối đa 10.000) là lựa
  chọn riêng của trình điều khiển.

### AWS WAF {#aws-waf}

Hai **IP set**, một `IPV4` và một `IPV6` (mỗi IP set chỉ chứa một phiên bản
địa chỉ), mỗi cái được tham chiếu bởi một IP set reference statement trong một
quy tắc Block của web ACL. Một trình điều khiển quản lý cả hai; nếu chỉ đưa
cho nó một set, các lệnh cấm thuộc phiên bản còn lại sẽ bị bỏ qua vì không được hỗ trợ.

1. Tạo các IP set trong Region của web ACL (với CloudFront, scope
   `CLOUDFRONT` trong `us-east-1`), ví dụ `shieldon-v4` (IPv4) và
   `shieldon-v6` (IPv6), để trống. Không dùng chúng cho việc gì khác.
2. Thêm một quy tắc vào web ACL: so khớp "IP set" trên từng set, hành động
   Block (hoặc một quy tắc với câu lệnh OR trên cả hai).
3. Tạo một danh tính IAM cho quá trình đồng bộ chỉ với policy này (hai ARN nằm
   trên trang của từng IP set):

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

   Với `aws_scope` là `CLOUDFRONT`, các set mang tính toàn cục, nên ARN của
   chúng có dạng
   `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([action, resource và condition key của AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Đặt `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` cùng `aws_ipv4_set_id`, `aws_ipv6_set_name` cùng
   `aws_ipv6_set_id`, và `aws_scope` (`REGIONAL`, mặc định, hoặc
   `CLOUDFRONT`). Với thông tin xác thực tạm thời, đặt thêm
   `aws_session_token`; chúng sẽ hết hạn, nên thứ chạy quá trình đồng bộ phải
   làm mới chúng.

Các Region thương mại và GovCloud (`us-gov-*`) được hỗ trợ
([endpoint của AWS WAF](https://docs.aws.amazon.com/general/latest/gr/waf.html));
các Region Trung Quốc (`cn-*`) và cô lập (`*-iso*-*`) bị từ chối như một lỗi
cài đặt `aws_region`. Các địa chỉ được gửi đi theo ký hiệu CIDR
(`192.0.2.44/32`).

Giới hạn ([hạn mức của AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10.000 địa chỉ theo ký hiệu CIDR cho mỗi IP set (cố định; trình điều khiển
từ chối ghi nhiều hơn, nên hãy giữ `maxEntries` trong khoảng 10.000 cho mỗi
phiên bản);
mặc định 100 IP set cho mỗi tài khoản và Region; một lời gọi mỗi giây tới
action Update và năm lời gọi mỗi giây tới action Get, cho mỗi tài khoản và
Region, và kích thước lô 10.000 (mặc định và cũng là tối đa) giữ mỗi lần chạy
nằm thoải mái trong giới hạn đó.

### Google Cloud Armor {#google-cloud-armor}

Một quy tắc security policy của Cloud Armor chỉ chứa được mười dải
([hạn mức](https://docs.cloud.google.com/armor/quotas)), nên các lệnh cấm
được đưa vào các **address group** của Network Security, được tham chiếu bởi
một quy tắc deny. Một group là IPv4 hoặc IPv6, được cố định khi tạo, cũng như
dung lượng của nó
([tổng quan](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
nên trình điều khiển quản lý hai group, mỗi phiên bản một group (có thể bỏ
một trong hai). Address group yêu cầu **Cloud Armor Enterprise** và chỉ hoạt
động với security policy backend toàn cục. Trình điều khiển đăng nhập bằng khóa của service
account thông qua `node:crypto`.

Thiết lập ([cấu hình address group](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Bật Network Security API (`networksecurity.googleapis.com`).
2. Tạo các group, ví dụ:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Thêm một quy tắc deny vào backend security policy, biểu thức
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Tạo một service account cùng một khóa JSON cho nó, và cấp cho nó, trên
   project, một custom role chỉ gồm `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update` và
   `networksecurity.operations.get` (các quyền mà tài liệu tham chiếu
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   và [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems)
   nêu tên, cùng quyền đọc các operation mà chúng khởi tạo). Role định sẵn
   Compute Network Admin cũng dùng được, nhưng cấp nhiều quyền hơn hẳn.
5. Đặt `google_credentials` (chính khóa JSON, hoặc đường dẫn tới tệp chứa
   nó, chỉ quá trình đồng bộ được đọc), `google_ipv4_group` và/hoặc
   `google_ipv6_group`, và tùy chọn `google_project_id` (mặc định là
   `project_id` của khóa) và `google_location` (`global`).

Giới hạn ([hạn mức](https://docs.cloud.google.com/armor/quotas)): một group
chứa tối đa đến dung lượng được đặt khi tạo, nhiều nhất 150.000 dải IPv4 hoặc
50.000 dải IPv6; một lời gọi thay đổi tối đa 50.000 dải IPv4 hoặc 20.000 dải
IPv6, nên kích thước lô (mặc định 1000) tối đa là 20.000. Dung lượng của tất
cả group ở phạm vi project cũng được tính vào hạn mức theo project và theo
tổ chức, trong đó mỗi dải IPv6 tính gấp ba. Hãy giữ `maxEntries` trong dung
lượng của các group; vượt quá, Google sẽ từ chối thay đổi và kết quả sẽ báo
điều đó.

### Azure WAF {#azure-waf}

Các quy tắc tùy chỉnh với điều kiện `IPMatch` trong một WAF policy của
**Front Door** hoặc **Application Gateway**. Trình điều khiển sở hữu các quy tắc có tên
`{prefix}1`, `{prefix}2`, ... (mặc định `ShieldonBans1`, ...) với độ ưu tiên
bắt đầu từ `azure_first_priority` trở lên (mặc định 90 đến 99), và giữ nguyên
mọi quy tắc và cài đặt khác của policy như khi đọc. Một quy tắc chứa tối đa
600 dải, nên các lệnh cấm được chia ra nhiều quy tắc theo nhu cầu, tối đa
`azure_max_rules` (mặc định 10).

1. Tạo (hoặc chọn) WAF policy được liên kết với endpoint Front Door hoặc
   Application Gateway. Hãy để trống các độ ưu tiên từ
   `azure_first_priority` đến `azure_first_priority + azure_max_rules - 1`:
   quá trình đồng bộ từ chối chạy khi có quy tắc khác đang chiếm một trong số
   đó.
2. Đăng ký một ứng dụng trong Entra ID, tạo một client secret cho nó, và cấp
   cho service principal của nó, chỉ trên policy đó, một custom role gồm:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     và `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     và `/write`
     ([quyền mạng](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Đặt `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, mặc định, hoặc
   `application_gateway`), và tùy chọn `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable` và `azure_ipv6` (bên dưới).

Địa chỉ mà một quy tắc so sánh:

- Front Door có `SocketAddr`, địa chỉ đã kết nối tới Front Door, và
  `RemoteAddr`, địa chỉ client gốc, thường lấy từ `X-Forwarded-For`, thứ mà
  client có thể tự ghi
  ([quy tắc giới hạn IP](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  Trình điều khiển mặc định dùng `SocketAddr`, địa chỉ mà client bị cấm không
  thể thay đổi. `azure_match_variable` phải khớp với header mà Shieldon dùng để đọc IP
  của client: với `SocketAddr`, hãy đọc `X-Azure-SocketIP`, không bao giờ đọc
  `X-Azure-ClientIP`, nếu không Shieldon sẽ cấm một địa chỉ do client tự ghi
  trong khi quy tắc ở tầng biên lại so sánh một địa chỉ khác. `TrustedEdge.Azure`
  đọc `X-Azure-SocketIP`. Chỉ đặt `RemoteAddr` khi có một proxy tin cậy đứng
  trước Front Door và Shieldon đọc địa chỉ do proxy đó chuyển tiếp.
- Quy tắc của Application Gateway so sánh `RemoteAddr`, địa chỉ của kết nối,
  và `IPMatch` của nó chỉ nhận IPv4
  ([quy tắc tùy chỉnh](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  các lệnh cấm IPv6 bị bỏ qua vì không được hỗ trợ.
- Tài liệu tham chiếu của Front Door không nói rõ `IPMatch` có nhận IPv6 hay
  không, nên các lệnh cấm IPv6 cũng bị bỏ qua ở đó trừ khi đặt
  `azure_ipv6`; hãy thử trên policy của bạn trước khi đặt, vì một lần ghi bị
  từ chối cũng sẽ chặn luôn các lệnh cấm IPv4.

Giới hạn ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 quy tắc tùy chỉnh cho mỗi policy trên cả hai, dùng chung với các quy tắc
của riêng bạn; 600 dải IP cho mỗi quy tắc tùy chỉnh (Front Door classic) hoặc
cho mỗi điều kiện so khớp (Front Door Standard và Premium); 540 dải IP cho mỗi
điều kiện so khớp trên Application Gateway, 600 với CRS 3.2 hoặc DRS.
`azure_values_per_rule` mặc định là 600 trên Front Door và 540 trên
Application Gateway (tối đa 600), và độ ưu tiên của Application Gateway chạy
từ 1 đến 100. Trình điều khiển từ chối ghi nhiều hơn
`azure_max_rules × azure_values_per_rule` mục (mặc định 6.000 hoặc 5.400);
hãy giữ `maxEntries` trong giới hạn đó.

## IP thực của client phía sau tầng biên {#the-real-client-ip-behind-an-edge}

Phía sau tầng biên, kết nối đến từ chính tầng biên đó: mọi lệnh cấm sẽ rơi
vào địa chỉ của tầng biên. Hãy tạo các đối tượng khách truy cập bằng
`VisitorFactory.forEdge(edge, { proxies: [...] })` và truyền nó cho
middleware qua `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Khi đó Shieldon đọc địa chỉ client từ header của tầng biên, chỉ khi kết nối
đến từ các dải mà tầng biên đã công bố (hoặc các `proxies` bạn liệt kê), duyệt
`X-Forwarded-For` từ phải sang. Mỗi lần chỉ một tầng biên: các nhà cung cấp
biên gửi những header khác nhau.

| Biên                     | Header                                                      | Các dải được tin cậy                                                 | Nguồn                                                                                                                                                                                                                                                                         |
| ------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                          | Các dải IP của Cloudflare                                            | [HTTP header](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [IP list API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                       |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                           | Các máy chủ hướng origin của CloudFront (`CLOUDFRONT_ORIGIN_FACING`) | [Hành vi với origin tùy chỉnh](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [cú pháp ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                 |
| `TrustedEdge.Google`     | `X-Forwarded-For`, trừ đi địa chỉ của chính bộ cân bằng tải | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`              | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                 |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                          | service tag `AzureFrontDoor.Backend`                                 | [Header của Front Door](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [bảo mật origin](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [tải service tag](https://www.microsoft.com/download/details.aspx?id=56519) |

- Bộ cân bằng tải của Google nối thêm `client, load-balancer` vào
  `X-Forwarded-For`, nên factory bỏ qua một mục sau mỗi bước nhảy (hop) đến
  từ các dải của Google, và chỉ trong trường hợp đó; một reverse proxy của
  riêng bạn đặt trước Node.js không làm lệch vị trí của client.
- `X-Azure-SocketIP` là địa chỉ mà các quy tắc `SocketAddr` của Front Door so
  sánh; `X-Azure-ClientIP`, thứ client có thể tự ghi, không bao giờ được đọc.
- AWS Application Load Balancer không có dải công bố: hãy thêm các subnet của
  nó vào `proxies`. Phía sau CloudFront và một ALB, factory tin cậy cả hai.
- Các dải được phát hành kèm Shieldon, cùng với ngày công bố của chúng.
  Google chỉ mô tả các dải của mình bằng văn bản, nên chúng thay đổi theo bản
  phát hành của Shieldon; các dải của Cloudflare và AWS có thể được làm mới
  (bên dưới).

Để dùng các dải mới hơn những dải đi kèm, hãy tải danh sách của nhà cung cấp
từ một tác vụ định kỳ, hằng tuần, trên mọi máy chủ (hoặc vào một thư mục mà
chúng dùng chung), và nạp nó khi máy chủ khởi động:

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

Tệp của Azure thay đổi vị trí mỗi tuần, nên hãy tải nó thủ công từ
`EdgeRanges.AZURE_DOWNLOAD` và truyền nội dung của nó cho `parse()`.
`EdgeRanges.toArray()` và `fromArray()` cho phép lưu các dải trong một kho của
riêng bạn thay vì tệp.

Điều này chỉ áp dụng cho `Visitor` của chính Shieldon: `trust proxy` và
`req.ip` của Express được giữ nguyên, nên hãy cấu hình cả chúng cho phần còn
lại của ứng dụng. Khi có một bộ cân bằng tải giữa tầng biên và Node.js, xem
[Chạy trên nhiều máy chủ](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## Xem thêm {#see-also}

- [fail2ban](fail2ban.md): chặn trên một máy chủ duy nhất được truy cập trực
  tiếp, không qua tầng biên.
- [Cấu hình](configuration.md#run-time-settings): thiết lập biên dưới dạng cài
  đặt khi chạy, với thông tin xác thực được niêm phong.
