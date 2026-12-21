# 運作原理

[所有文件](README.md)

本頁說明 Shieldon 如何處理一筆請求：包括所使用的專有名詞、防禦層級、每筆請求都會經過的檢查管線（inspection pipeline）、可能做出的判定結果、做出判定的規則與過濾器，以及隨之而來的封鎖。從這裡連結出去的各個頁面會完整介紹每一個部分。

## 專有名詞 {#terms}

| 名詞                                  | 意義                                                                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 階段（Stage）                         | 檢查管線中的一個步驟：可以是規則或過濾器。                                                                                                                                                                               |
| 規則（Rule）                          | 根據請求的外觀特徵（位址、User-Agent、標頭、路徑）做出判定的階段。                                                                                                                                                       |
| 過濾器（Filter）                      | 根據用戶端一段時間內的行為表現（請求計數）做出判定的階段。                                                                                                                                                               |
| 元件（Component）                     | 由資料建立、不需撰寫程式碼的階段；詳見[規則元件](rule-components.md)。                                                                                                                                                   |
| 判定（Verdict）                       | 階段做出的決定：允許（allow）、拒絕（deny）、驗證挑戰（challenge）或排隊等候（queue）。                                                                                                                                  |
| 遭攔截（Blocked）                     | 獲得「允許」以外任何判定的請求。                                                                                                                                                                                         |
| 受信任爬蟲（Trusted crawler）         | 透過 DNS 驗證確認身分的搜尋引擎爬蟲（Google、Bing 等）。                                                                                                                                                                 |
| 暫時封鎖（Temporary ban）             | 當某個階段（通常是過濾器）對訪客發出驗證挑戰時開始的封鎖；會在一段時間後結束，或於訪客通過驗證碼時解除。                                                                                                                 |
| 永久封鎖（Permanent ban）             | 不會自行結束、也無法透過驗證碼解除的封鎖：包括升級封鎖（escalated ban）、未設定到期時間的手動封鎖，或由階段要求且未設定到期時間的封鎖。這些封鎖以及設有到期時間的手動封鎖，都可以推送至[邊緣防火牆](edge-firewalls.md)。 |
| 手動封鎖（Manual ban）                | 由管理者建立的封鎖（`BanIp`），可設定或不設定到期時間。無法透過驗證碼解除。                                                                                                                                              |
| 階段要求的封鎖（Stage-requested ban） | 階段在拒絕請求時要求施加的封鎖，例如蜜罐陷阱（honeypot）的封鎖：預設為期一天，或不設到期時間。                                                                                                                           |

## 防禦層級 {#layers}

![Shieldon 的防禦層級：請求先經過邊緣封鎖名單（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF）丟棄已被封鎖的用戶端，接著通過選用的伺服器層 fail2ban，然後進入您的 JavaScript / TypeScript（Node.js）應用程式的防火牆中介軟體與檢查管線，回傳允許、拒絕 403、驗證挑戰（驗證碼）或排隊 503；會過期的封鎖保留在應用程式中，而永久封鎖（透過升級機制觸發，預設關閉）與手動封鎖則會推送至邊緣防火牆並寫入日誌供 fail2ban 讀取。](../../images/layers.svg)

Shieldon 採用多層式防禦。由外而內，一筆請求會依序經過：

- **邊緣層（Edge）。** 位於伺服器前方的 Cloudflare、AWS WAF、Google Cloud Armor 或 Azure WAF。永久封鎖可以推送至此處，讓遭封鎖的用戶端在消耗任何伺服器資源之前就被丟棄。位於邊緣服務後方時，Shieldon 會從邊緣服務的標頭讀取用戶端的真實位址。詳見[邊緣防火牆](edge-firewalls.md)。
- **伺服器層（Server）**（選用）。位於邊緣層與應用程式之間的 fail2ban。Shieldon 絕不會更動伺服器本身的防火牆，但您可以用幾行自己的程式碼，把每一筆永久封鎖寫入 fail2ban 讀取的日誌，讓伺服器的防火牆在 Node.js 執行之前就把該用戶端擋掉。這種方式適合訪客直接連線的單一伺服器；位於邊緣服務後方時，伺服器只會看到邊緣服務的位址。詳見 [fail2ban](fail2ban.md)。
- **應用程式層（Application）。** Shieldon 運作於您的程式碼前方。它的規則根據請求的外觀判斷，過濾器則根據用戶端的行為判斷；可疑的用戶端會收到驗證碼與暫時封鎖，而持續不停的用戶端則可以被永久封鎖。

## 檢查管線 {#the-inspection-pipeline}

