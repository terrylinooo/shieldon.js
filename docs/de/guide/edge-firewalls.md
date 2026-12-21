# Edge-Firewalls

[Gesamte Dokumentation](README.md)

Shieldon entscheidet, wer gesperrt wird; eine Edge-Firewall (Cloudflare,
AWS WAF, Google Cloud Armor, Azure WAF) kann diese Clients verwerfen,
noch bevor sie den Server erreichen. Diese Seite behandelt, was übertragen
wird und was niemals übertragen wird, die Einrichtung der
Synchronisation, Einrichtung und Limits jedes Anbieters sowie das
Auslesen der echten Client-Adresse hinter einem Edge.

- [Was übertragen wird](#what-is-pushed)
- [Was niemals übertragen wird](#what-is-never-pushed)
- [Wie die Synchronisation funktioniert](#how-the-sync-works)
- [Einrichtung](#setting-it-up)
- [Anbieter](#providers)
- [Die echte Client-IP hinter einem Edge](#the-real-client-ip-behind-an-edge)

## Was übertragen wird {#what-is-pushed}

- **Dauerhafte Sperren und manuelle Sperren**: jede manuelle Sperre (mit
  oder ohne Ablaufzeit), temporäre Sperren, die zu dauerhaften eskaliert
  wurden, sowie dauerhafte Sperren, die eine Stufe angefordert hat (die
  des [Honeypots](honeypot.md) und der
  [Scanner-Probes](scanner-probes.md)). Eine von einer Stufe angeforderte
  Sperre mit Ablaufzeit wird nicht übertragen: Sie würde zu ständiger
  Fluktuation auf der Edge-Liste führen und könnte manuelle Sperren über
  die Obergrenze hinausdrängen.
- **Temporäre Sperren bleiben in der Anwendung.** Die Firewall fordert
  diese Besucher mit einer Challenge heraus, und das Lösen des CAPTCHAs
  hebt die Sperre auf – was ein am Edge abgewiesener Client niemals
  tun könnte.
- **Manuelle Sperren zuerst, dann die neuesten, bis zu einer Obergrenze**
  (`maxEntries`, 1.000), sodass automatische Sperren niemals den Platz
  einer manuellen Sperre einnehmen. Ältere Sperren jenseits der
  Obergrenze verbleiben bei der Firewall, die sie weiterhin abweist.
  Halten Sie die Obergrenze innerhalb des Limits des Anbieters (siehe den
  jeweiligen [Anbieter](#providers)).

`DesiredBlocklist.pushes(rule)` ist genau diese Prüfung für eine einzelne
gespeicherte Regel.

## Was niemals übertragen wird {#what-is-never-pushed}

Ein Eintrag wird niemals übertragen, wenn er eine Adresse teilt mit:

- einem Bereich für besondere Zwecke: privat, Loopback, Link-Local,
  CGNAT, Dokumentation, Benchmarking, Multicast sowie reservierte Bereiche;
- `neverBlock`: Adressen und Bereiche, die Sie angeben, wie etwa die
  eigenen Adressen des Servers, seiner Load Balancer und des Büros;
- `allowed`: der IP-Zulassungsliste, die Ihre `IpRule` verwendet;
- einem Crawler, den `TrustedBotRule` verifiziert hat, wenn Sie
  `isTrustedBot` übergeben.

## Wie die Synchronisation funktioniert {#how-the-sync-works}

Jeder Durchlauf liest die Liste des Anbieters, vergleicht sie mit den
Sperren, die dort stehen sollten, und wendet die Differenz an. So
verschwinden aufgehobene und abgelaufene Sperren aus der Liste, und ein
fehlgeschlagener Durchlauf, ein Ausfall beim Anbieter oder eine manuelle
Änderung wird beim nächsten Durchlauf korrigiert. Shieldon entfernt
alles, was es nicht selbst eingetragen hat; **geben Sie Shieldon daher
eine eigene Liste**, die von einer einzigen WAF-Regel blockiert wird. Ein
Anbieter, der ausgefallen ist, verlangsamt niemals eine Anfrage: Nichts
davon läuft im Anfragepfad. Ein Cloud-SDK ist nicht nötig: Die Treiber
rufen die REST-APIs der Anbieter über das globale `fetch` auf.

## Einrichtung {#setting-it-up}

Führen Sie die Synchronisation per Cron aus, zum Beispiel alle fünf
Minuten, mit derselben Konfiguration und demselben Regel-Store wie Ihr
Server:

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

- Die Einstellungsschlüssel der anderen Anbieter folgen demselben Muster,
  `aws_*`, `google_*` und `azure_*`, und sind unter
  [Anbieter](#providers) aufgeführt. Ein Anbieter, dessen Einstellungen
  alle leer sind, wird stillschweigend weggelassen; einer, der gesetzt,
  aber fehlerhaft oder unvollständig ist, wird weggelassen und gemeldet
  (auf die Standardfehlerausgabe oder an das dritte Argument von
  `fromSettings()`, einen `report`-Callback), unter Nennung der
  fehlerhaften Einstellung, und die anderen synchronisieren weiterhin.
- Führen Sie sie zuerst mit `--dry-run` aus: Das prüft die Zugangsdaten
  und die Berechtigungen und zeigt, was eine Synchronisation ändern
  würde, ohne etwas zu ändern.
- `run()` wird niemals abgelehnt: Das Ergebnis jedes Anbieters gibt an,
  was sich geändert hat, und im Fehlerfall warum, mit geschwärzten
  Zugangsdaten.
- Führen Sie pro Liste immer nur eine Synchronisation gleichzeitig aus:
  von einem Server aus oder unter einer eigenen Sperre (Lock).
- `SyncEdge` führt die Synchronisation aus und hält in einem
  `EdgeStateRepository` (`SqlEdgeStateRepository`) fest, was jeder
  Durchlauf getan hat, etwa für ein eigenes Dashboard. `KeepOffEdge` fügt
  Adressen der Laufzeiteinstellung `edge.never_block` hinzu, sodass die
  nächste Synchronisation sie entfernt.
- Übergeben Sie `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` an
  `EdgeSafety`, um auch die Crawler, die Ihre `TrustedBotRule` verifiziert
  hat, von der Liste fernzuhalten.

## Anbieter {#providers}

Die Anbieternamen lauten `cloudflare`, `aws`, `google` und `azure`. Jeder
Abschnitt beschreibt die Einrichtung mit den geringsten Berechtigungen,
die Einstellungen und die Limits, innerhalb derer `maxEntries` bleiben
muss.

### Cloudflare {#cloudflare}

Eine **IP-Liste** auf Kontoebene, die von einer **benutzerdefinierten
WAF-Regel** in jeder Zone verwendet wird, die die Clients verwerfen soll.

1. Legen Sie im Konto eine benutzerdefinierte Liste vom Typ IP an (Manage
   Account > Configurations > Lists), zum Beispiel `shieldon_bans`.
   Verwenden Sie sie für nichts anderes: Die Synchronisation entfernt
   alles, was sie nicht selbst eingetragen hat.
2. Fügen Sie der Zone eine benutzerdefinierte WAF-Regel hinzu, mit dem
   Ausdruck `ip.src in $shieldon_bans` und der Aktion Block
   ([Listen in Ausdrücken verwenden](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. Erstellen Sie für dieses Konto ein API-Token mit der einzigen
   Berechtigung **Account Filter Lists Edit**
   ([Berechtigungen der Items-Endpunkte](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. Setzen Sie `cloudflare_api_token`, `cloudflare_account_id` und
   `cloudflare_list_id` (je 32 Hexadezimalzeichen für die IDs; die
   Listen-ID steht in der URL der Liste im Dashboard oder kommt aus
   `GET /accounts/{account_id}/rules/lists`).

Limits ([benutzerdefinierte Listen](https://developers.cloudflare.com/waf/tools/lists/custom-lists/),
[Verfügbarkeit](https://developers.cloudflare.com/waf/tools/lists/#availability),
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- Eine IP-Liste nimmt IPv4-Adressen und -Bereiche von /8 bis /32 sowie
  IPv6-Adressen und -Bereiche von /12 bis /128 auf; breitere werden
  abgewiesen.
- Listeneinträge über alle benutzerdefinierten Listen hinweg: 10.000 bei
  Free, Pro und Business, 500.000 bei Enterprise; eine benutzerdefinierte
  Liste bei Free. Setzen Sie `maxEntries` unter das Limit Ihres Tarifs
  abzüglich dessen, was andere Listen belegen.
- Höchstens 1.000.000 Eintragsänderungen und höchstens 30.000
  API-Anfragen, die Einträge ändern, innerhalb von 12 Stunden. Jeder
  Batch ist eine Anfrage, also halten Sie die Batch-Größe hoch: Mit dem
  Standardwert von 1000 und einem Durchlauf alle fünf Minuten ist keines
  der beiden Limits auch nur annähernd erreicht.
- Cloudflare dokumentiert keine Höchstzahl an Einträgen pro Anfrage; die
  Batch-Größe (`batchSize` von `CloudflareIpList`, standardmäßig 1000,
  höchstens 10.000) ist eine eigene Wahl des Treibers.

### AWS WAF {#aws-waf}

Zwei **IP-Sets**, eines `IPV4` und eines `IPV6` (ein IP-Set enthält nur
eine Adressversion), die jeweils über eine IP-Set-Referenzanweisung in
einer Block-Regel der Web-ACL referenziert werden. Ein Treiber pflegt
beide; geben Sie ihm nur ein Set, werden die Sperren der anderen Version
als nicht unterstützt weggelassen.

1. Legen Sie die IP-Sets in der Region der Web-ACL an (für CloudFront mit
   Scope `CLOUDFRONT` in `us-east-1`), zum Beispiel `shieldon-v4` (IPv4)
   und `shieldon-v6` (IPv6), leer. Verwenden Sie sie für nichts anderes.
2. Fügen Sie der Web-ACL eine Regel hinzu: „IP set“-Match auf jedes Set,
   Aktion Block (oder eine Regel mit einer OR-Anweisung über beide).
3. Erstellen Sie für die Synchronisation eine IAM-Identität mit
   ausschließlich dieser Richtlinie (die beiden ARNs stehen auf der Seite
   des jeweiligen IP-Sets):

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

   Mit `aws_scope` `CLOUDFRONT` sind die Sets global, ihre ARNs lauten
   dann `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([Aktionen, Ressourcen und Bedingungsschlüssel für AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. Setzen Sie `aws_access_key_id`, `aws_secret_access_key`, `aws_region`,
   `aws_ipv4_set_name` mit `aws_ipv4_set_id`, `aws_ipv6_set_name` mit
   `aws_ipv6_set_id` sowie `aws_scope` (`REGIONAL`, der Standard, oder
   `CLOUDFRONT`). Bei temporären Zugangsdaten zusätzlich
   `aws_session_token`; diese laufen ab, daher muss das, was die
   Synchronisation ausführt, sie erneuern.

Die kommerziellen und die GovCloud-Regionen (`us-gov-*`) werden
unterstützt ([AWS-WAF-Endpunkte](https://docs.aws.amazon.com/general/latest/gr/waf.html));
China-Regionen (`cn-*`) und isolierte Regionen (`*-iso*-*`) werden als
Fehler der Einstellung `aws_region` abgewiesen. Adressen werden in
CIDR-Notation übertragen (`192.0.2.44/32`).

Limits ([AWS-WAF-Kontingente](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10.000 Adressen in CIDR-Notation pro IP-Set (fest; der Treiber weigert
sich, mehr zu schreiben, also halten Sie `maxEntries` innerhalb von 10.000
pro Version); standardmäßig 100 IP-Sets pro Konto und Region; ein Aufruf
pro Sekunde für eine Update-Aktion und fünf pro Sekunde für eine
Get-Aktion, pro Konto und Region, was ein Durchlauf mit der Batch-Größe
von 10.000 (Standard und Maximum) bei Weitem einhält.

### Google Cloud Armor {#google-cloud-armor}

Eine Regel einer Cloud-Armor-Sicherheitsrichtlinie fasst nur zehn Bereiche
([Kontingente](https://docs.cloud.google.com/armor/quotas)), daher gehen
die Sperren in Network-Security-**Adressgruppen**, die von einer einzigen
Deny-Regel referenziert werden. Eine Gruppe ist IPv4 oder IPv6, beim
Anlegen festgelegt, ebenso wie ihre Kapazität
([Überblick](https://docs.cloud.google.com/armor/docs/address-groups-overview)),
daher pflegt der Treiber zwei, eine pro Version (jede kann weggelassen
werden). Adressgruppen erfordern **Cloud Armor Enterprise** und
funktionieren nur mit globalen Backend-Sicherheitsrichtlinien. Der
Treiber meldet sich mit dem Schlüssel des Dienstkontos über `node:crypto`
an.

Einrichtung ([Adressgruppen konfigurieren](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. Aktivieren Sie die Network Security API (`networksecurity.googleapis.com`).
2. Legen Sie die Gruppen an, zum Beispiel:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. Fügen Sie der Backend-Sicherheitsrichtlinie eine Deny-Regel hinzu, mit
   dem Ausdruck
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. Erstellen Sie ein Dienstkonto und einen JSON-Schlüssel dafür und weisen
   Sie ihm im Projekt eine benutzerdefinierte Rolle zu, die nur
   `networksecurity.addressGroups.get`,
   `networksecurity.addressGroups.update` und
   `networksecurity.operations.get` enthält (die Berechtigungen, die die
   Referenzen zu
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get),
   [addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   und [removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems)
   nennen, sowie das Lesen der Operationen, die sie starten). Die
   vordefinierte Rolle Compute Network Admin funktioniert ebenfalls,
   gewährt aber deutlich mehr.
5. Setzen Sie `google_credentials` (den JSON-Schlüssel selbst oder den
   Pfad der Datei, die ihn enthält, nur für die Synchronisation lesbar),
   `google_ipv4_group` und/oder `google_ipv6_group` sowie optional
   `google_project_id` (standardmäßig die `project_id` des Schlüssels) und
   `google_location` (`global`).

Limits ([Kontingente](https://docs.cloud.google.com/armor/quotas)): Eine
Gruppe fasst bis zu der beim Anlegen festgelegten Kapazität, höchstens
150.000 IPv4- oder 50.000 IPv6-Bereiche; ein Aufruf ändert höchstens
50.000 IPv4- oder 20.000 IPv6-Bereiche, daher beträgt die Batch-Größe
(standardmäßig 1000) höchstens 20.000. Die Kapazität aller
projektbezogenen Gruppen zählt außerdem gegen ein Kontingent pro Projekt
und pro Organisation, ein IPv6-Bereich dreifach. Halten Sie `maxEntries`
innerhalb der Kapazität der Gruppen; darüber hinaus lehnt Google die
Änderung ab, und das Ergebnis meldet dies.

### Azure WAF {#azure-waf}

Benutzerdefinierte Regeln mit einer `IPMatch`-Bedingung in einer
WAF-Richtlinie für **Front Door** oder **Application Gateway**. Der
Treiber verwaltet die Regeln namens `{prefix}1`, `{prefix}2`, ...
(standardmäßig `ShieldonBans1`, ...) mit den Prioritäten ab
`azure_first_priority` aufwärts (standardmäßig 90 bis 99) und lässt jede
andere Regel und Einstellung der Richtlinie so, wie er sie vorfindet.
Eine Regel fasst höchstens 600 Bereiche, daher werden die Sperren auf so
viele Regeln verteilt wie nötig, bis zu `azure_max_rules` (standardmäßig
10).

1. Legen Sie die WAF-Richtlinie an (oder wählen Sie sie aus), die dem
   Front-Door-Endpunkt oder dem Application Gateway zugeordnet ist. Halten
   Sie die Prioritäten `azure_first_priority` bis
   `azure_first_priority + azure_max_rules - 1` frei: Die
   Synchronisation verweigert die Ausführung, solange eine andere Regel
   eine davon belegt.
2. Registrieren Sie eine App in Entra ID, erstellen Sie dafür ein
   Client-Secret und weisen Sie ihrem Dienstprinzipal, nur auf der
   Richtlinie, eine benutzerdefinierte Rolle zu mit:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     und `/write`;
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     und `/write`
     ([Netzwerkberechtigungen](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. Setzen Sie `azure_tenant_id`, `azure_client_id`, `azure_client_secret`,
   `azure_subscription_id`, `azure_resource_group`, `azure_policy_name`,
   `azure_policy_type` (`front_door`, der Standard, oder
   `application_gateway`) sowie optional `azure_rule_prefix`,
   `azure_first_priority`, `azure_max_rules`, `azure_values_per_rule`,
   `azure_match_variable` und `azure_ipv6` (siehe unten).

Die Adresse, die eine Regel vergleicht:

- Front Door kennt `SocketAddr`, die Adresse, die sich mit Front Door
  verbunden hat, und `RemoteAddr`, die ursprüngliche Client-Adresse,
  meist aus `X-Forwarded-For`, das der Client selbst schreiben kann
  ([IP-Beschränkungsregeln](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  Der Treiber verwendet standardmäßig `SocketAddr`, die ein gesperrter
  Client nicht ändern kann. `azure_match_variable` muss zu dem Header
  passen, aus dem Shieldon die Client-IP liest: Bei `SocketAddr` lesen Sie
  `X-Azure-SocketIP`, niemals `X-Azure-ClientIP`, sonst sperrt Shieldon
  eine Adresse, die der Client geschrieben hat, während die Edge-Regel
  eine andere vergleicht. `TrustedEdge.Azure` liest `X-Azure-SocketIP`.
  Setzen Sie `RemoteAddr` nur, wenn ein vertrauenswürdiger Proxy vor
  Front Door sitzt und Shieldon die Adresse liest, die dieser weiterleitet.
- Regeln von Application Gateway vergleichen `RemoteAddr`, die Adresse der
  Verbindung, und sein `IPMatch` nimmt nur IPv4 an
  ([benutzerdefinierte Regeln](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview));
  IPv6-Sperren werden als nicht unterstützt weggelassen.
- Die Front-Door-Referenzen sagen nicht, ob `IPMatch` IPv6 annimmt, daher
  werden IPv6-Sperren auch dort weggelassen, sofern `azure_ipv6` nicht
  gesetzt ist; probieren Sie es an Ihrer Richtlinie aus, bevor Sie es
  setzen, denn ein abgewiesener Schreibvorgang stoppt auch die
  IPv4-Sperren.

Limits ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits),
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 benutzerdefinierte Regeln pro Richtlinie bei beiden, geteilt mit Ihren
eigenen Regeln; 600 IP-Bereiche pro benutzerdefinierter Regel (Front Door
classic) bzw. pro Match-Bedingung (Front Door Standard und Premium); 540
IP-Bereiche pro Match-Bedingung bei Application Gateway, 600 mit CRS 3.2
oder DRS. `azure_values_per_rule` beträgt standardmäßig 600 bei Front Door
und 540 bei Application Gateway (höchstens 600), und die Prioritäten bei
Application Gateway reichen von 1 bis 100. Der Treiber weigert sich, mehr
als `azure_max_rules × azure_values_per_rule` Einträge zu schreiben
(standardmäßig 6.000 bzw. 5.400); halten Sie `maxEntries` innerhalb
dieses Werts.

## Die echte Client-IP hinter einem Edge {#the-real-client-ip-behind-an-edge}

Hinter einem Edge kommt die Verbindung vom Edge: Jede Sperre würde die
Adresse des Edge treffen. Erstellen Sie die Besucher mit
`VisitorFactory.forEdge(edge, { proxies: [...] })` und übergeben Sie dies
der Middleware als `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

Shieldon liest den Client dann aus dem Header des Edge, und zwar nur,
wenn die Verbindung aus den veröffentlichten Bereichen des Edge (oder den
von Ihnen angegebenen `proxies`) kommt, und geht `X-Forwarded-For` von
rechts durch. Immer nur ein Edge auf einmal: Die Edges senden
unterschiedliche Header.

| Edge                     | Header                                                        | Vertrauenswürdige Bereiche                                             | Quellen                                                                                                                                                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                            | Die IP-Bereiche von Cloudflare                                         | [HTTP-Header](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [IP-List-API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                                |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                             | Die origin-seitigen Server von CloudFront (`CLOUDFRONT_ORIGIN_FACING`) | [Verhalten bei Custom Origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html), [Syntax von ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                       |
| `TrustedEdge.Google`     | `X-Forwarded-For`, ohne die eigene Adresse des Load Balancers | `130.211.0.0/22`, `35.191.0.0/16`, `2600:2d00:1:1::/64`                | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                                          |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                            | Das Service-Tag `AzureFrontDoor.Backend`                               | [Front-Door-Header](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol), [Origin-Sicherheit](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security), [Download der Service-Tags](https://www.microsoft.com/download/details.aspx?id=56519) |

- Der Load Balancer von Google hängt `client, load-balancer` an
  `X-Forwarded-For` an, daher überspringt die Factory nach jedem Hop aus
  den Bereichen von Google einen Eintrag, und nur dann; ein eigener
  Reverse Proxy vor Node.js verschiebt den Client nicht.
- `X-Azure-SocketIP` ist die Adresse, die die `SocketAddr`-Regeln von
  Front Door vergleichen; das vom Client beschreibbare `X-Azure-ClientIP`
  wird niemals gelesen.
- Ein AWS Application Load Balancer hat keine veröffentlichten Bereiche:
  Fügen Sie seine Subnetze zu `proxies` hinzu. Hinter CloudFront und einem
  ALB vertraut die Factory beiden.
- Die Bereiche werden mit Shieldon ausgeliefert, samt ihrem
  Veröffentlichungsdatum. Google dokumentiert seine Bereiche nur im
  Fließtext, daher ändern sie sich mit einem Shieldon-Release; die von
  Cloudflare und AWS lassen sich aktualisieren (siehe unten).

Um aktuellere Bereiche als die mitgelieferten zu verwenden, rufen Sie die
Liste des Anbieters wöchentlich aus einem geplanten Job auf jedem Server
ab (oder in ein Verzeichnis, das sie gemeinsam nutzen) und laden Sie sie
beim Start des Servers:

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

Die Datei von Azure wechselt jede Woche ihren Ort; laden Sie sie daher
von Hand von `EdgeRanges.AZURE_DOWNLOAD` herunter und übergeben Sie ihren
Inhalt an `parse()`. `EdgeRanges.toArray()` und `fromArray()` halten die
Bereiche statt in Dateien in einem eigenen Store.

Dies betrifft nur Shieldons eigenen `Visitor`: Das `trust proxy` von
Express und `req.ip` bleiben unberührt, konfigurieren Sie diese also für
den Rest der Anwendung ebenfalls. Mit einem Load Balancer zwischen dem
Edge und Node.js siehe
[Betrieb auf mehreren Servern](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## Siehe auch {#see-also}

- [fail2ban](fail2ban.md): Blockieren auf einem einzelnen, direkt
  erreichbaren Server ohne Edge.
- [Konfiguration](configuration.md#run-time-settings): die
  Edge-Einrichtung als Laufzeiteinstellungen, mit versiegelten
  Zugangsdaten.
