# 多伺服器部署

[所有文件](README.md)

不論是在單一行程或多個行程中，Shieldon 的運作方式都一樣：cluster、PM2、多個容器，或負載平衡器後方的多台伺服器皆可，前提是它們共用下列狀態。本頁列出哪些狀態存放在何處、哪些必須共用、未共用時會出現什麼問題，以及如何跨伺服器執行排程工作與信任代理伺服器。

單一行程完全不需要這些：記憶體內儲存區與 SQLite 儲存區在那種情況下即可正常運作。

## 重點摘要 {#in-short}

每個處理請求的行程都必須共用同一個規則儲存區與同一個計數器儲存區，而自架的驗證碼驅動程式在每個行程中都需要相同的密鑰。否則每個行程會各自計數，將請求分散到各行程的用戶端就能從限制底下溜過。請透過一個排程工作執行清理、警報摘要與邊緣同步，而不是在請求路徑上執行。

## 狀態存放位置 {#what-state-lives-where}

| 狀態                                                                                                                                                                                    | 存放位置                                                                       | 共用方式                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| 規則（封鎖、允許、暫時封鎖及其升級嘗試次數）                                                                                                                                            | `RuleRepository`：`SqlRuleRepository`，資料表 `shieldon_rules`                 | 資料庫                                                            |
| 日誌                                                                                                                                                                                    | `LogRepository`：`SqlLogRepository`，資料表 `shieldon_logs`                    | 資料庫                                                            |
| 執行期設定、檢查管線的順序與開關                                                                                                                                                        | `SettingsRepository`：`SqlSettingsRepository`，資料表 `shieldon_settings`      | 資料庫；若您自行快取這些設定，必須在 `SettingsUpdated` 時重新整理 |
| 邊緣同步狀態（上次執行時間、目前持有的項目）                                                                                                                                            | `EdgeStateRepository`：`SqlEdgeStateRepository`                                | 資料庫                                                            |
| 過濾器計數器（頻率、Cookie、Referer、多重工作階段）、封鎖前累計的探測次數、工作階段上限的名額池、已使用的驗證碼權杖、滑塊的失敗次數上限、驗證表單的限制、受信任爬蟲的查詢額度、警報節流 | `CounterStore`：`SqlCounterStore`，或建立在 `Cache` 之上的 `CacheCounterStore` | 資料庫，或所有行程都能存取的快取                                  |
| 受信任爬蟲與 rDNS 規則的 DNS 回應                                                                                                                                                       | `CachedResolver` 的 `Cache`                                                    | 無需共用：各行程獨立的快取頂多只是重新查詢                        |
| 驗證碼權杖                                                                                                                                                                              | 訪客的表單，以驅動程式的密鑰簽章                                               | 每個行程使用相同的密鑰                                            |
| 滑塊背景圖的縮放副本                                                                                                                                                                    | 行程本身，以及各伺服器本機磁碟上的 `cacheDirectory`                            | 無需共用：每個行程只會解碼圖片一次                                |
| 蜜罐陷阱檔案                                                                                                                                                                            | `TrapFile` 的路徑                                                              | 部署流程：每台伺服器取得相同的檔案                                |

圖形、工作量證明與滑塊驗證碼不會在工作階段中保存任何資料：它們的權杖是針對訪客的 IP 簽章，並在計數器儲存區中標記為已使用，因此只有當兩個行程擁有相同的密鑰與相同的計數器儲存區時，一個行程發出的權杖才會被另一個行程接受。滑塊的失敗次數上限同樣存放在計數器儲存區中。reCAPTCHA 與 Turnstile 則由服務供應商進行驗證。

## 必須共用的項目 {#what-must-be-shared}

