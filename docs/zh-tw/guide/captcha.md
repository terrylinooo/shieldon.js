# 驗證碼驅動程式

[所有文件](README.md)

被要求驗證的訪客會看到一個帶有驗證碼（CAPTCHA）的頁面。完成驗證即可解除其暫時封鎖並重新計算過濾器次數，讓下一個請求順利通過。請將驅動程式以 `captcha` 傳給中介軟體，並以 `resolve` 傳入一個 `ResolveChallenge`。

## 選擇驅動程式 {#choosing-a-driver}

| 驅動程式                   | 訪客操作方式                                          | 第三方服務   |
| -------------------------- | ----------------------------------------------------- | ------------ |
| `ImageCaptcha`             | 輸入圖片中的字元。                                    | 無。         |
| `ProofOfWorkCaptcha`       | 無需操作：瀏覽器會運算片刻並自行提交表單。            | 無。         |
| `SliderCaptcha`            | 將拼圖塊拖曳至圖片的缺口中（或使用方向鍵移動）。      | 無。         |
| `ReCaptcha`、`ReCaptchaV3` | 勾選 Google 的核取方塊，或無需操作（v3 在背景評分）。 | Google。     |
| `Turnstile`                | 通常無需操作；由 Cloudflare 判定。                    | Cloudflare。 |

```ts
import { FetchFormPoster, ImageCaptcha, ProofOfWorkCaptcha, SliderCaptcha, Turnstile } from 'shieldon';

const secret = process.env['SHIELDON_CAPTCHA_SECRET'] ?? ''; // at least 16 random bytes

const image = new ImageCaptcha(secret, counters, clock, { length: 6 });
const pow = new ProofOfWorkCaptcha(secret, counters, clock, { maxNumber: 250_000 });
const slider = await SliderCaptcha.create(secret, counters, clock, {
  backgrounds: ['/var/lib/myapp/puzzle.png'],
  cacheDirectory: '/var/cache/myapp/shieldon',
});
const turnstile = new Turnstile(
  new FetchFormPoster({ timeout: 5000 }),
  process.env['TURNSTILE_SITE_KEY'] ?? '',
  process.env['TURNSTILE_SECRET_KEY'] ?? '',
);
```

- 圖形驗證碼與滑塊拼圖的繪製不需要任何影像函式庫：只用點陣字型，以及建立在 `node:zlib` 之上的 PNG 編碼器。滑塊的背景圖必須是非交錯（non-interlaced）的 PNG 檔案（約為拼圖尺寸的兩倍就很足夠），除非您傳入 `codec`：一個建立在您既有影像函式庫之上的 `SliderImageCodec`，它可將 JPEG、GIF、WebP 或任何其他格式的背景圖讀成 RGBA 位元組，也可以將圖片以 JPEG 格式送回：

  ```ts
  import sharp from 'sharp';
  import type { SliderImageCodec } from 'shieldon';

  const codec: SliderImageCodec = {
    decode: async (bytes) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, data };
    },
    encode: async ({ width, height, data }) => ({
      type: 'image/jpeg',
      bytes: await sharp(data, { raw: { width, height, channels: 4 } })
        .jpeg({ quality: 70 })
        .toBuffer(),
    }),
  };

  const slider = await SliderCaptcha.create(secret, counters, clock, {
    backgrounds: ['/var/lib/myapp/puzzle.jpg'],
    codec,
  });
  ```

  由 codec 讀取的背景圖在每個行程中只會解碼一次，且不會存放在 `cacheDirectory` 中。

- reCAPTCHA 與 Turnstile 透過建立在全域 `fetch` 之上的 `FetchFormPoster` 進行驗證，設有逾時並拒絕重新導向。使用 `ReCaptchaV3` 時，分數低於 `minScore`（0.5）的訪客沒有備用拼圖可解，因此請勿在訪客必須能存取的頁面上單獨依賴它。
- 每次提交 reCAPTCHA 或 Turnstile 的答案，都會向 Google 或 Cloudflare 發出一次請求。中介軟體的驗證次數限制（預設每個用戶端每分鐘 10 次提交）可防止用戶端透過驗證路徑向驗證服務供應商發送大量請求；使用這些驅動程式時請勿關閉此限制。若您改用自己的程式碼而非中介軟體來處理驗證表單，請在其前方加上頻率限制。
- 您的 Content-Security-Policy 必須允許驗證服務供應商的指令碼；請將頁面的 nonce 以 `nonce` 傳給中介軟體。

