# JavaScript Cookie

[全部文档](README.md)

`CookieFilter` 会对不运行 JavaScript 的客户端发起质询。本页介绍如何启用该过滤器、设置 Cookie 的脚本、哪些请求会携带该 Cookie（AJAX、单页应用、其他主机、API 客户端），以及该过滤器无法阻止的情况。

## 启用方式 {#turning-it-on}

1. 将该过滤器与其他过滤器一起放入检查管道：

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

2. 在你渲染的每个页面的 `<head>` 中输出它的脚本，放在你自己的脚本之前：

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   它是一段内联脚本，用于设置有效期为 30 天的 Cookie：

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

随后浏览器向同一主机发送的每个请求（包括页面发起的 `fetch` 和 XHR 调用）都会携带该 Cookie，因此这些请求都能通过。未携带该 Cookie 的请求会按客户端计数：由于首次访问时还没有 Cookie，在 `window` 秒（1 小时）内允许 `limit` 次（5 次）这样的请求通过；再下一次就会触发质询，且该客户端会像其他被质询的访客一样被封禁。

## AJAX 与 API {#ajax-and-apis}

关键在于客户端是否运行了脚本，而不在于请求是否为 AJAX：

| 请求                                                             | 是否携带 Cookie？                            |
| ---------------------------------------------------------------- | -------------------------------------------- |
| 来自已输出该脚本的页面的 `fetch` / XHR                           | 是，在同一主机下携带。                       |
| 同一主机下、HTML 并非由你的服务器渲染的单页应用                  | 仅当应用自行设置该 Cookie 时携带（见下文）。 |
| 位于另一主机上的前端（`app.example.com` 调用 `api.example.com`） | 否：该 Cookie 仅针对页面所在主机设置。       |
| curl、移动应用、Webhook、其他服务器、API 客户端                  | 否。                                         |

未携带 Cookie 的客户端在超过 `limit` 次请求后会受到质询；要求返回 JSON 的请求会收到 403 `{"message", "action": "challenge"}`，而 API 客户端无法完成这种质询。因此，请将面向这类客户端的路由排除在运行该过滤器的防火墙之外：只在页面路由上挂载中间件，或为 API 另建一个 `Firewall`，其检查管道不包含该过滤器。中间件的 `skip` 选项（`(req) => boolean`）可以让请求跳过所有阶段。

## 并非由服务器渲染的前端 {#a-front-end-your-server-does-not-render}

并非由你的服务器渲染的前端（静态单页应用）需要在发出第一个请求之前，使用该过滤器的 `name` 和 `value` 自行设置同一个 Cookie：

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## 它无法阻止的情况 {#what-it-does-not-stop}

该 Cookie 不包含任何秘密信息，并且由于是由 JavaScript 写入的，无法设为 `HttpOnly`。手动设置该 Cookie 的机器人可以通过：该过滤器只能筛除完全不运行脚本的客户端，而频率过滤器依然会对所有人计数。

## 另请参阅 {#see-also}

- [工作原理](how-it-works.md#filters)：其他过滤器。
- [验证码驱动](captcha.md)：被质询的客户端会看到什么。
