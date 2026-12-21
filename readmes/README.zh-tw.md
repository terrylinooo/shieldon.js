<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <strong>繁體中文</strong> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

專為 JavaScript / TypeScript（Node.js）打造的網頁應用程式防火牆：[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core 的移植版本。

Shieldon 會在您的應用程式處理之前檢查每一筆請求。它能拒絕您不希望存取的 IP 位址與爬蟲、透過 DNS 驗證搜尋引擎身分、統計每個用戶端的瀏覽速度與異常程度，並對看似腳本程式的訪客顯示驗證碼。通過驗證的訪客可以繼續瀏覽；持續猛烈請求的腳本則可被永久封鎖，而永久封鎖還能推送至您的邊緣防火牆。

它直接在純 Node.js 中執行：提供 `node:http` 的請求監聽器與 connect / Express 中介軟體，並附上 Fastify、Koa、Hono、NestJS 與 Next.js 的整合範例。它沒有任何執行期相依套件（只使用 `node:` 內建模組），以嚴格模式的 TypeScript 撰寫並隨附型別宣告，且沿用 PHP 套件的偵測邏輯、預設值、資料格式與資料庫結構，因此 PHP 與 Node.js 應用程式可以共用同一個資料庫。

## 防禦機制

![Shieldon 防禦層架構：請求先經過邊緣封鎖名單（Cloudflare、AWS WAF、Google Cloud Armor、Azure WAF）丟棄已被封鎖的用戶端，接著是可選配、執行 fail2ban 的伺服器防禦層，再進入您 JavaScript / TypeScript（Node.js）應用程式的防火牆中介軟體與檢查管線，回傳允許、拒絕 403、驗證碼驗證或排隊 503；會過期的封鎖留在應用程式內，而永久封鎖（透過升級機制，預設關閉）與手動封鎖則會推送至邊緣並寫入日誌供 fail2ban 讀取。](../docs/images/layers.svg)

每一筆請求都會在您的應用程式內依序通過由多個階段組成的檢查管線。規則依據請求的外觀進行判斷，過濾器則依據用戶端的行為進行判斷。可疑的用戶端會收到驗證碼並被暫時封鎖；持續違規者可被永久封鎖，而永久封鎖可推送至您的邊緣防火牆，讓用戶端在抵達伺服器之前就被攔下。若是前方沒有邊緣防護的單台伺服器，則可改用 [fail2ban](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/fail2ban.html) 在伺服器自身的防火牆將其丟棄。詳情請參閱[運作原理](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/how-it-works.html)。

## 功能特色

- **[規則](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/how-it-works.html#rules)**：IP 允許與拒絕名單、已儲存的封鎖、User-Agent、標頭與反向 DNS。
- **[受信任的爬蟲](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/how-it-works.html#rules)**：透過 DNS 驗證 Google、Bing 等爬蟲；冒充者一律拒絕。
- **[行為過濾器](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/how-it-works.html#filters)**：請求頻率、JavaScript Cookie、Referer、單一用戶端的工作階段數量與線上訪客人數。
- **[驗證碼](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/captcha.html)**：無需第三方服務的圖形驗證碼、工作量證明或滑塊拼圖，亦支援 reCAPTCHA 與 Turnstile。
- **[蜜罐陷阱](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/honeypot.html)**：隱藏在您 JavaScript 中的誘餌網址，會封鎖前來請求的掃描器。
- **[掃描器探測](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/scanner-probes.html)**：拒絕 `/.env`、`/wp-login.php` 等掃描器常嘗試的路徑，並封鎖持續嘗試的掃描器。
- **[規則元件](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/rule-components.html)**：為您的檢查管線提供順序檢查，以及免寫程式碼、由資料建立的階段。
- **[邊緣防火牆](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/edge-firewalls.html)**：將永久封鎖推送至 Cloudflare、AWS WAF、Google Cloud Armor 或 Azure WAF。
- **[警報通知](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/alerts.html)**：支援 Slack、Discord 與 Telegram，並具備防洗版保護。
- **[執行期設定與操作](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/configuration.html#run-time-settings)**：封鎖、允許與解除封鎖位址，並在不重新部署的情況下調整限制。
- **[儲存](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/storage.html)**：內建 SQLite，只需在您的驅動程式上包幾行程式碼即可使用 MySQL 與 PostgreSQL，計數器也可存放在任何快取中。
- **[多伺服器部署](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/several-servers.html)**：共用儲存區、單一排程同步，不依賴各行程自身的狀態。

## 系統需求

- Node.js 22.13 或更新版本（僅支援 ESM）。
- 沒有任何執行期相依套件。
- 一個存放規則的儲存區：透過 `node:sqlite` 使用 SQLite，或透過您的驅動程式使用 MySQL、MariaDB 或 PostgreSQL；以及一個所有行程共用的計數器儲存區。

詳細內容請參閱[安裝指南](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/installation.html#requirements)。

## 快速開始

安裝套件：

```sh
npm install shieldon
```

將防火牆放在 `node:http` 伺服器前面。此處的儲存區透過 `node:sqlite` 使用 SQLite；MySQL、PostgreSQL 與快取請參閱[儲存](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/storage.html)。

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

防火牆放行的請求會進入您的監聽器。被攔下的請求會收到 403 頁面（需要驗證時會附上驗證碼）或 503 排隊頁面；若用戶端要求 JSON，則回傳 JSON。通過驗證碼的訪客會回到原本要求的頁面。

若使用 Express 或 connect，請改用中介軟體，並放在您的路由之前：

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

若位於 CDN 或負載平衡器後方，請先告知防火牆（`visitors: new VisitorFactory({ trustedProxies: [...] })` 或 `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`），否則每位訪客看起來都會是代理伺服器的位址，進而導致代理伺服器本身遭到封鎖；請參閱[安裝指南](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/installation.html#behind-a-cdn-or-a-load-balancer)。請在其中一台伺服器上排程清理工作（`PruneExpired`、`counters.prune()`）。

[安裝指南](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/installation.html)完整說明每個步驟，[框架整合](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/frameworks.html)則示範 Express、Fastify、Koa、Hono、NestJS 與 Next.js。

## 說明文件

[文件索引](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/)介紹了每份文件的內容。

- **快速開始：** [安裝指南](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/installation.html)、[運作原理](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/how-it-works.html)、[組態設定](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/configuration.html)、[中介軟體](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/middleware.html)、[框架整合](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/frameworks.html)。
- **防護機制：** [規則元件](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/rule-components.html)、[蜜罐陷阱](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/honeypot.html)、[掃描器探測](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/scanner-probes.html)、[封鎖為其他網站發出的請求](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/cross-site-bans.html)、[JavaScript Cookie](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/javascript-cookie.html)、[驗證碼驅動程式](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/captcha.html)。
- **維運管理：** [儲存](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/storage.html)、[警報通知](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/alerts.html)、[邊緣防火牆](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/edge-firewalls.html)、[搭配 fail2ban 在伺服器上封鎖](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/fail2ban.html)、[多伺服器部署](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/several-servers.html)、[已知限制](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/known-limitations.html)。
- **內建階段以外：** [擴充功能](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/extending.html)。

[PORTING.md](../PORTING.md) 列出每個 PHP 檔案對應的 TypeScript 檔案，以及每一項與 PHP 刻意不同之處。[CHANGELOG.md](../CHANGELOG.md) 則記錄每個版本的變更。

## 其他語言版本

- [PHP](https://github.com/terrylinooo/shieldon)：原始版本，提供一流的 Laravel 整合與管理面板（[說明文件](https://terrylinooo.github.io/shieldon/)）。
- [Python](https://github.com/terrylinooo/shieldon.py)。
- [Go](https://github.com/terrylinooo/shieldon.go)。

## 開發

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

說明文件網站位於 `docs/`：在該目錄執行 `npm run docs:dev` 即可啟動本機預覽，執行 `npm run docs:check -- <code>` 則可檢查翻譯。

## 作者

由 **Terry Lin** 開發 — [terryl.in](https://terryl.in) · [Blog (繁體中文)](https://terryl.in/zh-tw/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com/zh-tw/)

## 授權條款

MIT，請參閱 [LICENSE](../LICENSE)。
