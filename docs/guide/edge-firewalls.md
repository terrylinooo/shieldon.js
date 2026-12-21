# Edge firewalls

[All documentation](README.md)

Shieldon decides who is banned; an edge firewall (Cloudflare, AWS WAF,
Google Cloud Armor, Azure WAF) can drop those clients before they reach
the server. This page covers what is pushed and what never is, setting
up the sync, each provider's setup and limits, and reading the client's
real address behind an edge.

- [What is pushed](#what-is-pushed)
- [What is never pushed](#what-is-never-pushed)
- [How the sync works](#how-the-sync-works)
- [Setting it up](#setting-it-up)
- [Providers](#providers)
- [The real client IP behind an edge](#the-real-client-ip-behind-an-edge)

## What is pushed

- **Permanent bans and manual bans**: every manual ban (with or without
  an expiry), temporary bans escalated to permanent ones, and bans for
  good a stage asked for (the [honeypot](honeypot.md)'s, the
  [scanner probes](scanner-probes.md)'). A ban a stage asked for with an
  expiry is not pushed: it would churn the edge list and could push the
  manual bans past the cap.
- **Temporary bans stay in the application.** The firewall challenges
  those visitors, and solving the CAPTCHA lifts the ban, which a client
  dropped at the edge could never do.
- **Manual bans first, then the most recent, up to a cap** (`maxEntries`,
  1,000), so automatic bans never take a manual ban's place. Older bans
  past the cap stay with the firewall, which still refuses them. Keep the
  cap within the provider's limit (see each [provider](#providers)).

`DesiredBlocklist.pushes(rule)` is that test, for one stored rule.

## What is never pushed

An entry is never pushed when it shares any address with:

- a special-purpose range: private, loopback, link-local, CGNAT,
  documentation, benchmarking, multicast and reserved space;
- `neverBlock`: addresses and ranges you list, such as the server's own
  addresses, its load balancers and the office;
- `allowed`: the IP allow list your `IpRule` uses;
- a crawler `TrustedBotRule` verified, when you pass `isTrustedBot`.

## How the sync works

Each run reads the provider's list, compares it with the bans that should
be there and applies the difference, so lifted and expired bans leave the
list, and a failed run, an outage at the provider or a hand edit is put
right by the next run. Shieldon removes whatever it did not put there, so
**give Shieldon a list of its own**, blocked by one WAF rule. A provider
that is down never slows a request: nothing here runs on the request
path. No cloud SDK is needed: the drivers call the providers' REST APIs
through the global `fetch`.

## Setting it up

Run the sync from cron, for example every five minutes, with the same
configuration and rule store as your server:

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

- The settings keys of the other providers follow the same pattern,
  `aws_*`, `google_*` and `azure_*`, and are listed under
  [Providers](#providers). A provider whose settings are all empty is left
  out quietly; one that is set but malformed or incomplete is left out
  and reported (to standard error, or to the third argument of
  `fromSettings()`, a `report` callback), naming the setting at fault, and
  the others still sync.
- Run it with `--dry-run` first: it proves the credentials and the
  permissions, and shows what a sync would change, without changing
  anything.
- `run()` never rejects: each provider's result says what changed and, on
  failure, why, with the credentials redacted.
- Run one sync at a time per list: from one server, or under a lock of
  your own.
- `SyncEdge` runs the sync and keeps what each run did in an
  `EdgeStateRepository` (`SqlEdgeStateRepository`), for a dashboard of
  your own. `KeepOffEdge` adds addresses to the `edge.never_block`
  run-time setting, so the next sync removes them.
- Pass `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` to
  `EdgeSafety` to keep the crawlers your `TrustedBotRule` verified off
  the list too.

## Providers

The provider names are `cloudflare`, `aws`, `google` and `azure`. Each
section gives the setup with the least permissions, the settings, and the
limits to keep `maxEntries` within.

### Cloudflare

One account-level **IP list**, used by one **WAF custom rule** on each
zone that should drop the clients.

1. Create a custom list of type IP in the account (Manage Account >
   Configurations > Lists), for example `shieldon_bans`. Use it for
   nothing else: the sync removes whatever it did not put there.
2. Add a WAF custom rule to the zone, expression `ip.src in $shieldon_bans`,
   action Block
   ([using lists in expressions](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Create an API token with the single permission **Account Filter Lists
   Edit** for that account
   ([permissions of the items endpoints](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Set `cloudflare_api_token`, `cloudflare_account_id` and
   `cloudflare_list_id` (32 hexadecimal characters each for the ids; the
   list id is in the list's URL in the dashboard, or from
   `GET /accounts/{account_id}/rules/lists`).

Limits ([custom lists](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[availability](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- An IP list takes IPv4 addresses and ranges from /8 to /32 and IPv6
  addresses and ranges from /12 to /128; wider ones are refused.
- List items across all custom lists: 10,000 on Free, Pro and Business,
  500,000 on Enterprise; one custom list on Free. Set `maxEntries` below
  your plan's limit minus what other lists hold.
- At most 1,000,000 item changes, and at most 30,000 API requests that
  change items, in 12 hours. Every batch is one request, so keep the
  batch size large: with the default of 1000 and a run every five
  minutes neither limit is near.
- Cloudflare documents no maximum of items per request; the batch size
  (`batchSize` of `CloudflareIpList`, 1000 by default, at most 10,000) is
  the driver's own choice.

### AWS WAF

Two **IP sets**, one `IPV4` and one `IPV6` (an IP set holds one address
version), each referenced by an IP set reference statement in a Block
rule of the web ACL. One driver keeps both; give it only one set and the
other version's bans are left out as unsupported.

1. Create the IP sets in the web ACL's Region (for CloudFront, scope
   `CLOUDFRONT` in `us-east-1`), for example `shieldon-v4` (IPv4) and
   `shieldon-v6` (IPv6), empty. Use them for nothing else.
2. Add a rule to the web ACL: "IP set" match on each set, action Block
   (or one rule with an OR statement over both).
3. Create an IAM identity for the sync with only this policy (the two
   ARNs are on each IP set's page):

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

   With `aws_scope` `CLOUDFRONT` the sets are global, so their ARNs read
   `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([actions, resources and condition keys for AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Set `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` with `aws_ipv4_set_id`, `aws_ipv6_set_name` with
   `aws_ipv6_set_id`, and `aws_scope` (`REGIONAL`, the default, or
   `CLOUDFRONT`). With temporary credentials, also `aws_session_token`;
   they expire, so whatever runs the sync must refresh them.

The commercial and GovCloud (`us-gov-*`) Regions are supported
([AWS WAF endpoints](https://docs.aws.amazon.com/general/latest/gr/waf.html));
China (`cn-*`) and isolated (`*-iso*-*`) Regions are refused as an
`aws_region` setting error. Addresses go out in CIDR notation
(`192.0.2.44/32`).

Limits ([AWS WAF quotas](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10,000 addresses in CIDR notation per IP set (fixed; the driver refuses
to write more, so keep `maxEntries` within 10,000 per version); 100 IP
sets per account and Region by default; one call per second to an
Update action and five per second to a Get action, per account and
Region, which the batch size of 10,000 (the default and the maximum)
keeps a run well within.

### Google Cloud Armor

A Cloud Armor security policy rule holds only ten ranges
([quotas](https://docs.cloud.google.com/armor/quotas)), so bans go to
Network Security **address groups** referenced by one deny rule. A group
is IPv4 or IPv6, fixed at creation, as is its capacity
([overview](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
so the driver keeps two, one per version (either may be left out).
Address groups need **Cloud Armor Enterprise** and work with global
backend security policies only. The driver signs in with the service
account's key through `node:crypto`.

Setup ([configure address groups](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Enable the Network Security API (`networksecurity.googleapis.com`).
2. Create the groups, for example:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Add a deny rule to the backend security policy, expression
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Create a service account and a JSON key for it, and grant it, on the
   project, a custom role with only `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update` and
   `networksecurity.operations.get` (the permissions the
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   and [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems)
   references name, and reading the operations they start). The
   predefined Compute Network Admin role also works, but grants much
   more.
5. Set `google_credentials` (the JSON key itself, or the path of the file
   holding it, readable by the sync only), `google_ipv4_group` and/or
   `google_ipv6_group`, and optionally `google_project_id` (the key's
   `project_id` by default) and `google_location` (`global`).

Limits ([quotas](https://docs.cloud.google.com/armor/quotas)): a group
holds up to the capacity set at its creation, at most 150,000 IPv4 or
50,000 IPv6 ranges; one call changes at most 50,000 IPv4 or 20,000 IPv6
ranges, so the batch size (1000 by default) is at most 20,000. The
capacity of all project-scoped groups also counts against a per-project
and per-organization quota, an IPv6 range three times. Keep
`maxEntries` within the groups' capacity; past it Google refuses the
change and the result says so.

### Azure WAF

Custom rules with an `IPMatch` condition in a **Front Door** or an
**Application Gateway** WAF policy. The driver owns the rules named
`{prefix}1`, `{prefix}2`, ... (`ShieldonBans1`, ... by default) with the
priorities from `azure_first_priority` up (90 to 99 by default), and
leaves every other rule and setting of the policy as it reads it. One
rule holds at most 600 ranges, so the bans are split across as many rules
as they need, up to `azure_max_rules` (10 by default).

1. Create (or pick) the WAF policy associated with the Front Door
   endpoint or the Application Gateway. Keep the priorities
   `azure_first_priority` to `azure_first_priority + azure_max_rules - 1`
   free: the sync refuses to run while another rule holds one.
2. Register an app in Entra ID, create a client secret for it, and give
   its service principal, on the policy only, a custom role with:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     and `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     and `/write`
     ([networking permissions](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Set `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, the default, or
   `application_gateway`), and optionally `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable` and `azure_ipv6` (below).

The address a rule compares:

- Front Door has `SocketAddr`, the address that connected to Front Door,
  and `RemoteAddr`, the original client address, usually from
  `X-Forwarded-For`, which the client can write
  ([IP restriction rules](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  The driver uses `SocketAddr` by default, one a banned client cannot
  change. `azure_match_variable` must agree with the header Shieldon
  reads the client IP from: with `SocketAddr`, read `X-Azure-SocketIP`,
  never `X-Azure-ClientIP`, or Shieldon bans an address the client wrote
  and the edge rule compares another. `TrustedEdge.Azure` reads
  `X-Azure-SocketIP`. Set `RemoteAddr` only when a trusted proxy sits in
  front of Front Door and Shieldon reads the address it forwards.
- Application Gateway rules compare `RemoteAddr`, the address of the
  connection, and its `IPMatch` takes IPv4 only
  ([custom rules](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  IPv6 bans are left out as unsupported.
- The Front Door references do not say whether `IPMatch` takes IPv6, so
  IPv6 bans are left out there too unless `azure_ipv6` is set; try it on
  your policy before you set it, since a refused write stops the IPv4
  bans as well.

Limits ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 custom rules per policy on both, shared with your own rules; 600 IP
ranges per custom rule (Front Door classic) or per match condition (Front
Door Standard and Premium); 540 IP ranges per match condition on
Application Gateway, 600 with CRS 3.2 or DRS. `azure_values_per_rule` is
600 on Front Door and 540 on Application Gateway by default (at most
600), and Application Gateway priorities run from 1 to 100. The driver
refuses to write more than `azure_max_rules × azure_values_per_rule`
entries (6,000 or 5,400 by default); keep `maxEntries` within it.

## The real client IP behind an edge

Behind an edge, the connection comes from the edge: every ban would fall
on the edge's address. Build the visitors with
`VisitorFactory.forEdge(edge, { proxies: [...] })` and pass it to the
middleware as `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Shieldon then reads the client from the edge's header, only when the
connection comes from the edge's published ranges (or the `proxies` you
list), walking `X-Forwarded-For` from the right. One edge at a time: the
edges send different headers.

| Edge                     | Header                                                  | Ranges trusted                                                  | Sources                                                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                      | Cloudflare's IP ranges                                          | [HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [IP list API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                          |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                       | CloudFront's origin-facing servers (`CLOUDFRONT_ORIGIN_FACING`) | [Custom origin behaviour](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [ip-ranges.json syntax](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                           |
| `TrustedEdge.Google`     | `X-Forwarded-For`, less the load balancer's own address | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`         | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                     |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                      | the `AzureFrontDoor.Backend` service tag                        | [Front Door headers](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [origin security](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [service tags download](https://www.microsoft.com/download/details.aspx?id=56519) |

- Google's load balancer appends `client, load-balancer` to
  `X-Forwarded-For`, so the factory skips one entry after each hop from
  Google's ranges, and only then; a reverse proxy of your own in front
  of Node.js does not shift the client.
- `X-Azure-SocketIP` is the address Front Door's `SocketAddr` rules
  compare; the client-writable `X-Azure-ClientIP` is never read.
- An AWS Application Load Balancer has no published ranges: add its
  subnets to `proxies`. Behind CloudFront and an ALB, the factory trusts
  both.
- The ranges ship with Shieldon, with their publication date. Google
  documents its ranges in prose only, so they change with a Shieldon
  release; Cloudflare's and AWS's can be refreshed (below).

To use fresher ranges than those shipped, fetch the provider's list from
a scheduled job, weekly, on every server (or into a directory they
share), and load it when the server starts:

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

Azure's file moves every week, so download it by hand from
`EdgeRanges.AZURE_DOWNLOAD` and pass its contents to `parse()`.
`EdgeRanges.toArray()` and `fromArray()` keep the ranges in a store of
your own instead of files.

This covers Shieldon's own `Visitor` only: Express's `trust proxy` and
`req.ip` are left alone, so configure them too for the rest of the app.
With a load balancer between the edge and Node.js, see
[Running on several servers](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## See also

- [fail2ban](fail2ban.md): blocking on a single server reached directly,
  without an edge.
- [Configuration](configuration.md#run-time-settings): the edge setup as
  run-time settings, with its credentials sealed.