![請求在檢查管線中的流動方式：各階段依序執行，首先是 IP 規則與已儲存的規則，接著是受信任爬蟲、蜜罐陷阱、掃描器探測與其他規則，最後是過濾器；第一個回傳判定的階段決定結果；允許會讓請求通往應用程式，拒絕會回應 403，驗證挑戰會顯示驗證碼並開始暫時封鎖，排隊則會回應 503；沒有任何階段做出判定的請求則予以允許。](../../images/pipeline.svg)

每一筆請求都會由 `VisitorFactory` 轉換成一個 `Visitor`（包含 IP、User-Agent、標頭、工作階段、HTTP 方法、路徑）。`Firewall` 會讓它通過 `InspectionPipeline`，也就是依序執行您提供的各個階段。第一個回傳判定的階段即決定結果；通過所有階段的訪客則予以放行。

Shieldon 提供的預設順序（`BuiltinStages.CLASSES`，與 PHP 套件預設設定的順序相同）：

| 階段                 | 判定依據                                                            |
| -------------------- | ------------------------------------------------------------------- |
| `IpRule`             | IP 允許名單與拒絕名單。                                             |
| `RuleListRule`       | 儲存在規則儲存區中的允許與封鎖。                                    |
| `TrustedBotRule`     | 受信任爬蟲：經 DNS 驗證的搜尋引擎。                                 |
| `HoneypotRule`       | 對[誘餌網址](honeypot.md)的請求。                                   |
| `ProbeRule`          | [弱點掃描器](scanner-probes.md)常嘗試的路徑。                       |
| `UserAgentRule`      | User-Agent。                                                        |
| `HeaderRule`         | 請求的標頭。                                                        |
| `RdnsRule`           | 用戶端的反向 DNS 名稱。                                             |
| `FrequencyFilter`    | 用戶端發送的請求次數。                                              |
| `CookieFilter`       | 用戶端是否執行了 [JavaScript Cookie](javascript-cookie.md) 指令碼。 |
| `RefererFilter`      | 缺少 `Referer` 的請求。                                             |
| `MultiSessionFilter` | 每個用戶端的工作階段數量。                                          |
| `SessionLimitFilter` | 同時在線的訪客數。                                                  |

