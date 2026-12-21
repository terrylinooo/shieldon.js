# 封禁发往其他站点的请求

[全部文档](README.md)

[蜜罐](honeypot.md)和[扫描器探测](scanner-probes.md)会封禁请求了网站正常访客绝不会访问的 URL 的客户端。本页说明为什么浏览器为其他站点发起的请求默认会被拒绝但不予封禁、连同此类请求一并封禁的开关能捕获什么，以及它带来的代价。

## 风险 {#the-risk}

这两类 URL 都是公开的，因此任何人都可以将其嵌入网页：论坛页面上的一个 `<img src="https://your-site/.env">` 就会让每位读者的浏览器从读者自己的地址请求该 URL。如果封禁这类请求，任何网页都能让你的访客遭到封禁。

## 浏览器发送的内容 {#what-browsers-send}

浏览器会通过 `Sec-Fetch-Site` 标明请求的来源：

| 值            | 请求                                 |
| ------------- | ------------------------------------ |
| `same-origin` | 来自你自己的页面。                   |
| `none`        | 在地址栏输入的地址，或书签。         |
| `same-site`   | 来自同一站点的其他源（兄弟子域名）。 |
| `cross-site`  | 来自任何其他站点。                   |

默认情况下，为其他站点或其他源发起的请求（`cross-site` 或 `same-site`）会被拒绝，但不会封禁任何人。每个阶段都有一个开关用于一并封禁这类请求，即 `banCrossSite`，默认关闭：

```ts
import { HoneypotRule, ProbeRule } from 'shieldon';

new HoneypotRule(traps, { banCrossSite: true });
new ProbeRule(probes, { banCrossSite: false }); // the default
```

## 开关行为 {#the-switch}

- **关闭**（默认）：任何人都无法通过嵌入该 URL 让你的访客遭到封禁。不过该请求头由客户端自行声明，因此每次请求都附带 `Sec-Fetch-Site: cross-site` 的扫描器每次都会被拒绝，但永远不会被封禁。
- **开启**：这类扫描器会被封禁；同时，只要某个页面仍然存在，任何站点上被该页面诱导请求该 URL 的访客（通过图片、链接 ping、预取或点击的链接）也同样会被封禁。

该开关只能捕获伪造 `cross-site` 的简单扫描器。如果扫描器发送的是地址栏直接输入时的请求头（`Sec-Fetch-Site: none` 搭配 `Sec-Fetch-Dest: document`），无论开关如何设置，它每次都会被拒绝但永远不会被封禁：因为手动粘贴该 URL 的人发送的也是相同的请求头。

## 为什么有两个开关 {#why-there-are-two-switches}

两个开关分开设置，是因为两者的风险不同。探测路径人尽皆知，任何网页都能嵌入；蜜罐陷阱则隐藏在你的脚本中，网页必须先读取你的打包代码才能找到它，因此开启蜜罐的开关代价更低。除非这类扫描器对你造成的困扰超过上述风险，否则请保持探测阶段的开关关闭。

过旧而不发送 `Sec-Fetch-*` 的浏览器（2023 年之前的 Safari）无论开关如何设置，都会像扫描器一样被封禁。

## 另请参阅 {#see-also}

- [蜜罐](honeypot.md#hits-that-do-not-ban)：蜜罐拒绝但不封禁的其他命中情况。
- [扫描器探测](scanner-probes.md#hits-that-do-not-ban)。
