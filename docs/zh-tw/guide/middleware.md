# 中介軟體

[所有文件](README.md)

Shieldon 只需要 Node.js。您自行建立各個階段、儲存區與 `Firewall`（見[安裝指南](installation.md)），再透過中介軟體把它們放在您的伺服器前方。本頁介紹中介軟體的三種形式、所有選項、它如何處理遭攔截的請求與驗證挑戰表單、儲存區失效時會發生什麼事，以及如何自行回應判定結果。Express、Fastify、Koa 等其他框架的用法，請參閱[框架整合](frameworks.md)。

## 三種形式 {#three-forms}

- `shieldonHandler(options, listener)` 包裝一個 `node:http` 請求監聽器。
- `shieldonMiddleware(options)` 提供相同的功能，形式為 connect / Express 中介軟體（`(req, res, next)`）。
- `new Shield(options).handle(req, res)` 是上述兩者底層呼叫的方法，適用於任何提供 Node 原生 `req` 與 `res` 的框架。若它已回應該請求，會解析為 `true`；若請求應繼續交給您的應用程式，則解析為 `false`。

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## 選項 {#options}

| 選項             | 預設值                          | 功能                                                                                                                                                                                                   |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `firewall`       | （必填）                        | 檢查每一筆請求的 `Firewall`。                                                                                                                                                                          |
| `visitors`       | `new VisitorFactory()`          | 建立 `Visitor`：設定受信任的代理伺服器，或使用 `VisitorFactory.forEdge()`。                                                                                                                            |
| `captcha`        | 無                              | 被要求驗證的訪客要解的驗證碼。請與 `resolve` 一起提供，或兩者都不提供（只提供其中一個會拋出錯誤）：若兩者都沒有，被要求驗證的訪客會看到拒絕頁面，直到封鎖結束為止。                                    |
| `resolve`        | 無                              | 一個 `ResolveChallenge`：檢查答案、解除暫時封鎖、重設計數。                                                                                                                                            |
| `challengePath`  | `'/shieldon/challenge'`         | 驗證挑戰表單送出的路徑。中介軟體會自行回應送到這裡的 POST 請求。                                                                                                                                       |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | 單一用戶端（一個 IPv4 位址，或一個 IPv6 /64；由 `ipv6Prefix` 設定位元數）在每個時間窗內可送出幾次驗證挑戰，與 PHP 套件的 `throttle:10,1` 相同；超過時回應 429 並附上 Retry-After。設為 `null` 即關閉。 |
| `counters`       | 行程內的儲存區                  | 用來計算驗證挑戰限制的 `CounterStore`。若應用程式以多個行程執行，請傳入共用的儲存區（`SqlCounterStore`……）。                                                                                           |
| `clock`          | `new SystemClock()`             | 驗證挑戰限制所使用的時鐘。                                                                                                                                                                             |
| `sessionId`      | 無                              | `(req) => string \| null`：訪客的工作階段，供工作階段過濾器使用。                                                                                                                                      |
| `locale`         | `'en'`                          | 頁面與驗證碼的語言（一個值或 `(req, res) => value`），遇到阿拉伯文、希伯來文、波斯文等語言時也會設定 `dir="rtl"`。                                                                                     |
| `nonce`          | 無                              | 頁面的 Content-Security-Policy nonce（一個值或一個函式），會加在頁面的 `<style>` 與驗證碼的指令碼上。                                                                                                  |
| `texts`          | 英文                            | 翻譯後的頁面文字，鍵名與 `PAGE_TEXTS` 相同（一個值或一個函式）。                                                                                                                                       |
| `captchaTexts`   | 英文                            | 翻譯後的驗證碼文字（`image.label`、`pow.working`……；詳見 `FormOptions`）。                                                                                                                             |
| `contactUrl`     | 無                              | 提供給認為自己被誤擋的訪客的連結：可以是 http(s) 或 mailto URL，或是一個路徑；其他任何值都會拋出錯誤。                                                                                                 |
| `showReason`     | `false`                         | 在頁面與 JSON 中顯示原因代碼（`minutely_limit`……）。                                                                                                                                                   |
| `maxBodyBytes`   | `65536`                         | 可讀取的驗證挑戰表單大小上限；超過時回應 413。                                                                                                                                                         |
| `skip`           | 無                              | `(req) => boolean`：防火牆不處理的請求，例如健康檢查。                                                                                                                                                 |
| `onError`        | 單純的 500                      | 僅限 `shieldonHandler`：防火牆或儲存區失效時的處理方式。`shieldonMiddleware` 則改為呼叫 `next(error)`。                                                                                                |