只放入您需要的階段：沒有放入的階段完全不會消耗資源。請將規則放在過濾器之前：被允許的 IP 或受信任爬蟲會略過其規則之後的所有階段。`OrderJudge` 會檢查一個順序並指出其中的問題（過濾器排在允許名單之前、開啟暫時封鎖卻沒有放入已儲存的規則……）；詳見[規則元件](rule-components.md#the-order-check)。沒有任何階段做出判定的請求會得到 `Verdict.undecided()`，也就是允許：請用 `isAllowed()` 或判定的 `action` 來檢查判定結果，絕對不要拿它與 `Verdict.allow()` 比較。

## 判定結果 {#verdicts}

| 判定      | 訪客從中介軟體收到的回應                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| allow     | 您的應用程式。                                                                                                  |
| deny      | 403 拒絕頁面。                                                                                                  |
| challenge | 附有[驗證碼](captcha.md)的 403 頁面。通過驗證後會解除訪客的暫時封鎖、重新開始計數，並將訪客導回原本要求的頁面。 |
| queue     | 表示網站忙碌中的 503 頁面（線上人數上限）。                                                                     |

要求 JSON 的用戶端（`Accept` 的第一個類型為 JSON）則會收到 `{"message", "action"}`，若封鎖有結束時間，會附上 `retry_after` 與 `Retry-After` 標頭，若在排隊則附上 `position`。403 頁面也會刻意送出 `Retry-After`：暫時封鎖終究會結束，而這正是用戶端早已用來判斷「稍後再來」的標頭。

內部原因代碼（例如 `minutely_limit`）預設不會顯示，除非您傳入 `showReason: true` 給中介軟體：這對客服支援很有用，但也會讓爬蟲知道自己觸發了哪一項限制。判定的細節（detail）則永遠不會顯示。頁面上的文字可以翻譯；詳見[組態設定](configuration.md#pages-and-translations)。

## 規則 {#rules}

**規則**根據請求的外觀做出判定：

- `IpRule`：IPv4 與 IPv6 位址及 CIDR 範圍。允許名單優先；`denyAll` 會拒絕所有未被允許的對象。
- `RuleListRule`：規則儲存區中的允許與封鎖（手動允許與封鎖、暫時封鎖、階段要求的封鎖），以及升級封鎖。
- `TrustedBotRule`：Google、Bing、Yahoo、Yandex、Facebook 與 Twitter，以及您自行加入的任何爬蟲，透過反向與正向 DNS 驗證。受信任爬蟲會被允許；冒用其 User-Agent 的冒充者則會被拒絕。每一次的驗證結果會依位址記住，而新位址的驗證受到每個用戶端與總體的查詢額度限制（`lookupsPerClient`、`lookupsTotal`），因此大量偽造的爬蟲也無法讓解析器忙個不停。
- `HoneypotRule`：封鎖請求誘餌網址的用戶端；詳見[蜜罐陷阱](honeypot.md)。
- `ProbeRule`：拒絕弱點掃描器常嘗試的路徑，例如 `/.env` 或 `/wp-login.php`，並封鎖持續嘗試的用戶端；詳見[掃描器探測](scanner-probes.md)。
- `UserAgentRule`：要拒絕的 User-Agent 片段，也可選擇拒絕空白的 User-Agent。
- `HeaderRule`：要拒絕的標頭值，以及每個瀏覽器都會送出、請求必須具備的標頭。
- `RdnsRule`：拒絕您所列網域底下的主機名稱，也可選擇拒絕沒有主機名稱、或主機名稱無法正向解析回原位址的用戶端。它會在每一筆請求時查詢 DNS（依位址快取），且沒有查詢額度限制，因此請只在有其他機制限制查詢量的環境下使用，例如 CDN 或代理伺服器的速率限制之後。

[組態設定](configuration.md#the-stages)一頁列出了每個階段的選項。

## 過濾器 {#filters}

**過濾器**會在 `CounterStore` 中計算每個用戶端的行為，並對超過限制的用戶端發出驗證挑戰：

- `FrequencyFilter`：每秒、每分鐘、每小時與每天的請求數；沒有設定（或設為 `null`）的限制即為關閉。PHP 套件的預設值為 5、60、1,000 與 5,000。
- `CookieFilter`：由 JavaScript 設定的 Cookie；詳見 [JavaScript Cookie](javascript-cookie.md)。
- `RefererFilter`：缺少 `Referer` 的請求。
- `MultiSessionFilter`：每個用戶端的不同工作階段數量。需要搭配中介軟體的 `sessionId` 選項。
- `SessionLimitFilter`：同時在線的訪客數。超過上限的訪客不會收到驗證挑戰，而是被安排排隊（503）。訪客是依工作階段計算，因此丟棄工作階段 Cookie 的機器人每次請求都會佔用一個新名額：請將頻率過濾器放在它之前。

一個用戶端指的是一個 IPv4 位址或一個 IPv6 `/64`（`ipv6Prefix`）。所有處理請求的行程都必須共用計數器儲存區；詳見[多伺服器部署](several-servers.md)。

## 封鎖 {#bans}

- **暫時封鎖。** 若有將 `TemporaryBans` 傳給 `Firewall`，被某個階段發出驗證挑戰的訪客會被封鎖 `seconds` 秒（3,600，即一小時），並在每一筆請求都看到驗證碼，直到通過驗證或封鎖結束為止。若沒有設定，驗證挑戰只會持續到觸發它的計數時間窗結束為止。
- **升級封鎖**（預設關閉）。搭配 `Escalation` 的 `RuleListRule`，會永久封鎖持續快速送出請求的已封鎖訪客：共 `attempts`（10）筆請求，每筆與上一筆相隔不超過 `within`（5）秒；若暫停超過 `resetAfter`（1,800）秒，計數就會重新開始。已封鎖訪客的每一筆請求都會對規則儲存區寫入一次。請謹慎開啟：永久封鎖永遠不會到期，而真人也會觸發它（重新整理驗證頁面的人、每次瀏覽會送出多筆請求的單頁應用程式、共用同一個 IP 的大量使用者、會多次抓取同一連結的社群媒體爬蟲）。
- **手動封鎖**透過 `BanIp` 建立；詳見[組態設定](configuration.md#actions)。無法透過驗證碼解除。
- **階段要求的封鎖。** [蜜罐陷阱](honeypot.md)與[掃描器探測](scanner-probes.md)會要求 `Firewall` 封鎖該用戶端，預設為期一天；請傳入 `RequestedBans` 來儲存這些封鎖。[您自己的階段](extending.md#asking-for-a-ban)也可以提出要求。

封鎖是由 `RuleListRule` 讀取的：少了它，暫時封鎖雖然會被儲存，卻不會有任何作用。永久封鎖可以推送至[邊緣防火牆](edge-firewalls.md)與 [fail2ban](fail2ban.md)。

## 事件 {#events}

將 `EventDispatcher` 傳給 `Firewall` 與各個操作，即可得知它們做了什麼：防火牆會發出 `IpBanned`、`BanEscalated` 與 `VisitorBlocked`，`ResolveChallenge` 會發出 `CaptchaPassed`，以及各項[操作](configuration.md#actions)的事件。[警報通知](alerts.md)就是這些事件的監聽器，[fail2ban](fail2ban.md) 日誌也是。

## 延伸閱讀 {#see-also}

- [規則元件](rule-components.md)：順序檢查與由資料建立的階段。
- [組態設定](configuration.md)：規則、過濾器與封鎖的所有選項。
- [已知限制](known-limitations.md)。
