# JavaScript Cookie

[所有文件](README.md)

`CookieFilter` 會對不執行 JavaScript 的用戶端進行驗證挑戰。本頁說明如何開啟它、設定 cookie 的指令碼、哪些請求會帶上這個 cookie（AJAX、單頁應用程式、其他主機、API 用戶端），以及這個過濾器攔不下什麼。

## 開啟方式 {#turning-it-on}

1. 將過濾器與其他過濾器一起放進檢查管線：

   ```ts
   import { CookieFilter } from 'shieldon';

   const cookieFilter = new CookieFilter(counters, clock); // { name: 'ssjd', value: '1', limit: 5, window: 3600 }

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // ... the other rules and filters
     cookieFilter,
   ]);
   ```

2. 在您算繪的每個頁面 `<head>` 中、您自己的指令碼之前，輸出它的指令碼：

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   這是一段行內指令碼，會設定一個效期 30 天的 cookie：

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

之後瀏覽器對同一主機的每個請求都會帶上這個 cookie，包括頁面發出的 `fetch` 與 XHR 呼叫，因此都能通過。沒有帶 cookie 的請求會依用戶端分別計數：在 `window` 秒（一小時）內，前 `limit` 個（5 個）會放行，因為第一次造訪時還沒有 cookie；下一個請求就會被要求驗證，而該用戶端也會像其他被要求驗證的訪客一樣遭到封鎖。

## AJAX 與 API {#ajax-and-apis}

重點在於用戶端是否執行了指令碼，而不是請求是否為 AJAX：

| 請求                                                           | 是否帶有 cookie？                                |
| -------------------------------------------------------------- | ------------------------------------------------ |
| 從輸出了該指令碼的頁面發出的 `fetch` / XHR                     | 是，限同一主機。                                 |
| HTML 不是由您的伺服器算繪、位於同一主機的單頁應用程式          | 只有在應用程式自行設定 cookie 時才有（見下文）。 |
| 位於其他主機的前端（`app.example.com` 呼叫 `api.example.com`） | 否：cookie 只會設定在頁面所在的主機。            |
| curl、行動 App、webhook、其他伺服器、API 用戶端                | 否。                                             |

沒有 cookie 的用戶端在 `limit` 個請求之後會被要求驗證；要求 JSON 的用戶端會收到 403 `{"message", "action": "challenge"}`，而 API 用戶端無法完成這項驗證。因此，請讓這類用戶端使用的路由不要經過執行此過濾器的防火牆：只在您的頁面上掛載中介軟體，或為 API 另外建立一個檢查管線中不含此過濾器的 `Firewall`。中介軟體的 `skip` 選項（`(req) => boolean`）可以讓請求略過所有階段。

## 不是由您的伺服器算繪的前端 {#a-front-end-your-server-does-not-render}

不是由您的伺服器算繪的前端（靜態單頁應用程式）要在第一個請求之前，以過濾器的 `name` 與 `value` 設定同一個 cookie：

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## 攔不下的對象 {#what-it-does-not-stop}

這個 cookie 不含任何秘密，而且因為是由 JavaScript 寫入，所以不能設為 `HttpOnly`。手動設定這個 cookie 的機器人就能通過：這個過濾器只會篩掉完全不執行指令碼的用戶端，而頻率過濾器仍然會對每個人計數。

## 延伸閱讀 {#see-also}

- [運作原理](how-it-works.md#filters)：其他過濾器。
- [驗證碼驅動程式](captcha.md)：被要求驗證的用戶端會看到什麼。