## 中介軟體做了什麼 {#what-the-middleware-does}

- **防火牆採取安全失敗（fail closed）策略。** 當儲存區失效時，請求不會在未經檢查的情況下放行：`shieldonHandler` 會回應 500（並將錯誤名稱與訊息寫入標準錯誤輸出，絕不包含任何密鑰），connect 中介軟體會把錯誤交給 `next(error)`，而 `Shield.handle()` 會在送出任何內容之前以錯誤拒絕（reject）。
- **驗證挑戰表單**會送出至 `challengePath`，並帶有一個隱藏的 `return` 欄位，記錄原本要求的頁面。任何可能離開本站的值（`//host`、通訊協定前綴、反斜線）都會改為導向 `/`，因此這個表單不會成為開放式重新導向（open redirect）。通過驗證時會以 303 導回該頁面（對 JSON 用戶端則回應 `{"passed": true, "redirect": ...}`）；答錯時會以 422 重新顯示頁面並換一個新的驗證碼；而已遭永久封鎖的訪客會直接看到拒絕頁面，驗證碼完全不會被檢查。表單內容會從請求本身讀取（`application/x-www-form-urlencoded`），若有 body parser 先執行，則從 `req.body` 讀取。
- **驗證挑戰表單有速率限制。** 每一次對 `challengePath` 的 POST 都會計入該用戶端的 `challengeLimit`（預設每分鐘 10 次，與 PHP 套件的 `throttle:10,1` 相同），不論使用哪一種驗證碼驅動程式。若沒有這項限制，自動化的解題程式可以解題、在計數重設後被放行，然後再來一次；而 reCAPTCHA 與 Turnstile 驅動程式每收到一次送出就會呼叫一次 Google 或 Cloudflare。超過限制的用戶端會收到 429 並附上 Retry-After，其送出的內容不會被檢查。請保持這項限制開啟；若有多個行程，請傳入共用的 `counters`，讓它們一起計數。
- **頁面永遠不會被快取**（`Cache-Control: no-store, private`），且只會顯示 `Verdict.visibleContext()`：封鎖會持續多久，以及排隊的順位。
- **每筆請求只處理一次。** 即使有兩層都使用了中介軟體，一筆請求也只會通過防火牆一次。
- **驗證碼樣式。** 帶有樣式的驅動程式（滑塊拼圖）會自動把樣式放進頁面的 `<style>` 中。
- **讓它最先執行**，放在您的路由與靜態檔案之前，並套用到每一筆請求：掃描器探測與蜜罐陷阱只看得到送到它們面前的請求。

## 讀取判定結果 {#reading-the-verdict}

`verdictOf(req)` 會傳回防火牆所放行之請求的判定結果，例如用來記錄日誌，或針對受信任爬蟲略過某些處理；若該請求尚未經過防火牆檢查，則為 `undefined`：

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## 自行回應判定結果 {#answering-the-verdict-yourself}

若要使用自己的頁面，請略過中介軟體：用 `VisitorFactory` 建立 `Visitor`，詢問 `Firewall`，再回應它的判定：

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

被要求驗證的訪客需要一個表單：`captcha.form(visitor, options)` 會提供表單欄位，而 `resolve.run(visitor, captcha, input)` 會檢查送出的答案、解除暫時封鎖並重新開始計數。請自行為該路徑加上速率限制；使用中介軟體的話，這些都會替您處理好。

## 延伸閱讀 {#see-also}

- [框架整合](frameworks.md)。
- [運作原理](how-it-works.md)：各個階段與判定結果。
- [組態設定](configuration.md#pages-and-translations)：頁面的翻譯。
