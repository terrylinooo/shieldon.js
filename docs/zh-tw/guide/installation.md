# 安裝指南

[所有文件](README.md)

本指南說明如何在 Node.js 應用程式中安裝 Shieldon：套件本身、所需的資料表、防火牆與中介軟體、位於代理伺服器後方時如何取得用戶端位址，以及排程清理。最後會附上一段檢查用的程式，並說明更新 Shieldon 之後要做的事。Express、Fastify、Koa 等其他框架的用法，請參閱[框架整合](frameworks.md)。

## 系統需求 {#requirements}

- Node.js 22.13 或更新版本。本套件僅支援 ESM，以嚴格模式的 TypeScript 撰寫，並附帶型別宣告。
- 沒有任何執行期相依套件：Shieldon 只使用 `node:` 內建模組與全域的 `fetch`。
- 一個用來存放規則、日誌與設定的儲存區：可使用透過 `node:sqlite`（內建）連線的 SQLite，或是在您原本使用的驅動程式上加幾行程式碼，改用 MySQL、MariaDB 或 PostgreSQL。詳見[儲存](storage.md)。
- 一個所有行程共用的計數器儲存區，供過濾器計數使用：可以是 SQL 儲存區，或每個行程都能存取的快取（單一主機上用 `FileCache`，跨主機則用 Redis 或 Memcached 的轉接器）。若使用行程內的儲存區，每個行程會各自計數，用戶端只要把請求分散到不同行程，就能鑽過限制。
- 圖形、工作量證明（proof-of-work）與滑塊驗證碼不需要任何額外套件（它們不依賴任何圖片函式庫即可繪製）；Google reCAPTCHA 與 Cloudflare Turnstile 則需要各自的金鑰。詳見[驗證碼驅動程式](captcha.md)。

## 安裝套件 {#install-the-package}

```sh
npm install shieldon
```

## 建立資料表 {#create-the-tables}

SQL 儲存區使用與 PHP 套件 PDO 儲存區相同的資料表，因此 PHP 與 Node 應用程式可以共用同一個資料庫。`SqlSchema` 只會建立缺少的部分，其餘不會更動，因此請在每次部署時執行它：

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

資料表前綴是 `Database` 的第二個參數（預設為 `shieldon_`）。

> **請在防火牆開始處理請求之前建立資料表。** 每一筆請求都會讀取已儲存的規則。在資料表建立之前，以及資料庫無法連線的任何時候，經過中介軟體的請求都會以錯誤結束，而不會在未經檢查的情況下放行：防火牆採取安全失敗（fail closed）的策略。

## 保護您的伺服器 {#protect-your-server}

在啟動時建立一次各個階段、儲存區與 `Firewall`，並把中介軟體放在您的應用程式前方。以下是一個使用 `node:http` 伺服器、儲存區放在 SQLite 中的範例：

<!-- test/plain-node-setup.test.ts runs this wiring. -->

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
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

防火牆放行的請求會送到您的監聽器。遭攔截的請求會收到 403 頁面（若是驗證挑戰則附上驗證碼）或 503 排隊頁面；若用戶端要求 JSON，則回傳 JSON。驗證碼表單會送出至 `/shieldon/challenge`，訪客通過驗證後會被導回原本要求的頁面。

- 使用 Express 或 connect 時，請改用 `shieldonMiddleware()`，傳入相同的選項，並放在您的路由之前；詳見[框架整合](frameworks.md)。
- [中介軟體](middleware.md)一頁列出所有選項，例如供工作階段過濾器使用的工作階段 ID、頁面的語言，以及 Content-Security-Policy 的 nonce。
- 加入您需要的階段：[蜜罐陷阱](honeypot.md)、[掃描器探測](scanner-probes.md)、受信任爬蟲，以及[運作原理](how-it-works.md)中介紹的其他規則與過濾器。依照它們應執行的順序傳給 `InspectionPipeline`。
- 讓防火牆最先執行，放在您的路由與靜態檔案之前，並套用到每一筆請求：掃描器探測與蜜罐陷阱只看得到送到它們面前的請求。

## 位於 CDN 或負載平衡器後方 {#behind-a-cdn-or-a-load-balancer}

位於 CDN 或負載平衡器後方時，連線來自代理伺服器，而不是訪客本身。在您告訴 Shieldon 之前，每位訪客的位址都會是代理伺服器的位址：所有人共用同一組計數器，只要忙碌個幾分鐘，所有人都會被要求驗證；而封鎖會落在代理伺服器上，等於封鎖了所有訪客。請在讓中介軟體面對真實流量之前完成以下設定：

- **位於邊緣服務後方**（Cloudflare、Amazon CloudFront、Google 的負載平衡器、Azure Front Door）時，請為它建立對應的訪客工廠：

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  如此一來，Shieldon 會從邊緣服務的標頭讀取用戶端位址，且只在連線來自該邊緣服務公布的 IP 網段時才採信。詳見[邊緣服務後方的真實用戶端 IP](edge-firewalls.md#the-real-client-ip-behind-an-edge)。

- **位於您自己的負載平衡器或反向代理伺服器後方**時，請列出它們的位址：`new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`。Shieldon 會從右往左讀取 `X-Forwarded-For`，略過這些位址。若前方還有邊緣服務，請參閱[多伺服器部署](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge)。

請將這個工廠以 `visitors` 選項傳給中介軟體。Shieldon 會自行讀取用戶端 IP：Express 的 `trust proxy` 以及其他框架的類似設定都不會被讀取。

## 排程清理 {#schedule-the-clean-up}

請透過 cron 或排程器，在其中一台伺服器上執行以下程式，絕對不要在處理請求時執行：

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## 檢查設定 {#check-the-setup}

用一支指令碼、以與伺服器相同的設定，送一筆虛構的請求通過防火牆，確認儲存區有回應，並看看檢查管線做出什麼判定：

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

執行這段程式會替該位址計入一筆請求，就跟真實請求一樣。

## 更新 Shieldon 之後 {#after-updating-shieldon}

執行 `npm update shieldon` 之後：

1. 執行 `new SqlSchema(db).create()`（如上所述，每次部署時都要執行），以建立新的資料表與欄位。
2. 閱讀 [CHANGELOG.md](../../../CHANGELOG.md)，了解有哪些變更。

## 延伸閱讀 {#see-also}

- [運作原理](how-it-works.md)：防火牆如何處理每一筆請求。
- [中介軟體](middleware.md)：中介軟體的所有選項。
- [組態設定](configuration.md)：每個階段的選項。