## 自架權杖 {#self-hosted-tokens}

三種自架驅動程式都不會保留工作階段：表單會夾帶一個綁定訪客 IP 的權杖，僅供單次嘗試並在計數器儲存區中核銷，並以您提供的金鑰簽章。在多台伺服器上執行時，每台伺服器都必須使用相同的金鑰與相同的計數器儲存區。

## 工作量證明 {#proof-of-work}

頁面會公開一組隨機鹽值（salt）與秘密數字的 SHA-256 雜湊值，瀏覽器中的指令碼會不斷嘗試數字直到找出該秘密數字，接著自動提交表單；伺服器端只需計算一次雜湊即可驗證答案。此指令碼直接內嵌在頁面中；不會載入外部檔案、設定 Cookie 或進行任何追蹤。

這個機制驗證的是用戶端有執行 JavaScript，重點並不在於消耗 CPU。腳本化破解工具每個權杖只需花費幾毫秒，而一旦解出就能解除驗證。中介軟體的驗證次數限制（預設每個用戶端每分鐘 10 次提交；即[中介軟體選項](middleware.md#options)中的 `challengeLimit`）限制了爬蟲能這麼做的頻率；若需要更強的防護，請改用圖形驗證碼、Turnstile 或 reCAPTCHA。`maxNumber` 設定難度（1,000 到 10,000,000）；在預設值 250,000 下，最壞情況在桌面瀏覽器上約需 0.3 秒，在手機上約需 1 到 3 秒。

## 滑塊拼圖 {#slider-puzzle}

系統會從圖片中裁切出一個拼圖形狀的缺口，訪客可使用滑鼠、手指或觸控筆將拼圖塊拖曳進缺口，或使用方向鍵移動再按 Enter 提交。相較於圖形驗證碼，它唯一的優勢是觸控螢幕上的操作體驗，僅此而已：盲目猜測的指令碼約有 5% 的嘗試能通過，缺口可以透過範本比對找出，而拖曳檢查是由訪客的瀏覽器執行的。真正能拖慢這類指令碼的是**錯誤次數上限**：答錯 `maxMisses` 次（3 次）後，用戶端必須等待最多 `missWindow` 秒（600 秒）。在這裡，同一個位址後方的所有人都視為同一個用戶端，因此使用共用位址的訪客可能會因為他人的錯誤而被鎖住；設定 `maxMisses: 0` 即可關閉此限制。

此驅動程式有自己的樣式（`hasStyles(captcha)`）；中介軟體會將這些樣式放入其頁面的 `<style>` 中。每張背景圖縮放為拼圖兩倍大小後的副本會保留在行程中；若設定了 `cacheDirectory`，也會存放在磁碟上，且僅限其擁有者讀取。

## 翻譯 {#translations}

每個驅動程式的文字都依驅動程式分組設定鍵（`noscript`、`image.label`、`pow.working`、`slider.hint`……請參閱 `FormOptions`）；請將翻譯以 `captchaTexts` 傳給中介軟體，並以 `locale` 傳入其語系。

## 自訂驅動程式 {#your-own-driver}

實作 `CaptchaInterface`：`form(visitor, options)` 以 HTML 回傳表單的欄位（每個值都必須跳脫），`verify(visitor, input)` 則回傳提交的欄位是否答對；兩者皆可為非同步。任何錯誤都必須視為驗證失敗，絕不能視為通過。若驅動程式的表單需要樣式，還需提供 `styles()` 方法。

## 延伸閱讀 {#see-also}

- [中介軟體](middleware.md#what-the-middleware-does)：驗證表單。
- [運作原理](how-it-works.md#verdicts)。
