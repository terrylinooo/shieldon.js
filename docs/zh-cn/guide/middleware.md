# 中间件

[全部文档](README.md)

Shieldon 只需要 Node.js。你自行构建各个阶段、存储和 `Firewall`（[安装](installation.md)），再通过中间件把它们放在服务器之前。本页介绍中间件的三种形式、所有选项、它如何处理被拦截的请求和质询表单、存储出错时会发生什么，以及如何自行响应裁决。Express、Fastify、Koa 及其他框架请参阅[框架集成](frameworks.md)。

## 三种形式 {#three-forms}

- `shieldonHandler(options, listener)` 包装一个 `node:http` 请求监听器。
- `shieldonMiddleware(options)` 是相同功能的 connect / Express 中间件（`(req, res, next)`）。
- `new Shield(options).handle(req, res)` 是前两者内部调用的部分，适用于任何提供 Node 的 `req` 和 `res` 的框架。当它已经响应了请求时，结果为 `true`；当请求继续交给你的应用时，结果为 `false`。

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

## 选项 {#options}

| 选项             | 默认值                          | 作用                                                                                                                                                                                             |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `firewall`       | （必填）                        | 检查每个请求的 `Firewall`。                                                                                                                                                                      |
| `visitors`       | `new VisitorFactory()`          | 构建 `Visitor`：可信代理，或 `VisitorFactory.forEdge()`。                                                                                                                                        |
| `captcha`        | 无                              | 被质询的访客需要完成的验证码。要与 `resolve` 一起提供，或者两者都不提供（只提供其中一个会抛出错误）：没有它们时，被质询的访客在封禁结束前只会看到拒绝页面。                                      |
| `resolve`        | 无                              | 一个 `ResolveChallenge`：检查答案、解除临时封禁、重置计数。                                                                                                                                      |
| `challengePath`  | `'/shieldon/challenge'`         | 质询表单的提交地址。中间件会自行响应发往该地址的 POST。                                                                                                                                          |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | 每个客户端（一个 IPv4 地址，或一个 IPv6 /64；位数由 `ipv6Prefix` 设置）在每个时间窗口内可以提交多少次质询，相当于 PHP 版的 `throttle:10,1`；超过时返回 429 并附带 Retry-After。`null` 表示关闭。 |
| `counters`       | 进程内存储                      | 用于统计质询限制的 `CounterStore`。当应用以多个进程运行时，请传入共享的存储（`SqlCounterStore`……）。                                                                                             |
| `clock`          | `new SystemClock()`             | 质询限制所用的时钟。                                                                                                                                                                             |
| `sessionId`      | 无                              | `(req) => string \| null`：访客的会话，供会话过滤器使用。                                                                                                                                        |
| `locale`         | `'en'`                          | 页面和验证码的语言（一个值或 `(req, res) => value`），对阿拉伯语、希伯来语、波斯语等还会设置 `dir="rtl"`。                                                                                       |
| `nonce`          | 无                              | 页面的 Content-Security-Policy nonce（一个值或一个函数），会加在页面的 `<style>` 和验证码的脚本上。                                                                                              |
| `texts`          | 英文                            | 翻译后的页面文字，键名与 `PAGE_TEXTS` 相同（一个值或一个函数）。                                                                                                                                 |
| `captchaTexts`   | 英文                            | 翻译后的验证码文字（`image.label`、`pow.working`……；请参阅 `FormOptions`）。                                                                                                                     |
| `contactUrl`     | 无                              | 供认为自己被误拦截的访客使用的链接：http(s) 或 mailto URL，或者路径；其他任何值都会抛出错误。                                                                                                    |
| `showReason`     | `false`                         | 在页面和 JSON 中显示原因代码（`minutely_limit`……）。                                                                                                                                             |
| `maxBodyBytes`   | `65536`                         | 可读取的质询表单的最大大小；超过时返回 413。                                                                                                                                                     |
| `skip`           | 无                              | `(req) => boolean`：防火墙不处理的请求，例如健康检查。                                                                                                                                           |
| `onError`        | 一个简单的 500                  | 仅限 `shieldonHandler`：防火墙或存储出错时的处理方式。`shieldonMiddleware` 则会改为调用 `next(error)`。                                                                                          |

## 中间件做了什么 {#what-the-middleware-does}

- **防火墙故障关闭**：存储出错时，请求不会在未经检查的情况下被放行：`shieldonHandler` 会返回 500（并把错误的名称和信息写入标准错误输出，绝不包含任何密钥），connect 中间件会把错误传给 `next(error)`，而 `Shield.handle()` 会在发送任何内容之前以拒绝（reject）结束。
- **质询表单**提交到 `challengePath`，其中的隐藏字段 `return` 保存着原本请求的页面。任何可能离开本站的值（`//host`、协议头、反斜杠）都会改为跳转到 `/`，因此该表单不会成为开放重定向。完成验证码后会以 303 跳转到该页面（对 JSON 客户端则返回 `{"passed": true, "redirect": ...}`），答错则以 422 重新显示页面并附上新的验证码，而被永久封禁的访客会直接看到拒绝页面，不会检查验证码。表单从请求中读取（`application/x-www-form-urlencoded`），或者在 body parser 先运行过的情况下从 `req.body` 读取。
- **质询表单有速率限制**：每次发往 `challengePath` 的 POST 都会计入该客户端的 `challengeLimit`（默认每分钟 10 次，与 PHP 版的 `throttle:10,1` 相同），与验证码驱动无关。如果没有这个限制，脚本化的破解程序就可以完成验证、在计数被重置后重新进入，然后反复进行；而 reCAPTCHA 和 Turnstile 驱动每次提交都会调用一次 Google 或 Cloudflare。超过限制时，客户端会收到 429 并附带 Retry-After，其提交内容不会被检查。请保持此限制开启；有多个进程时，请传入共享的 `counters`，让它们一起计数。
- **页面永远不会被缓存**（`Cache-Control: no-store, private`），且只显示 `Verdict.visibleContext()`：封禁持续多久以及排队位置。
- **每个请求只处理一次**：即使有两层都使用了中间件，一个请求也只会经过防火墙一次。
- **验证码样式**：带有样式的驱动（滑块拼图）会自动把样式放进页面的 `<style>` 中。
- **让它最先运行**，放在路由和静态文件之前，并处理每一个请求：扫描器探测和蜜罐只能看到到达它们的请求。

## 读取裁决 {#reading-the-verdict}

`verdictOf(req)` 会返回防火墙已放行的请求的裁决，例如用于记录日志，或为可信爬虫跳过某些工作；对于防火墙尚未检查过的请求，它返回 `undefined`：

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## 自行响应裁决 {#answering-the-verdict-yourself}

如果要使用自己的页面，可以不用中间件：用 `VisitorFactory` 构建 `Visitor`，询问 `Firewall`，再响应其裁决：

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

被质询的访客需要一个表单：`captcha.form(visitor, options)` 会给出表单字段，`resolve.run(visitor, captcha, input)` 会检查提交的答案、解除临时封禁并重新开始计数。请自行为该路径加上速率限制；而中间件会替你完成以上所有工作。

## 另请参阅 {#see-also}

- [框架集成](frameworks.md)。
- [工作原理](how-it-works.md)：阶段与裁决。
- [配置](configuration.md#pages-and-translations)：页面的翻译。