- **單一規則儲存區**，供所有行程使用：所有 SQL 儲存區都位於同一個資料庫。每次部署時建立一次資料表（`SqlSchema.create()` 可重複執行）。
- **單一計數器儲存區**，供所有行程使用：同一個資料庫上的 `SqlCounterStore`（具原子性），或建立在所有行程都能存取之快取上的 `CacheCounterStore`：同一台主機上的行程可使用共用目錄中的 `FileCache`，跨主機則可使用您自行以 Redis 或 Memcached 實作的轉接器。
- **中介軟體的 `counters`。** 驗證表單的速率限制是在中介軟體自己的儲存區中計數的；除非您將共用的儲存區傳入 `counters`，否則它只是行程內的儲存區。
- 每個行程使用**相同的驗證碼密鑰**（以及上述相同的計數器儲存區）。
- **工作階段 ID。** 工作階段過濾器（`MultiSessionFilter`、`SessionLimitFilter`）依據中介軟體的 `sessionId` 所提供的工作階段 ID 計數，而不是依據工作階段中保存的內容。每個行程都必須從訪客的 Cookie 讀到相同的 ID；它們需要的是共用的計數器儲存區，而不是共用的工作階段儲存區或黏性工作階段（sticky session）。

## 未共用時會出現的問題 {#what-breaks-when-it-is-not}

- **計數器存放在各行程的記憶體中**（`InMemoryCounterStore`、`MapCache`）。每個行程各自計數。將請求分散到 N 個行程的攻擊者，可以在觸發過濾器之前送出 N 倍於上限的請求；在某個行程中已使用過的驗證碼權杖會在另一個行程中再次被接受，而且每個行程都會消耗各自的受信任爬蟲查詢額度。
- **規則存放在各行程的記憶體中**（`InMemoryRuleRepository`）。在某個行程中建立的封鎖，其他行程並不知道。
- **多個行程共用 `node:sqlite`。** 它的呼叫是同步的，因此當某個陳述式在等待另一個行程的鎖定時，整個事件迴圈也會跟著等待；請參閱[儲存](storage.md)。請使用較短的 `timeout` 與 WAL，或改用 MySQL 或 PostgreSQL。
- **每個行程使用不同的驗證碼密鑰。** 在某個行程中簽章的權杖會被另一個行程拒絕。

## 排程 {#scheduling}

對共用儲存區或服務供應商進行操作的工作，每個叢集只執行一次：在其中一台伺服器上透過 cron 執行，或在您自己的鎖定機制下執行。

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- 邊緣同步（`EdgeSync.run()`，[邊緣防火牆](edge-firewalls.md)）每五分鐘執行一次，每份清單同一時間只能有一個執行中。
- 重新整理後的邊緣 IP 網段（`EdgeRanges.write()`）是本機磁碟上的檔案：請在每台伺服器上重新整理，或將該目錄放在各伺服器共用的儲存空間上。

## 負載平衡器與邊緣服務後方的受信任代理伺服器 {#trusted-proxies-behind-a-load-balancer-and-an-edge}

用戶端的位址必須在每一次轉送後都能保留下來：

- **只有負載平衡器。** 列出它的位址或子網路：`new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`。
- **負載平衡器前方還有邊緣服務（Cloudflare、CloudFront、Google、Azure Front Door）。** 針對該邊緣服務建立訪客，並將負載平衡器的子網路列為 `proxies`：`VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`。Shieldon 便會信任該邊緣服務的 IP 網段與您的負載平衡器，並從右側開始解析 `X-Forwarded-For`，越過兩者。請參閱[邊緣防火牆](edge-firewalls.md#the-real-client-ip-behind-an-edge)。
- 請讓伺服器只能透過負載平衡器存取，否則用戶端可以直接連線，並在標頭中填入任何它想要的位址。
- 請將伺服器、負載平衡器與 NAT 閘道的位址列入邊緣同步的 `neverBlock` 與 IP 允許名單，讓它們永遠不會被推送至邊緣，也不會被封鎖。

## 延伸閱讀 {#see-also}

- [儲存](storage.md)。
- [安裝指南](installation.md)。
