<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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

若位於 CDN 或負載平衡器後方，請先告知防火牆（`visitors: new VisitorFactory({ trustedProxies: [...] })` 或 `VisitorFactory.forEdge(TrustedEdge.Cloudflare)`；使用 `Shieldon.create()` 時，則是「選擇儲存方式」中的 `trustedProxies` 鍵），否則每位訪客看起來都會是代理伺服器的位址，進而導致代理伺服器本身遭到封鎖；請參閱[安裝指南](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/installation.html#behind-a-cdn-or-a-load-balancer)。請在其中一台伺服器上排程清理工作（`PruneExpired`、`counters.prune()`）。

[安裝指南](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/installation.html)完整說明每個步驟，[框架整合](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/frameworks.html)則示範 Express、Fastify、Koa、Hono、NestJS 與 Next.js。

## 選擇儲存方式

所有資料要存放在哪裡，是由組態設定決定的，就像 PHP 套件的 `config/shieldon.php` 一樣：一個 `database` 存放所有資料表（規則、日誌、設定、邊緣狀態，以及面板的帳號、雙重驗證政策與工作階段），`counters` 存放過濾器的計數與速率限制，`panel.sessions` 則存放面板的登入狀態。`Shieldon.create()` 會依此建立每個儲存區，並連同需要它們的 Firewall 與中介軟體元件一併交還給您；沒有任何全域狀態，拿到什麼就由應用程式自行掛載。組態設定沒有涵蓋的部分，仍可像上面的範例那樣，用各自的建構式建立每個儲存區。

由套件透過 `node:sqlite` 開啟的 SQLite 檔案：

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

防火牆執行的是 `shieldon.pipeline`，也就是一個 `ArrangedPipeline`：包含設定的 `stages`、這些設定沒有列出的 Shieldon 內建階段（處於關閉狀態），以及在面板中建立的元件，其順序與開關依照面板「規則元件」頁面所儲存的內容。每筆請求都會讀取已儲存的設定（有元件開啟時，也會讀取元件資料表），只有在階段或已開啟的元件有所變更時才會重新建立階段，因此在面板中所做的變更，不論來自這個行程或同一資料庫上的其他行程，都會從下一筆請求起生效，不必重新啟動。元件同樣保存在資料庫中（由 `migrate()` 建立的 `components` 資料表，`SqlComponentRepository`）；使用 `driver: 'memory'` 時，所有資料（包括元件）都只屬於這個行程。關閉的階段永遠不會被建立。暫時封鎖的時長同樣取自已儲存的 `bans.temporary_seconds`（「設定」頁面；`firewall({ banSeconds })` 可覆寫）。若未指定 `stages`，組態設定會執行 PHP 套件的預設清單（`StageRegistry.DEFAULT`：`ip`、`rule_list`、`trusted_bots`、`honeypot`、`probes`、`user_agent`、`header`、`frequency`）。

應用程式自己的階段以其 id 放進 `stages`：可以是一個實例，或是只在該階段開啟時才會呼叫的工廠函式。具有靜態 `describe()` 的階段類別，不必建立實例就能告訴面板它的名稱、判定結果與成本：

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

同樣的物件仍然可以手動建立：由您自行建構的階段組成 `InspectionPipeline`，再放進您自己的 `Firewall`。此時面板只會描述這條管線（`panelOptions({ pipeline })`）：「規則元件」頁面的順序與開關不會作用在它身上，「系統」頁面也會對此發出警告。`panelOptions({ pipeline })` 會把設定好的 `components`、`traps` 與 `routes` 交給面板列出並試跑。

應用程式的工廠函式會收到它所要建立的設定與排列方式；面板的試跑會重用防火牆已建立的階段，而不會再次呼叫它。若在 Shieldon 內建階段的 id（`ip`、`header`……）下放入工廠函式或實例，就會取代該階段的建立方式，而面板仍會把它列為該 id 的 Shieldon 階段。

MySQL、MariaDB 或 PostgreSQL 使用應用程式自己的連線：也就是[儲存](https://terrylinooo.github.io/shieldon.js/zh-tw/guide/storage.html#sql-stores)中建立在 `mysql2` 或 `pg` 之上的 `SqlConnection` 轉接器（PostgreSQL 請用 `driver: 'pgsql'`）：

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

計數器與面板的工作階段可以放在所有行程共用的快取（例如 Redis）中，而規則仍留在資料庫裡（快取可能會把它們逐出）。任何 `Cache` 都可以使用：只要在應用程式所用的用戶端上包幾行程式碼即可。

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

位於邊緣網路或負載平衡器後方時，只要用 `trustedProxies` 為防火牆與面板一次說明即可（對應 PHP 套件的 `shieldon.trusted_proxies`）：`shieldon.visitors`，也就是 `middleware()` 與 `panelOptions()` 都會提供的那個 `VisitorFactory`，會信任該預設組合（preset）公布的 IP 範圍（`VisitorFactory.forEdge()`；若 `rangesDirectory` 中有更新過的範圍則改用它們）與 `proxies`，並從邊緣的標頭讀取用戶端位址。面板的「邊緣」頁面與「系統」頁面會顯示這個預設組合，因此永遠不會與防火牆不一致：

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

面板「邊緣防火牆」頁面所設定的邊緣防火牆（靜態設定中的 `edge.*`，或從面板儲存的設定）由 `shieldon.runEdgeSync()` 負責推送：請從排程工作執行它。它會依 `edge.drivers` 列出的驅動程式建立 `SyncEdge`（`shieldon.syncEdge()`），保留每次執行的結果供「邊緣」頁面顯示，遵守「試跑」開關（`edge.dry_run`），並在 `edge.skip_trusted_bots` 開啟時，讓受信任爬蟲階段驗證過的爬蟲不會被推送到邊緣，如「邊緣封鎖名單」頁面所示。若要使用「每次封鎖或解除封鎖後盡快同步」（`edge.sync_on_change`），請把 `shieldon.edgeSyncOnChange()` 的監聽器交給防火牆與各項操作（`BanIp`、`UnbanIp`……）所派送事件的 `EventDispatcher`：開關開啟時，它會在一連串變更發生後的幾秒內，於這個行程中執行一次同步。

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` 會把所有資料保存在這個行程中，重新啟動就會消失，也不會在行程之間共用：僅適用於測試與展示。

單台或多台伺服器：

- `sqlite` 只限一台主機：本機磁碟上的一個檔案，僅供該主機上的行程使用（不可放在網路共用磁碟上）。
- `mysql` 與 `pgsql` 由所有連線的伺服器共用：規則、封鎖、日誌、帳號，以及預設情況下的計數器與工作階段。它們的計數器（`SqlCounterStore`）以原子操作計數，因此多台伺服器上互相競爭的請求不會漏算。
- `cache` 計數器與工作階段由使用該快取的所有行程共用，但 `CacheCounterStore` 並非原子操作：同一瞬間的兩筆請求可能只算一次。在共用的 MySQL 或 PostgreSQL 資料庫上，`database` 計數器本來就是共用且精確的；快取的用途是減輕資料庫的負擔。
- `memory` 計數器或工作階段即使資料庫是共用的，也是每個行程各自獨立：每個行程各自計數，登入狀態也只在登入時所在的行程有效。

快取鍵以 `shieldon.` 開頭：兩個應用程式共用一台 Redis 時，需要各用一個資料庫（`SELECT`），或手動建立各自帶有 `prefix` 的 `CacheCounterStore` 與 `CacheSessionStore`。`migrate()` 會建立所有資料表，即使這些儲存區放在快取上，`counters` 與 `panel_sessions` 資料表也會建立（只是保持空白）。蜜罐陷阱的 `requestedBans` 不會由 `firewall()` 建立：請以 `shieldon.stores.rules` 建立後，放進它的選項中傳入。

| 鍵                                                                                             | 值                                                 | 預設值                                                |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------- |
| `database.driver`                                                                              | `memory`、`sqlite`、`mysql`、`pgsql`               | 連線的驅動程式；有 `path` 時為 `sqlite`；其他情況必填 |
| `database.path`                                                                                | SQLite 檔案                                        | `sqlite` 必填（或改給 `connection`）                  |
| `database.connection`                                                                          | 應用程式的 `SqlConnection`                         | `mysql` 與 `pgsql` 必填                               |
| `database.prefix`                                                                              | 資料表前綴                                         | `shieldon_`                                           |
| `counters.driver`                                                                              | `database`、`cache`、`memory`                      | `database`（記憶體資料庫時為 `memory`）               |
| `counters.cache`                                                                               | 應用程式的 `Cache`                                 | `cache` 必填                                          |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | 面板的選項                                         | 同 `PanelOptions`；沒有 `secretKey` 就沒有面板        |
| `panel.sessions.driver`                                                                        | `database`、`cache`、`memory`                      | 同 `counters.driver`                                  |
| `panel.sessions.cache`                                                                         | 應用程式的 `Cache`                                 | `cache` 必填                                          |
| `trustedProxies.preset`                                                                        | `cloudflare`、`aws`、`google`（或 `gcp`）、`azure` | 無：連線的位址即為用戶端位址                          |
| `trustedProxies.proxies`                                                                       | 位址與 CIDR 範圍                                   | 無                                                    |
| `trustedProxies.rangesDirectory`                                                               | `EdgeRanges.write()` 存放更新後 IP 範圍的位置      | Shieldon 隨附的 IP 範圍                               |

不需要應用程式物件的驅動程式，也可以來自環境變數：`SHIELDON_DB_DRIVER`、`SHIELDON_DB_PATH`、`SHIELDON_DB_PREFIX`、`SHIELDON_COUNTERS_DRIVER`、`SHIELDON_PANEL_SESSIONS_DRIVER`、`SHIELDON_PANEL_PATH`、`SHIELDON_PANEL_SECRET_KEY`、`SHIELDON_PANEL_SESSION_MINUTES` 與 `SHIELDON_TRUSTED_PROXY_PRESET`。組態設定中有設定的鍵優先於對應的環境變數，環境變數又優先於預設值：程式碼寫明必要的部分，其餘交給部署環境補上。資料庫的位置視為同一個鍵：當組態設定指定了驅動程式、路徑或連線時，就不會讀取 `SHIELDON_DB_DRIVER`，而 `SHIELDON_DB_PATH` 只會在組態設定指定了 `sqlite` 驅動程式卻沒給路徑時，為它提供檔案。空的環境變數或空的 `panel.secretKey` 都視為未設定。被拒絕的組態設定會指出有問題的鍵，若是環境變數造成的也會一併指出（`database.connection is required for driver mysql: ...`）；它絕不會顯示可能含有機密的值。`console.log(shieldon)` 不會顯示金鑰：檢查過的組態設定是私有的，`shieldon.drivers` 則會說明選用了哪些驅動程式。

命令列讀取的是同一份組態設定：一個包含相同鍵的 JSON 檔（`--config shieldon.json`），或單純使用環境變數。它只讀取資料庫與 `panel.sessions`（以及 `SHIELDON_DB_*` 與 `SHIELDON_PANEL_SESSIONS_DRIVER` 環境變數）：面板的金鑰與計數器屬於伺服器，因此共用的 `shieldon.json` 在沒有這些設定的 shell 上也能使用。放在命令沒有取得的快取上的工作階段會被略過；不過設定新密碼時它們仍會失效，因為每個工作階段都保存了登入時所用密碼的指紋。

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

JSON 檔無法保存連線，因此使用 MySQL 與 PostgreSQL 時，應用程式要從自己的腳本執行這個命令，由腳本提供連線：

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## 管理面板（預覽版）

本套件內含 Shieldon 3.x 的管理面板：與 PHP 套件相同的 React 前端，已建置完成並隨套件發布（不需要為它執行任何 Node 工具），由本套件在您網站的某個路徑下提供，預設為 `/shieldon`。這個預覽版提供登入頁面、面板的各個頁面與建置檔案、登入流程（先輸入密碼，再輸入驗證器 App 產生的驗證碼或復原碼）、「帳號」頁面（密碼、雙重驗證、復原碼），以及唯讀頁面：「儀表板」、「規則」、「日誌」、「稽核日誌」、「使用者」、「設定」與「系統」頁面，「邊緣防火牆」相關頁面（各供應商的設定、連線測試、已封鎖或等待推送的位址，以及邊緣網路的 IP 範圍），還有「規則元件」頁面（檢查管線及其順序的問題、請求的試跑，以及附路徑測試工具的掃描器探測）。「系統」頁面的健康檢查，是 PHP 套件 `shieldon:doctor` 中適用於本套件的項目：每個儲存區都能回應讀取（帳號、工作階段、雙重驗證政策、規則、日誌、稽核日誌與邊緣同步狀態）、計數器儲存區能夠計數、已儲存的憑證能以金鑰開啟、防火牆的檢查管線能夠建立且順序通過順序檢查；此外還會在以下情況發出警告：還沒有任何 Owner（請執行 `npx shieldon admin create`）、計數器只存在單一行程的記憶體或單一 SQLite 檔案中、`edge.dry_run` 已開啟，以及列出的邊緣防火牆尚未同步過。從面板變更規則、設定、帳號、元件與邊緣設定的功能，將在後續版本推出。

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

若使用 Express 或 connect：`app.use(shieldonPanelMiddleware(panel))`，它會把面板路徑以外的所有請求交給後續處理。請把防火牆的 `visitors`（帶有您受信任代理伺服器設定的 `VisitorFactory`）交給面板，讓兩者看到相同的用戶端位址；「邊緣」頁面會顯示由 `VisitorFactory.forEdge()` 建立的 factory 所用的預設組合（`Shieldon.panelOptions()` 會提供設定好的那一個）。

「規則元件」頁面會顯示並排列防火牆自己的檢查管線：把防火牆執行的 `ArrangedPipeline` 以 `pipeline` 交給面板（`Shieldon.panelOptions()` 就是這麼做的），它所儲存的順序與開關就會從下一筆請求起生效。頁面上的階段、元件（`ComponentRepository`：資料庫用 `SqlComponentRepository`，記憶體用 `InMemoryComponentRepository`）、蜜罐 `traps` 與 `routes` 都來自這條管線，試跑與探測測試工具也使用它們；此時面板會讀取管線的設定，所以請不要傳入面板的 `settings` 與 `staticSettings`。手動建立的 `InspectionPipeline` 在那裡只會被描述：頁面的順序與開關不會作用在它身上，「系統」頁面也會對此發出警告；請把該管線的 `components`、`traps` 與 `routes` 交給面板，讓面板列出它們，試跑時也會執行它們。

面板有自己的帳號。第一個 Owner 只能從命令列建立，絕不能透過網頁建立：

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

密碼會在不回顯的情況下詢問兩次（腳本中可改用 `--password-stdin` 從標準輸入讀取）。這個命令也會讀取「選擇儲存方式」中的組態設定（`--config shieldon.json`、`SHIELDON_DB_*` 環境變數，或 MySQL 與 PostgreSQL 所用、以 `shieldonCli()` 撰寫的應用程式自有腳本），或是一個預設匯出為面板選項、或為解析出面板選項之函式的模組：此時命令會使用其中的 `accounts`（以及 `sessions`、`hasher`）。`npx shieldon admin --help` 會列出所有工作與選項。密碼使用 PBKDF2-HMAC-SHA256，迭代 600 000 次。設定新密碼後，所有以舊密碼登入的工作階段都會結束，不論伺服器把工作階段存在哪個儲存區（包括它自己的記憶體）：每個工作階段都保存了登入時密碼雜湊的指紋，面板會在每筆請求時檢查它。

登入遵循面板的規範：錯誤的密碼依使用者名稱加位址（每分鐘 5 次）與依位址（20 次）限制頻率，錯誤的驗證碼依帳號限制（同一位址每分鐘 5 次，所有位址合計 15 分鐘內 15 次）；設定新密碼必須在同一個請求中提供目前的密碼；開啟或關閉雙重驗證，以及產生新的復原碼，都需要在最近 15 分鐘內輸入過密碼（或驗證碼）。每次登入與帳號事件都會寫入稽核日誌，並列在「稽核日誌」頁面中；`shieldon admin` 所做的每項變更（create、password、reset-2fa）也一樣，會記為命令列所做的變更：`SqlAuditStore` 把它保存在 `panel_audit` 資料表中（由 `PanelSqlSchema` 建立），`InMemoryAuditStore` 則保存在這個行程的記憶體中，保留最新的 10 000 筆。在面板的稽核日誌完成之前，`audit` 選項及其型別仍屬實驗性質：可能會在次要版本中變更。使用 `Shieldon.create()` 時，`panelOptions()` 會依組態設定提供上述每一個儲存區，以及防火牆的 `ArrangedPipeline` 與其 `visitors`，因此「邊緣」頁面會顯示 `trustedProxies` 的預設組合。
面板頁面在全部 15 種語言中講的都是本套件（應用程式的靜態設定與檢查管線、`npx shieldon` 命令、Node.js），而不是 PHP 套件的 `config/shieldon.php`、`.env` 或 `php artisan`，但有三個例外：這些文字是前端寫在元件裡而非訊息檔中，規範會在之後的階段處理。在第一個 Owner 建立之前，登入頁面的設定提示寫的是 `php artisan shieldon:admin create`（請改為執行上面的 `npx shieldon admin create`）；而「系統」頁面的備用組態路徑，以及「API 金鑰」頁面的 MCP 安裝命令（本移植版本尚未提供的頁面或狀態），寫的是 `config/shieldon.php` 與 `composer require laravel/mcp`。
[PANEL.md](../PANEL.md) 列出了這些例外。
[PANEL.md](../PANEL.md) 也說明前端如何從 PHP 儲存庫複製並建置，以及這個伺服器與 PHP 版本有哪些不同。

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

說明文件網站位於 `docs/`：在該目錄執行 `npm run docs:dev` 即可啟動本機預覽，執行 `npm run docs:check -- <code>` 則可檢查翻譯。

## 作者

由 **Terry Lin** 開發 — [terryl.in](https://terryl.in) · [Blog (繁體中文)](https://terryl.in/zh-tw/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com/zh-tw/)

## 授權條款

MIT，請參閱 [LICENSE](../LICENSE)。
