# Shieldon for JavaScript 說明文件

本文件提供安裝、設定與執行 Shieldon for JavaScript / TypeScript（Node.js）的指南，它是 Shieldon 3.x Core 網頁應用程式防火牆的移植版本。建議先從[安裝指南](installation.md)與[運作原理](how-it-works.md)開始閱讀，其餘章節可依任何順序瀏覽。專案首頁請見 [README](../../../readmes/README.zh-tw.md)。

以下指南面向安裝及執行 Shieldon 的使用者。篇幅超過 400 行的指南會在開頭列出章節目錄。

## 快速開始 {#getting-started}

| 文件                         | 涵蓋內容                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [安裝指南](installation.md)  | 系統需求、套件安裝、資料表、中介軟體、CDN 或負載平衡器後方的用戶端位址、排程工作，以及更新 Shieldon。       |
| [運作原理](how-it-works.md)  | 專有名詞、防禦層、檢查管線、判定、規則、過濾器、封鎖與事件。                                                |
| [組態設定](configuration.md) | 各階段的選項、執行期設定、封鎖與允許的操作，以及訪客端頁面與其翻譯。                                        |
| [中介軟體](middleware.md)    | `shieldonHandler`、`shieldonMiddleware` 與 `Shield`：每一個選項、驗證表單、失敗處理，以及被放行請求的判定。 |
| [框架整合](frameworks.md)    | Express、Fastify、Koa、Hono、NestJS 與 Next.js。                                                            |

## 防護機制 {#protection}

| 文件                                           | 涵蓋內容                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| [規則元件](rule-components.md)                 | 各階段的順序與順序檢查、免寫程式碼由資料建立的元件，以及測試單筆請求。               |
| [蜜罐陷阱](honeypot.md)                        | 隱藏在您 JavaScript 中的誘餌網址，凡請求者即予以封鎖。                               |
| [掃描器探測](scanner-probes.md)                | 拒絕弱點掃描器常嘗試的路徑，並封鎖持續嘗試的來源。                                   |
| [封鎖為其他網站發出的請求](cross-site-bans.md) | 為何瀏覽器為其他網站發出的請求預設不會被封鎖，以及啟用封鎖的開關。                   |
| [JavaScript Cookie](javascript-cookie.md)      | 對不執行 JavaScript 的用戶端進行驗證挑戰，同時讓 AJAX 與 API 用戶端正常運作。        |
| [驗證碼驅動程式](captcha.md)                   | 圖形驗證碼、工作量證明、滑塊拼圖、reCAPTCHA 與 Turnstile：各自能證明什麼、成本為何。 |

## 維運管理 {#operations}

| 文件                                        | 涵蓋內容                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [儲存](storage.md)                          | SQLite、MySQL、PostgreSQL 與快取：各個儲存區、其資料表與交易。                                        |
| [警報通知](alerts.md)                       | 透過 Slack、Discord 與 Telegram 發送封鎖警報，以及防洗版保護。                                        |
| [邊緣防火牆](edge-firewalls.md)             | 將永久封鎖推送至 Cloudflare、AWS WAF、Google Cloud Armor 或 Azure WAF，以及在邊緣後方讀取用戶端位址。 |
| [搭配 fail2ban 在伺服器上封鎖](fail2ban.md) | 在訪客直接連線的單台伺服器上丟棄已封鎖的位址。                                                        |
| [多伺服器部署](several-servers.md)          | 哪些狀態存放在何處，以及每個行程與每台伺服器必須共用的項目。                                          |
| [已知限制](known-limitations.md)            | 使用前應了解的權衡取捨。                                                                              |

## 內建階段以外 {#beyond-the-built-in-stages}

| 文件                     | 涵蓋內容                                 |
| ------------------------ | ---------------------------------------- |
| [擴充功能](extending.md) | 自訂階段、驗證碼驅動程式、設定與儲存區。 |

## 供貢獻者參考 {#for-contributors}

[PORTING.md](../../../PORTING.md) 列出每個 PHP 檔案對應的 TypeScript 檔案，以及每一項與 PHP 套件刻意不同之處；[CHANGELOG.md](../../../CHANGELOG.md) 則記錄每個版本的變更。
