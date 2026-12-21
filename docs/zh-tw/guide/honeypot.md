# 蜜罐陷阱

[所有文件](README.md)

掃描器會從網站的指令碼中擷取 API 端點並逐一嘗試。蜜罐陷阱刻意放一些讓它們找到：隱藏在您建置後的 JavaScript 中、外觀像是付款、訂單與帳號端點的誘餌網址，正常使用者永遠不會去請求。本頁說明誘餌被請求時會發生什麼事、哪些請求只會被拒絕而不會觸發封鎖、如何設定陷阱，以及如何讓它們持續運作。

![蜜罐陷阱：TrapGenerator 將誘餌路徑寫入 shieldon-honeypot.json；您的建置流程將提及這些路徑的誘餌程式碼放進建置後的 JavaScript；請求誘餌的掃描器會被拒絕並封鎖，而跨站的瀏覽器請求預設只會被拒絕、不會被封鎖。](../../images/honeypot.svg)

## 陷阱的作用 {#what-a-trap-does}

對陷阱發出的請求，不論使用何種 HTTP 方法，一律會被拒絕，且該位址會被封鎖 `banSeconds` 秒（86,400，即一天；設為 `null` 則為永久封鎖，並同步推送至[邊緣防火牆](edge-firewalls.md)；會過期的封鎖則只保留在應用程式中）。判定的原因為 `honeypot`，而該次封鎖會以 `honeypot_ban` 發出[警報](alerts.md)。

這個階段只負責要求封鎖：請給 `Firewall` 一個 `RequestedBans` 來儲存封鎖。若沒有提供，每次對陷阱的請求只會被拒絕，不會有其他動作。

## 不會觸發封鎖的命中 {#hits-that-do-not-ban}

有些命中只會被拒絕而不會觸發封鎖，以免有人利用蜜罐陷阱來陷害您自己的訪客：

- 不是由網站自身指令碼發出的瀏覽器請求：只有同時符合 `Sec-Fetch-Site` 為 `same-origin`（或 `none`）、`Sec-Fetch-Dest` 為 `empty`、`Sec-Fetch-Mode` 為 `cors`（或 `same-origin`），且沒有 `Sec-Purpose` 的請求才會被封鎖。其他網站上指向陷阱的 `<img>`、連往陷阱的連結，以及您的使用者所張貼的 HTML 中的 `<a ping>` 或 `<link rel=prefetch>`，都不會讓任何人遭到封鎖。完全沒有這些標頭的請求（掃描器、指令碼、命令列用戶端）會被封鎖，除非它送出了 `Sec-Purpose`（代表預先擷取或預先算繪）。

  這些標頭是用戶端自己宣稱的：每次請求都送出 `Sec-Fetch-Site: cross-site` 的掃描器就能逃過封鎖。它對陷阱的每個請求仍會被拒絕，但它的位址不會在網站其他地方被封鎖。若無論如何都要封鎖，請傳入 `banCrossSite: true`：如此一來，宣稱 `Sec-Fetch-Site: cross-site` 或 `same-site` 的請求，不論其他標頭為何都會觸發封鎖。代價正是預設行為所防範的攻擊：您的訪客開啟的任何網頁，都可以把陷阱放進 `<img>`，讓他們遭到封鎖。由於陷阱隱藏在您的指令碼中，網頁必須先讀取您的 bundle 才能找到陷阱；請參閱[封鎖為其他網站發出的請求](cross-site-bans.md)。

- 內部位址（loopback、私有網段、CGNAT）。在 `VisitorFactory` 不信任的代理伺服器後方，每個用戶端看起來都是該代理伺服器；封鎖它就等於封鎖所有人。請先設定信任您的代理伺服器（請參閱[安裝指南](installation.md#behind-a-cdn-or-a-load-balancer)）。

## 設定步驟 {#setting-it-up}

1. 建立一次陷阱檔案，並將它與應用程式一起保存（提交至版控，或寫在伺服器上並在每次部署時保留）：

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   這會寫入諸如 `/api/v2/orders/8507519/refund` 或 `/api/internal/invoices/9447806/pdf` 的路徑，格式與 PHP 套件的 `shieldon-honeypot.json` 相同。傳入 `allowed: (path) => boolean` 給 `generate()`，即可排除應用程式路由會回應的路徑。

2. 將 `HoneypotRule` 放進檢查管線，位於 IP 規則與已儲存的規則下方，並給 `Firewall` 一個 `RequestedBans`：

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. 將陷阱放進建置後的指令碼中，也就是掃描器尋找端點的地方。`(await traps.load())?.traps` 會列出所有陷阱（檔案不存在或無法使用時為 `null`）；每個 `Trap` 都有一個 `path`，以及一個讀起來像端點名稱的 `name`（`ordersRefund`）。請將它們寫入一個前端為了副作用而匯入的模組，讓 bundler 保留它：

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   這段程式碼永遠不會被呼叫：它不執行任何動作，也不發出任何請求。

4. 部署，並讓每個請求不論使用何種方法都經過防火牆：陷阱不會對應到您的任何路由，因此中介軟體必須在路由器回應 404 之前執行。

## 管理陷阱 {#managing-the-traps}

`await traps.problem()` 會說明陷阱檔案無法使用的原因，或傳回 `null`；`await traps.exists()` 則回報檔案是否存在。若要輪替陷阱，請寫入新檔案、重新建置前端，並將兩者一起部署。這個階段會在下一個請求時讀取新建或修改過的陷阱檔案（每個請求執行一次 `stat()`，檔案有變動時再解析一次）。沒有陷阱檔案時，這個階段會放行所有人。

這個檔案是純 JSON，所以您也可以手動編輯其中的路徑；每個路徑必須由 2 到 12 個區段組成，區段只能包含字母、數字、`.`、`_`、`~` 與 `-`。請求會以小寫比對，因此 `/API/V2/...` 就是陷阱 `/api/v2/...`。

## 在順序中的位置 {#where-it-sits-in-the-order}

請將 `HoneypotRule` 放在 IP 規則、已儲存的規則與受信任爬蟲的下方（否則[順序檢查](rule-components.md#the-order-check)會發出警告）：如此一來，允許的位址以及會算繪指令碼、可能跟隨其中 URL 的受信任爬蟲，就會略過它。

若某個用戶端宣稱使用爬蟲的 User-Agent，但受信任爬蟲階段無法驗證（查詢預算已用完，或 DNS 查詢失敗），在您傳入 `crawlers` 時，它最多只會被封鎖 10 分鐘；若沒有傳入，或上方沒有會拒絕冒充者的受信任爬蟲階段，就不會有任何機制檢查這項宣稱，它會像其他人一樣被封鎖。已經處於暫時封鎖中的訪客請求陷阱時，會像造訪任何頁面一樣看到驗證挑戰頁面：陷阱的封鎖排在暫時封鎖之後。在讓您自己的監控服務與資安掃描器造訪網站之前，請先將它們加入允許名單。

## 延伸閱讀 {#see-also}

- [掃描器探測](scanner-probes.md)：另一個會因為訪客不會請求的 URL 而封鎖的階段。
- [封鎖為其他網站發出的請求](cross-site-bans.md)。
