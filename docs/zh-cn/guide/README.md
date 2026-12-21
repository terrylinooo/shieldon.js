# Shieldon for JavaScript 文档

本文档提供安装、配置和运行 Shieldon for JavaScript / TypeScript（Node.js）的指南，它是 Shieldon 3.x Core Web 应用防火墙的移植版本。建议先阅读[安装](installation.md)和[工作原理](how-it-works.md)，其余章节可以按任意顺序阅读。项目首页请见 [README](../../../readmes/README.zh-cn.md)。

以下指南面向安装和运行 Shieldon 的用户。篇幅超过 400 行的指南会在开头列出章节目录。

## 快速开始 {#getting-started}

| 文档                        | 内容                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [安装](installation.md)     | 系统要求、包、数据表、中间件、CDN 或负载均衡器之后的客户端地址、定时任务，以及更新 Shieldon。               |
| [工作原理](how-it-works.md) | 术语、防御层级、检查管道、裁决、规则、过滤器、封禁和事件。                                                  |
| [配置](configuration.md)    | 各阶段的选项、运行时设置、用于封禁和允许的动作，以及面向访客的页面及其翻译。                                |
| [中间件](middleware.md)     | `shieldonHandler`、`shieldonMiddleware` 和 `Shield`：每一个选项、质询表单、故障处理，以及被放行请求的裁决。 |
| [框架集成](frameworks.md)   | Express、Fastify、Koa、Hono、NestJS 和 Next.js。                                                            |

## 防护功能 {#protection}

| 文档                                         | 内容                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| [规则组件](rule-components.md)               | 各阶段的顺序与顺序检查、无需编写代码由数据构建的组件，以及试运行一个请求。           |
| [蜜罐](honeypot.md)                          | 隐藏在你的 JavaScript 中的诱饵 URL，任何请求它的客户端都会被封禁。                   |
| [扫描器探测](scanner-probes.md)              | 拒绝漏洞扫描器常尝试的路径，并封禁持续尝试的客户端。                                 |
| [封禁发往其他站点的请求](cross-site-bans.md) | 为什么浏览器为其他站点发出的请求默认不会被封禁，以及启用封禁的开关。                 |
| [JavaScript Cookie](javascript-cookie.md)    | 质询不运行 JavaScript 的客户端，同时保证 AJAX 和 API 客户端正常工作。                |
| [验证码驱动](captcha.md)                     | 图片验证码、工作量证明、滑块拼图、reCAPTCHA 和 Turnstile：各自能证明什么、开销如何。 |

## 运维部署 {#operations}

| 文档                                        | 内容                                                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [存储](storage.md)                          | SQLite、MySQL、PostgreSQL 和缓存：各个存储、它们的数据表和事务。                                      |
| [告警通知](alerts.md)                       | 通过 Slack、Discord 和 Telegram 发送封禁告警，以及防洪泛保护。                                        |
| [边缘防火墙](edge-firewalls.md)             | 将永久封禁推送到 Cloudflare、AWS WAF、Google Cloud Armor 或 Azure WAF，以及在边缘之后读取客户端地址。 |
| [使用 fail2ban 在服务器上封禁](fail2ban.md) | 在访客直连的单台服务器上丢弃已封禁的地址。                                                            |
| [在多台服务器上运行](several-servers.md)    | 各项状态存放在哪里，以及每个进程和每台服务器必须共享什么。                                            |
| [已知限制](known-limitations.md)            | 需要了解的设计权衡。                                                                                  |

## 内置阶段之外 {#beyond-the-built-in-stages}

| 文档                 | 内容                                 |
| -------------------- | ------------------------------------ |
| [扩展](extending.md) | 自定义阶段、验证码驱动、设置和存储。 |

## 贡献者须知 {#for-contributors}

[PORTING.md](../../../PORTING.md) 列出了每个 PHP 文件对应的 TypeScript 文件，以及与 PHP 包有意不同的每一处；[CHANGELOG.md](../../../CHANGELOG.md) 列出了每个版本的变更。
