# 已知限制

[所有文件](README.md)

Shieldon for JavaScript 不做的事，或是做了但有所取捨、在您依賴它之前應該先了解的部分。

- **封鎖以位址為單位，計數以網段為單位。** 暫時封鎖與升級機制以單一 IP 位址為單位，而過濾器對 IPv6 用戶端則是以 `/64` 為單位計數（`ipv6Prefix`）。在自己的 `/64` 內輪換位址的用戶端，會因為計數共用而立刻再次觸發過濾器，但每個新位址都會各自獲得一筆封鎖。
- **防火牆採安全失敗（fail-closed）。** 若儲存區無法使用，經過中介軟體的請求會直接失敗（500，或 `next(error)`），而不會未經檢查就放行。
- **`node:sqlite` 是同步的。** 當某個陳述式在等待另一個行程的鎖定時，整個事件迴圈也會跟著等待；請參閱[儲存](storage.md)。多個行程時請使用 MySQL 或 PostgreSQL。
- **DNS 查詢會等待解析器。** 受信任爬蟲與 rDNS 規則會等待回應（每次嘗試最多等到 `SystemResolver` 的 `timeout`，預設為 2 秒），請求才會繼續。查詢額度與 `CachedResolver` 會限制這些等待；請將逾時設短一點，或執行本機的快取解析器。
- **沒有管理面板、REST API 或 MCP 伺服器。** 這些屬於 PHP 套件的 Laravel 整合，並未移植。但它們所使用的操作、設定、順序檢查與元件都已移植：請參閱[組態設定](configuration.md)與[規則元件](rule-components.md)。
- **元件**無法讀取查詢字串或請求本文（`Visitor` 兩者都不保存）。
- **頁面是內建的。** 中介軟體的頁面是可翻譯文字的純 HTML。若要使用您自己的頁面，請直接呼叫 `Firewall`，並自行回應判定；請參閱[中介軟體](middleware.md#answering-the-verdict-yourself)。
- **Shieldon 絕不修改伺服器本身的防火牆。** Node.js 不應以 root 身分執行，因此依設計不會動到 nftables 與 iptables。若要在 Node.js 執行之前就丟棄已封鎖的用戶端，請使用[邊緣防火牆](edge-firewalls.md)，或在訪客直接連線的單台伺服器上使用 [fail2ban](fail2ban.md)。

## 延伸閱讀 {#see-also}

- [PORTING.md](../../../PORTING.md)：每一項與 PHP 刻意不同之處。
- [CHANGELOG.md](../../../CHANGELOG.md)。
