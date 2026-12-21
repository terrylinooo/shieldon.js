# 封鎖為其他網站發出的請求

[所有文件](README.md)

[蜜罐陷阱](honeypot.md)與[掃描器探測](scanner-probes.md)會因為用戶端請求了網站訪客根本不會造訪的 URL 而將其封鎖。本頁說明為什麼瀏覽器為其他網站發出的請求預設只會被拒絕而不會被封鎖、連這類請求也一併封鎖的開關能攔下什麼，以及要付出什麼代價。

## 風險 {#the-risk}

這兩種 URL 都是公開的，所以任何人都能把它放進網頁裡：論壇上的一個 `<img src="https://your-site/.env">` 會讓每位讀者的瀏覽器以讀者自己的位址去請求它。若封鎖這些請求，任何網頁都能讓您的訪客遭到封鎖。

## 瀏覽器會傳送什麼 {#what-browsers-send}

瀏覽器會在 `Sec-Fetch-Site` 中說明請求的來源：

| 值            | 請求                                       |
| ------------- | ------------------------------------------ |
| `same-origin` | 來自您自己的頁面。                         |
| `none`        | 手動輸入的網址，或書籤。                   |
| `same-site`   | 來自同一網站的另一個來源（相鄰的子網域）。 |
| `cross-site`  | 來自任何其他網站。                         |

預設情況下，為其他網站或來源發出的請求（`cross-site` 或 `same-site`）會被拒絕，但不會封鎖任何人。每個階段都有一個連這類請求也一併封鎖的開關 `banCrossSite`，預設為關閉：

```ts
import { HoneypotRule, ProbeRule } from 'shieldon';

new HoneypotRule(traps, { banCrossSite: true });
new ProbeRule(probes, { banCrossSite: false }); // the default
```

## 開關 {#the-switch}

- **關閉**（預設）：沒有人能透過嵌入 URL 讓您的訪客遭到封鎖。不過標頭是用戶端自己宣稱的，因此每次請求都送出 `Sec-Fetch-Site: cross-site` 的掃描器，每次都會被拒絕，卻永遠不會被封鎖。
- **開啟**：這類掃描器會被封鎖；同樣地，只要某個網頁讓訪客的瀏覽器去請求該 URL（圖片、連結 ping、預先擷取、點擊連結），不論是在哪個網站上，只要那個網頁還在，該訪客也會被封鎖。

這個開關只能攔下偽造 `cross-site` 的天真掃描器。若掃描器送出的是手動輸入網址時會送出的標頭（`Sec-Fetch-Site: none` 搭配 `Sec-Fetch-Dest: document`），則無論開關如何設定，它每次都會被拒絕，但永遠不會被封鎖：因為直接貼上 URL 的真人也會送出相同的標頭。

## 為什麼有兩個開關 {#why-there-are-two-switches}

兩個開關之所以分開，是因為風險不同。探測路徑人盡皆知，任何網頁都能嵌入。蜜罐陷阱則隱藏在您的指令碼中，網頁必須先讀取您的 bundle 才能找到陷阱；因此開啟蜜罐陷阱的開關代價較小。除非這類掃描器帶來的困擾大於上述風險，否則請保持探測的開關為關閉。

太舊而不會送出 `Sec-Fetch-*` 的瀏覽器（2023 年以前的 Safari）不論開關如何設定，都會像掃描器一樣被封鎖。

## 延伸閱讀 {#see-also}

- [蜜罐陷阱](honeypot.md#hits-that-do-not-ban)：蜜罐陷阱只拒絕而不封鎖的其他命中情形。
- [掃描器探測](scanner-probes.md#hits-that-do-not-ban)。
