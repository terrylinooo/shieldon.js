# 엣지 방화벽

[전체 문서](README.md)

누구를 차단할지는 Shieldon이 결정하고, 엣지 방화벽(Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF)은 해당 클라이언트가 서버에 도달하기 전에 드롭할 수 있습니다. 이 페이지에서는 무엇이 푸시되고 무엇이 절대 푸시되지 않는지, 동기화 설정 방법, 각 공급자의 설정과 제한 사항, 그리고 엣지 뒤에서 클라이언트의 실제 주소를 읽는 방법을 다룹니다.

- [푸시되는 항목](#what-is-pushed)
- [푸시되지 않는 항목](#what-is-never-pushed)
- [동기화 동작 방식](#how-the-sync-works)
- [설정하기](#setting-it-up)
- [공급자](#providers)
- [엣지 뒤의 실제 클라이언트 IP](#the-real-client-ip-behind-an-edge)

## 푸시되는 항목 {#what-is-pushed}

- **영구 차단과 수동 차단**: 모든 수동 차단(만료 기간 유무와 무관), 영구 차단으로 격상된 임시 차단, 그리고 스테이지([허니팟](honeypot.md), [스캐너 프로브](scanner-probes.md))가 요청한 무기한 차단. 스테이지가 만료 기간을 붙여 요청한 차단은 푸시되지 않습니다. 엣지 목록을 빈번하게 바꾸게 되고 수동 차단이 상한선 밖으로 밀려날 수 있기 때문입니다.
- **임시 차단은 애플리케이션에 남습니다.** 방화벽이 해당 방문자에게 챌린지를 제시하고 CAPTCHA를 풀면 차단이 해제되는데, 엣지에서 차단된 클라이언트는 그렇게 할 수 없기 때문입니다.
- **수동 차단이 최우선이며, 그다음 최신 순으로 상한선까지**(`maxEntries`, 1,000) 푸시되므로 자동 차단이 수동 차단의 자리를 차지하는 일은 없습니다. 상한선을 넘은 오래된 차단은 방화벽에 남아 계속 거부됩니다. 상한선은 공급자의 한도 이내로 유지하세요(각 [공급자](#providers) 참고).

`DesiredBlocklist.pushes(rule)`는 저장된 규칙 하나에 대해 이 판정을 수행합니다.

## 푸시되지 않는 항목 {#what-is-never-pushed}

다음 중 하나와 주소가 하나라도 겹치는 항목은 절대 푸시되지 않습니다:

- 특수 목적 대역: 사설(private), 루프백(loopback), 링크-로컬(link-local), CGNAT, 문서용(documentation), 벤치마킹, 멀티캐스트 및 예약 대역;
- `neverBlock`: 서버 자체 주소, 로드 밸런서, 사무실 등 직접 나열한 주소와 대역;
- `allowed`: `IpRule`이 사용하는 IP 허용 목록;
- `isTrustedBot`을 전달한 경우, `TrustedBotRule`이 검증한 크롤러.

## 동기화 동작 방식 {#how-the-sync-works}

매 실행마다 공급자의 목록을 읽어 그곳에 있어야 할 차단 목록과 비교한 뒤 차이만 반영합니다. 따라서 해제되거나 만료된 차단은 목록에서 빠지고, 실행 실패·공급자 장애·수동 편집이 있었더라도 다음 실행 때 바로잡힙니다. Shieldon은 자신이 넣지 않은 항목을 모두 제거하므로, **Shieldon 전용 목록을 따로 만들어** 하나의 WAF 규칙으로 차단하도록 구성하세요. 이 작업은 요청 경로에서 전혀 실행되지 않으므로 공급자가 장애를 겪어도 요청이 느려지지 않습니다. 클라우드 SDK도 필요하지 않습니다. 드라이버는 전역 `fetch`를 통해 공급자의 REST API를 호출합니다.

## 설정하기 {#setting-it-up}

서버와 같은 구성과 규칙 저장소를 사용해, cron에서 동기화를 실행하세요(예: 5분마다):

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

- 다른 공급자의 설정 키도 같은 패턴(`aws_*`, `google_*`, `azure_*`)을 따르며, [공급자](#providers)에 정리되어 있습니다. 설정이 모두 비어 있는 공급자는 조용히 제외됩니다. 설정되었지만 잘못되었거나 불완전한 공급자는 제외되고, 문제가 된 설정 항목을 명시해 보고됩니다(표준 에러, 또는 `fromSettings()`의 세 번째 인수인 `report` 콜백으로). 나머지 공급자는 그대로 동기화됩니다.
- 먼저 `--dry-run`으로 실행하세요. 아무것도 바꾸지 않고 자격 증명과 권한을 확인하며, 동기화 시 무엇이 바뀔지 보여줍니다.
- `run()`은 절대 reject되지 않습니다. 각 공급자의 결과에 무엇이 바뀌었는지, 실패했다면 그 이유가 자격 증명을 가린 상태로 담깁니다.
- 목록 하나당 동기화는 한 번에 하나만 실행하세요. 서버 한 대에서 실행하거나 직접 잠금을 걸어 실행하세요.
- `SyncEdge`는 동기화를 실행하고 각 실행의 내용을 `EdgeStateRepository`(`SqlEdgeStateRepository`)에 기록하므로 직접 만든 대시보드에 활용할 수 있습니다. `KeepOffEdge`는 `edge.never_block` 런타임 설정에 주소를 추가하므로, 다음 동기화 때 해당 주소가 제거됩니다.
- `EdgeSafety`에 `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)`를 전달하면 `TrustedBotRule`이 검증한 크롤러도 목록에서 제외됩니다.

## 공급자 {#providers}

공급자 이름은 `cloudflare`, `aws`, `google`, `azure`입니다. 각 섹션에서는 최소 권한으로 설정하는 방법, 설정 항목, 그리고 `maxEntries`를 맞춰야 할 제한 사항을 설명합니다.

### Cloudflare {#cloudflare}

계정 수준의 **IP 목록** 하나를, 클라이언트를 차단해야 하는 각 영역(zone)의 **WAF 사용자 지정 규칙** 하나가 사용합니다.

1. 계정에 IP 유형의 사용자 지정 목록을 만드세요(Manage Account > Configurations > Lists). 예: `shieldon_bans`. 다른 용도로는 사용하지 마세요. 동기화는 자신이 넣지 않은 항목을 모두 제거합니다.
2. 영역에 WAF 사용자 지정 규칙을 추가하세요. 표현식은 `ip.src in $shieldon_bans`, 액션은 Block입니다([표현식에서 목록 사용하기](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. 해당 계정에 대해 **Account Filter Lists Edit** 권한 하나만 가진 API 토큰을 만드세요([items 엔드포인트의 권한](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. `cloudflare_api_token`, `cloudflare_account_id`, `cloudflare_list_id`를 설정하세요(ID는 각각 16진수 32자입니다. 목록 ID는 대시보드에서 목록의 URL에 있거나 `GET /accounts/{account_id}/rules/lists`로 확인할 수 있습니다).

제한 사항([사용자 지정 목록](https://developers.cloudflare.com/waf/tools/lists/custom-lists/), [사용 가능 여부](https://developers.cloudflare.com/waf/tools/lists/#availability), [Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- IP 목록은 IPv4 주소와 /8~/32 대역, IPv6 주소와 /12~/128 대역을 받으며, 이보다 넓은 대역은 거부됩니다.
- 모든 사용자 지정 목록을 합친 항목 수는 Free, Pro, Business에서 10,000개, Enterprise에서 500,000개이며, Free에서는 사용자 지정 목록을 하나만 만들 수 있습니다. `maxEntries`는 요금제 한도에서 다른 목록이 차지하는 수를 뺀 값보다 작게 설정하세요.
- 12시간 동안 항목 변경은 최대 1,000,000건, 항목을 변경하는 API 요청은 최대 30,000건입니다. 배치 하나가 요청 하나이므로 배치 크기를 크게 유지하세요. 기본값 1000에 5분마다 실행하면 두 한도 모두 한참 여유가 있습니다.
- Cloudflare는 요청당 최대 항목 수를 문서화하지 않았습니다. 배치 크기(`CloudflareIpList`의 `batchSize`, 기본값 1000, 최대 10,000)는 드라이버가 자체적으로 정한 값입니다.

### AWS WAF {#aws-waf}

`IPV4`와 `IPV6` 각각 하나씩, 두 개의 **IP 세트**(IP 세트 하나는 한 가지 주소 버전만 담습니다)를 웹 ACL의 Block 규칙에서 IP 세트 참조 구문으로 참조합니다. 드라이버 하나가 두 세트를 모두 관리합니다. 세트를 하나만 지정하면 다른 버전의 차단은 지원되지 않는 항목으로 제외됩니다.

1. 웹 ACL의 리전에 비어 있는 IP 세트를 만드세요(CloudFront의 경우 `us-east-1`에서 범위 `CLOUDFRONT`). 예: `shieldon-v4`(IPv4)와 `shieldon-v6`(IPv6). 다른 용도로는 사용하지 마세요.
2. 웹 ACL에 규칙을 추가하세요. 각 세트에 대한 "IP set" 일치 조건, 액션은 Block입니다(또는 두 세트를 OR 구문으로 묶은 규칙 하나).
3. 동기화용 IAM 자격 증명을 만들고 다음 정책만 부여하세요(두 ARN은 각 IP 세트의 페이지에 있습니다):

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

   `aws_scope`가 `CLOUDFRONT`이면 세트는 글로벌이므로 ARN은 `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...` 형태가 됩니다([AWS WAF V2의 작업, 리소스 및 조건 키](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. `aws_access_key_id`, `aws_secret_access_key`, `aws_region`, `aws_ipv4_set_name`과 `aws_ipv4_set_id`, `aws_ipv6_set_name`과 `aws_ipv6_set_id`, 그리고 `aws_scope`(`REGIONAL`(기본값) 또는 `CLOUDFRONT`)를 설정하세요. 임시 자격 증명을 사용한다면 `aws_session_token`도 설정하세요. 임시 자격 증명은 만료되므로, 동기화를 실행하는 쪽에서 갱신해야 합니다.

상용 리전과 GovCloud(`us-gov-*`) 리전을 지원합니다([AWS WAF 엔드포인트](https://docs.aws.amazon.com/general/latest/gr/waf.html)). 중국(`cn-*`) 리전과 격리(`*-iso*-*`) 리전은 `aws_region` 설정 오류로 거부됩니다. 주소는 CIDR 표기(`192.0.2.44/32`)로 전송됩니다.

제한 사항([AWS WAF 할당량](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)): IP 세트당 CIDR 표기 주소 10,000개(고정값이며, 드라이버는 그 이상 쓰기를 거부하므로 `maxEntries`를 버전당 10,000 이내로 유지하세요). 계정 및 리전당 IP 세트는 기본 100개입니다. 계정 및 리전당 Update 작업은 초당 1회, Get 작업은 초당 5회까지 호출할 수 있으며, 배치 크기 10,000(기본값이자 최대값)이면 한 번의 실행은 이 한도에 한참 못 미칩니다.

### Google Cloud Armor {#google-cloud-armor}

Cloud Armor 보안 정책 규칙 하나에는 대역을 10개까지만 담을 수 있으므로([할당량](https://docs.cloud.google.com/armor/quotas)), 차단은 거부 규칙 하나가 참조하는 Network Security **주소 그룹**(address group)으로 보냅니다. 그룹은 IPv4 또는 IPv6이며 용량과 마찬가지로 생성 시 고정되므로([개요](https://docs.cloud.google.com/armor/docs/address-groups-overview)), 드라이버는 버전별로 하나씩 두 그룹을 관리합니다(둘 중 하나는 생략할 수 있습니다). 주소 그룹을 사용하려면 **Cloud Armor Enterprise**가 필요하며, 글로벌 백엔드 보안 정책에서만 동작합니다. 드라이버는 `node:crypto`를 통해 서비스 계정 키로 로그인합니다.

설정([주소 그룹 구성하기](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Network Security API(`networksecurity.googleapis.com`)를 활성화하세요.
2. 그룹을 만드세요. 예:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. 백엔드 보안 정책에 거부 규칙을 추가하세요. 표현식은 `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`입니다.
4. 서비스 계정과 그 JSON 키를 만들고, 프로젝트에서 `networksecurity.addressGroups.get`, `networksecurity.addressGroups.update`, `networksecurity.operations.get`만 가진 커스텀 역할을 부여하세요([get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get), [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems), [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems) 레퍼런스에 명시된 권한과, 이들이 시작하는 작업을 읽는 권한입니다). 사전 정의된 Compute Network Admin 역할도 동작하지만 훨씬 많은 권한을 부여합니다.
5. `google_credentials`(JSON 키 자체, 또는 키를 담은 파일의 경로. 동기화만 읽을 수 있어야 합니다), `google_ipv4_group` 및/또는 `google_ipv6_group`, 그리고 선택적으로 `google_project_id`(기본값은 키의 `project_id`)와 `google_location`(`global`)을 설정하세요.

제한 사항([할당량](https://docs.cloud.google.com/armor/quotas)): 그룹은 생성 시 정한 용량까지, 최대 IPv4 150,000개 또는 IPv6 50,000개 대역을 담습니다. 호출 한 번에 최대 IPv4 50,000개 또는 IPv6 20,000개 대역을 변경할 수 있으므로, 배치 크기(기본값 1000)는 최대 20,000입니다. 프로젝트 범위 그룹 전체의 용량은 프로젝트별·조직별 할당량에도 집계되며, IPv6 대역은 세 배로 계산됩니다. `maxEntries`는 그룹 용량 이내로 유지하세요. 이를 넘으면 Google이 변경을 거부하고 결과에 그 사실이 표시됩니다.

### Azure WAF {#azure-waf}

**Front Door** 또는 **Application Gateway** WAF 정책에서 `IPMatch` 조건을 가진 사용자 지정 규칙을 사용합니다. 드라이버는 `{prefix}1`, `{prefix}2`, ...(기본값 `ShieldonBans1`, ...)라는 이름에 `azure_first_priority`부터 시작하는 우선순위(기본값 90~99)를 가진 규칙을 관리하며, 정책의 다른 규칙과 설정은 읽어 온 그대로 둡니다. 규칙 하나에는 최대 600개 대역을 담을 수 있으므로, 차단은 필요한 만큼 여러 규칙에 나뉘어 담기며 최대 `azure_max_rules`(기본값 10)개까지입니다.

1. Front Door 엔드포인트 또는 Application Gateway에 연결된 WAF 정책을 만들거나 선택하세요. 우선순위 `azure_first_priority`부터 `azure_first_priority + azure_max_rules - 1`까지는 비워 두세요. 다른 규칙이 그중 하나라도 차지하고 있으면 동기화가 실행을 거부합니다.
2. Entra ID에 앱을 등록하고 클라이언트 시크릿을 만든 뒤, 해당 서비스 주체에 정책 범위로만 다음 권한을 가진 커스텀 역할을 부여하세요:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read` 및 `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read` 및 `/write` ([네트워킹 권한](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. `azure_tenant_id`, `azure_client_id`, `azure_client_secret`, `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`, `azure_policy_type`(`front_door`(기본값) 또는 `application_gateway`), 그리고 선택적으로 `azure_rule_prefix`, `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`, `azure_match_variable`, `azure_ipv6`(아래 참고)를 설정하세요.

규칙이 비교하는 주소:

- Front Door에는 Front Door에 연결한 주소인 `SocketAddr`와, 원래 클라이언트 주소로 보통 `X-Forwarded-For`에서 가져오며 클라이언트가 직접 쓸 수 있는 `RemoteAddr`가 있습니다([IP 제한 규칙](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)). 드라이버는 기본적으로 차단된 클라이언트가 바꿀 수 없는 `SocketAddr`를 사용합니다. `azure_match_variable`은 Shieldon이 클라이언트 IP를 읽는 헤더와 일치해야 합니다. `SocketAddr`를 사용한다면 `X-Azure-SocketIP`를 읽고 `X-Azure-ClientIP`는 절대 읽지 마세요. 그렇지 않으면 Shieldon은 클라이언트가 쓴 주소를 차단하고 엣지 규칙은 다른 주소를 비교하게 됩니다. `TrustedEdge.Azure`는 `X-Azure-SocketIP`를 읽습니다. `RemoteAddr`는 Front Door 앞에 신뢰할 수 있는 프록시가 있고 Shieldon이 그 프록시가 전달하는 주소를 읽는 경우에만 설정하세요.
- Application Gateway 규칙은 연결의 주소인 `RemoteAddr`를 비교하며, `IPMatch`는 IPv4만 받습니다([사용자 지정 규칙](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview)). IPv6 차단은 지원되지 않는 항목으로 제외됩니다.
- Front Door 레퍼런스에는 `IPMatch`가 IPv6를 받는지 명시되어 있지 않으므로, `azure_ipv6`를 설정하지 않는 한 그곳에서도 IPv6 차단은 제외됩니다. 쓰기가 거부되면 IPv4 차단까지 멈추므로, 설정하기 전에 실제 정책에서 먼저 시험해 보세요.

제한 사항([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits), [Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)): 두 경우 모두 정책당 사용자 지정 규칙은 100개이며 직접 만든 규칙과 공유합니다. 사용자 지정 규칙당(Front Door classic) 또는 일치 조건당(Front Door Standard 및 Premium) IP 대역은 600개, Application Gateway에서는 일치 조건당 540개이며 CRS 3.2 또는 DRS에서는 600개입니다. `azure_values_per_rule`의 기본값은 Front Door에서 600, Application Gateway에서 540(최대 600)이며, Application Gateway의 우선순위는 1부터 100까지입니다. 드라이버는 `azure_max_rules × azure_values_per_rule`개(기본값 6,000 또는 5,400)를 넘는 항목 쓰기를 거부하므로, `maxEntries`를 그 이내로 유지하세요.

## 엣지 뒤의 실제 클라이언트 IP {#the-real-client-ip-behind-an-edge}

엣지 뒤에서는 연결이 엣지에서 들어오므로, 모든 차단이 엣지의 주소에 걸리게 됩니다. `VisitorFactory.forEdge(edge, { proxies: [...] })`로 방문자를 생성하고 이를 미들웨어에 `visitors`로 전달하세요:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

그러면 Shieldon은 연결이 엣지가 공개한 대역(또는 직접 나열한 `proxies`)에서 들어온 경우에만 엣지의 헤더에서 클라이언트를 읽으며, `X-Forwarded-For`를 오른쪽부터 따라갑니다. 엣지마다 보내는 헤더가 다르므로 한 번에 하나의 엣지만 사용할 수 있습니다.

| 엣지                     | 헤더                                          | 신뢰하는 대역                                             | 출처                                                                                                                                                                                                                                                                      |
| ------------------------ | --------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                            | Cloudflare의 IP 대역                                      | [HTTP 헤더](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [IP 목록 API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                     |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                             | CloudFront의 오리진 대면 서버(`CLOUDFRONT_ORIGIN_FACING`) | [사용자 지정 오리진 동작](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [ip-ranges.json 구문](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                     |
| `TrustedEdge.Google`     | `X-Forwarded-For`(로드 밸런서 자체 주소 제외) | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`   | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                             |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                            | `AzureFrontDoor.Backend` 서비스 태그                      | [Front Door 헤더](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [오리진 보안](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [서비스 태그 다운로드](https://www.microsoft.com/download/details.aspx?id=56519) |

- Google의 로드 밸런서는 `X-Forwarded-For`에 `client, load-balancer`를 덧붙이므로, 팩토리는 Google 대역에서 온 각 홉 다음에 항목 하나를 건너뛰며, 그 경우에만 그렇게 합니다. Node.js 앞에 직접 둔 리버스 프록시는 클라이언트 위치를 밀어내지 않습니다.
- `X-Azure-SocketIP`는 Front Door의 `SocketAddr` 규칙이 비교하는 주소입니다. 클라이언트가 쓸 수 있는 `X-Azure-ClientIP`는 절대 읽지 않습니다.
- AWS Application Load Balancer는 공개된 대역이 없으므로 해당 서브넷을 `proxies`에 추가하세요. CloudFront와 ALB 뒤에서는 팩토리가 둘 다 신뢰합니다.
- 대역 정보는 공개 날짜와 함께 Shieldon에 포함되어 배포됩니다. Google은 대역을 문서 본문으로만 공개하므로 Shieldon 릴리스와 함께 변경되며, Cloudflare와 AWS의 대역은 갱신할 수 있습니다(아래 참고).

배포된 것보다 최신 대역을 사용하려면, 예약 작업에서 매주 모든 서버에(또는 서버들이 공유하는 디렉터리에) 공급자의 목록을 가져오고, 서버가 시작될 때 이를 로드하세요:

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

Azure의 파일은 매주 위치가 바뀌므로, `EdgeRanges.AZURE_DOWNLOAD`에서 직접 내려받아 그 내용을 `parse()`에 전달하세요. 파일 대신 직접 만든 저장소에 대역을 보관하려면 `EdgeRanges.toArray()`와 `fromArray()`를 사용하세요.

이 설정은 Shieldon 자체의 `Visitor`에만 적용됩니다. Express의 `trust proxy`와 `req.ip`는 건드리지 않으므로, 앱의 나머지 부분을 위해 이들도 함께 구성하세요. 엣지와 Node.js 사이에 로드 밸런서가 있다면 [다중 서버 운영](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)을 참고하세요.

## 참고 {#see-also}

- [fail2ban](fail2ban.md): 엣지 없이 직접 접속되는 단일 서버에서의 차단.
- [설정](configuration.md#run-time-settings): 자격 증명을 봉인한 상태로, 런타임 설정으로 지정하는 엣지 구성.
