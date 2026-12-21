# 验证码驱动

[全部文档](README.md)

被质询的访客会看到一个包含验证码的页面。完成验证后即可解除其临时封禁，并重置过滤器计数，使下一次请求正常通过。将驱动作为 `captcha`、将一个 `ResolveChallenge` 作为 `resolve` 传给中间件即可。

## 选择驱动 {#choosing-a-driver}

| 驱动                       | 访客需要执行的操作                                | 第三方服务   |
| -------------------------- | ------------------------------------------------- | ------------ |
| `ImageCaptcha`             | 输入图片中的字符。                                | 无。         |
| `ProofOfWorkCaptcha`       | 无需操作：浏览器短暂计算后自动提交表单。          | 无。         |
| `SliderCaptcha`            | 将拼图块拖动到图片的缺口中（或使用方向键）。      | 无。         |
| `ReCaptcha`, `ReCaptchaV3` | 勾选 Google 复选框，或无需操作（v3 在后台评分）。 | Google。     |
| `Turnstile`                | 通常无需操作；由 Cloudflare 决定。                | Cloudflare。 |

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

- 图片验证码和滑块拼图的绘制不依赖任何图像库：只用一套点阵字体，以及基于 `node:zlib` 的 PNG 编码器。滑块背景必须是非隔行扫描的 PNG 文件（大约为拼图尺寸的两倍就足够了），除非你传入 `codec`：一个基于你已在使用的图像库实现的 `SliderImageCodec`，它可以把 JPEG、GIF、WebP 或其他任意格式的背景读取为 RGBA 字节，并可以将图片以 JPEG 格式返回：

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

  由 codec 读取的背景在每个进程中只解码一次，且不会保存在 `cacheDirectory` 中。

- reCAPTCHA 和 Turnstile 通过基于全局 `fetch` 的 `FetchFormPoster` 进行验证，带有超时设置并拒绝重定向。使用 `ReCaptchaV3` 时，得分低于 `minScore`（0.5）的访客没有拼图可作为备选验证，因此对于用户必须能访问的页面，不要单独依赖它。
- 每提交一次 reCAPTCHA 或 Turnstile 的答案，都会向 Google 或 Cloudflare 发出一次请求。中间件的质询限制（默认每个客户端每分钟 10 次提交）可以防止客户端通过质询路径向服务商刷取大量请求；使用这些驱动时请不要关闭它。如果你用自己的代码而不是中间件来处理质询表单，请在它前面加上速率限制。
- Content-Security-Policy 必须允许加载这些服务商的脚本；请将页面的 nonce 作为 `nonce` 传给中间件。

## 自托管令牌 {#self-hosted-tokens}

三个自托管驱动都不保存会话：表单携带一个绑定访客 IP 的令牌，只能尝试一次，用后即在计数器存储中作废，并由你提供的密钥签名。在多台服务器上，每台都需要使用相同的密钥和相同的计数器存储。

## 工作量证明 {#proof-of-work}

页面会公布一个随机盐值与一个秘密数字的 SHA-256 哈希值，浏览器中的脚本逐个尝试数字直到找到它，然后提交表单；服务器只需计算一次哈希即可校验答案。脚本内联在页面中，不涉及任何外部文件、Cookie 或跟踪。

它证明的是客户端能运行 JavaScript，消耗 CPU 并不是目的。自动化脚本求解器每个令牌只需花费几毫秒，而求解成功就会解除质询。中间件的质询限制（默认每个客户端每分钟 10 次提交；即[中间件选项](middleware.md#options)中的 `challengeLimit`）限制了爬虫这样做的频率；如需更强的防护，请使用图片验证码、Turnstile 或 reCAPTCHA。`maxNumber` 用于设置难度（1,000 到 10,000,000）；默认值为 250,000，最坏情况下在桌面浏览器中约需 0.3 秒，在手机上需 1 到 3 秒。

## 滑块拼图 {#slider-puzzle}

图片上会被切出一个拼图形状的缺口，访客用鼠标、手指或触控笔将拼图块拖入缺口，或者用方向键移动后按 Enter。它相对于图片验证码的优势仅在于触屏上更易用，仅此而已：盲猜的脚本大约有 5% 的尝试能通过，缺口可以通过模板匹配找到，而拖动检查是在访客的浏览器中完成的。真正拖住脚本的是**失误上限**：答错 `maxMisses` 次（3 次）之后，客户端最多需要等待 `missWindow` 秒（600 秒）。在这里，同一地址背后的所有人都算作一个客户端，因此共用地址的访客可能会因为他人的失误而被锁定；设置 `maxMisses: 0` 可关闭此上限。

该驱动有自己的样式（`hasStyles(captcha)`）；中间件会把它们放进页面的 `<style>` 中。每张背景都会缩放为拼图尺寸的两倍，并在进程中保留一份副本；设置了 `cacheDirectory` 时还会保存到磁盘上，且仅文件所有者可读。

## 翻译 {#translations}

每个驱动的文本都按驱动分键（`noscript`、`image.label`、`pow.working`、`slider.hint`……参见 `FormOptions`）；将翻译作为中间件的 `captchaTexts` 传入，并将其语言作为 `locale` 传入。

## 自定义驱动 {#your-own-driver}

实现 `CaptchaInterface`：`form(visitor, options)` 以 HTML 形式返回表单字段（所有值都需转义），`verify(visitor, input)` 返回提交的字段是否通过验证；两者都可以是异步的。任何错误都必须视为验证失败，绝不能视为通过。如果驱动的表单需要样式，还需提供一个 `styles()` 方法。

## 另请参阅 {#see-also}

- [中间件](middleware.md#what-the-middleware-does)：质询表单。
- [工作原理](how-it-works.md#verdicts)。
