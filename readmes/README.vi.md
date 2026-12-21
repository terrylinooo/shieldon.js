<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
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
  <strong>Tiếng Việt</strong> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <a href="README.ar.md">العربية</a>
</p>

Tường lửa ứng dụng web cho JavaScript / TypeScript (Node.js): bản chuyển
thể (port) của [Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core.

Shieldon kiểm tra mọi yêu cầu trước khi ứng dụng của bạn xử lý. Nó từ chối
các địa chỉ và trình thu thập dữ liệu bạn không mong muốn, xác thực các công
cụ tìm kiếm qua DNS, đếm tốc độ và mức độ bất thường trong hành vi duyệt của
từng client, đồng thời hiển thị CAPTCHA cho những client giống kịch bản
tự động. Khách truy cập giải đúng CAPTCHA có thể tiếp tục duyệt web; kịch bản
cố tình gửi yêu cầu liên tục có thể bị cấm vĩnh viễn, và các lệnh cấm vĩnh
viễn có thể được đẩy lên tường lửa biên của bạn.

Shieldon chạy trên Node.js thuần: một request listener cho `node:http` và
một middleware connect / Express, kèm hướng dẫn cho Fastify, Koa, Hono,
NestJS và Next.js. Nó không có phụ thuộc lúc chạy (chỉ dùng các module dựng
sẵn `node:`), được viết bằng TypeScript chế độ strict và phát hành kèm tệp
khai báo kiểu, đồng thời giữ nguyên cơ chế phát hiện, giá trị mặc định, định
dạng dữ liệu và lược đồ cơ sở dữ liệu của gói PHP, nên một ứng dụng PHP và
một ứng dụng Node.js có thể dùng chung một cơ sở dữ liệu.

## Cách thức phòng thủ

![Các lớp của Shieldon: yêu cầu đi qua danh sách chặn biên (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) để loại bỏ các client bị cấm, sau đó qua lớp máy chủ tùy chọn chạy fail2ban, rồi đến middleware tường lửa và quy trình kiểm tra trong ứng dụng JavaScript / TypeScript (Node.js) của bạn trả về allow, deny 403, challenge CAPTCHA hoặc queue 503; các lệnh cấm có thời hạn nằm lại trong ứng dụng, còn lệnh cấm vĩnh viễn (do leo thang, mặc định tắt) và lệnh cấm thủ công được đẩy lên tầng biên và ghi ra tệp nhật ký cho fail2ban.](../docs/images/layers.svg)

Mỗi yêu cầu đi qua một quy trình kiểm tra gồm nhiều bước trong ứng dụng của
bạn. Các quy tắc quyết định dựa trên đặc điểm của yêu cầu, còn các bộ lọc dựa
trên hành vi của client. Một client đáng ngờ sẽ nhận CAPTCHA và một lệnh cấm
tạm thời; client vẫn tiếp tục có thể bị cấm vĩnh viễn, và các lệnh cấm vĩnh
viễn có thể được đẩy lên tường lửa biên để client bị loại bỏ trước khi chạm
tới máy chủ. Trên một máy chủ đơn lẻ không có tầng biên phía trước,
[fail2ban](https://terrylinooo.github.io/shieldon.js/vi/guide/fail2ban.html)
có thể chặn chúng ngay tại tường lửa của máy chủ. Xem
[Cách hoạt động](https://terrylinooo.github.io/shieldon.js/vi/guide/how-it-works.html).

## Tính năng

- **[Quy tắc](https://terrylinooo.github.io/shieldon.js/vi/guide/how-it-works.html#rules)**:
  danh sách IP cho phép và từ chối, lệnh cấm đã lưu, User-Agent, tiêu đề HTTP
  và DNS ngược.
- **[Trình thu thập dữ liệu đáng tin cậy](https://terrylinooo.github.io/shieldon.js/vi/guide/how-it-works.html#rules)**:
  Google, Bing và các bot khác được xác thực qua DNS; kẻ giả mạo sẽ bị từ chối.
- **[Bộ lọc hành vi](https://terrylinooo.github.io/shieldon.js/vi/guide/how-it-works.html#filters)**:
  tần suất yêu cầu, cookie JavaScript, Referer, số session trên mỗi client
  và số khách truy cập đang trực tuyến.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/vi/guide/captcha.html)**:
  hình ảnh, proof of work hoặc câu đố thanh trượt không cần
  bên thứ ba, hoặc reCAPTCHA và Turnstile.
- **[Honeypot](https://terrylinooo.github.io/shieldon.js/vi/guide/honeypot.html)**:
  các URL mồi nhử ẩn trong JavaScript của bạn sẽ cấm các trình quét gửi yêu
  cầu tới chúng.
- **[Probe quét lỗ hổng](https://terrylinooo.github.io/shieldon.js/vi/guide/scanner-probes.html)**:
  `/.env`, `/wp-login.php` và các đường dẫn khác mà trình quét thường thử sẽ
  bị từ chối, và trình quét cố tình thử lặp lại sẽ bị cấm.
- **[Thành phần quy tắc](https://terrylinooo.github.io/shieldon.js/vi/guide/rule-components.html)**:
  bộ kiểm tra thứ tự cho quy trình kiểm tra của bạn, và các bước được tạo từ
  dữ liệu mà không cần viết mã.
- **[Tường lửa biên](https://terrylinooo.github.io/shieldon.js/vi/guide/edge-firewalls.html)**:
  đẩy lệnh cấm vĩnh viễn lên Cloudflare, AWS WAF, Google Cloud Armor hoặc
  Azure WAF.
- **[Cảnh báo](https://terrylinooo.github.io/shieldon.js/vi/guide/alerts.html)**:
  Slack, Discord và Telegram, kèm bảo vệ chống ngập thông báo.
- **[Cài đặt khi chạy và các hành động](https://terrylinooo.github.io/shieldon.js/vi/guide/configuration.html#run-time-settings)**:
  cấm, cho phép và gỡ cấm địa chỉ, cũng như thay đổi các giới hạn mà không
  cần triển khai lại.
- **[Lưu trữ](https://terrylinooo.github.io/shieldon.js/vi/guide/storage.html)**:
  SQLite tích hợp sẵn, MySQL và PostgreSQL chỉ với vài dòng mã bọc quanh
  driver của bạn, hoặc bất kỳ bộ nhớ đệm nào cho các bộ đếm.
- **[Nhiều máy chủ](https://terrylinooo.github.io/shieldon.js/vi/guide/several-servers.html)**:
  các kho lưu trữ dùng chung, một tác vụ đồng bộ theo lịch, không lưu trạng thái
  riêng trên từng tiến trình.

## Yêu cầu hệ thống

- Node.js 22.13 trở lên (chỉ hỗ trợ ESM).
- Không có phụ thuộc lúc chạy.
- Một kho lưu trữ cho các quy tắc: SQLite qua `node:sqlite`, hoặc MySQL,
  MariaDB hay PostgreSQL qua driver của bạn; một kho bộ đếm mà mọi tiến
  trình dùng chung.

Xem chi tiết tại
[Cài đặt](https://terrylinooo.github.io/shieldon.js/vi/guide/installation.html#requirements).

## Bắt đầu nhanh

Cài đặt gói:

```sh
npm install shieldon
```

Đặt tường lửa trước một máy chủ `node:http`. Các kho lưu trữ ở đây là SQLite
qua `node:sqlite`; xem
[Lưu trữ](https://terrylinooo.github.io/shieldon.js/vi/guide/storage.html)
cho MySQL, PostgreSQL và bộ nhớ đệm.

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

Yêu cầu được tường lửa cho qua sẽ tới listener của bạn. Yêu cầu bị chặn sẽ
nhận trang 403 (kèm CAPTCHA khi bị thử thách) hoặc trang hàng đợi 503, hoặc
JSON khi client yêu cầu JSON. Khách truy cập giải đúng CAPTCHA sẽ quay về
trang họ đã yêu cầu.

Với Express hoặc connect, hãy dùng middleware thay thế, đặt trước các route
của bạn:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

Khi đặt sau CDN hoặc bộ cân bằng tải, hãy khai báo trước cho tường lửa
(`visitors: new VisitorFactory({ trustedProxies: [...] })`, hoặc
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`), nếu không mọi khách truy
cập đều trông như địa chỉ của proxy và chính proxy đó sẽ bị cấm; xem
[Cài đặt](https://terrylinooo.github.io/shieldon.js/vi/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Lên lịch dọn dẹp (`PruneExpired`, `counters.prune()`) trên một máy chủ.

[Cài đặt](https://terrylinooo.github.io/shieldon.js/vi/guide/installation.html)
hướng dẫn đầy đủ từng bước, và
[Framework](https://terrylinooo.github.io/shieldon.js/vi/guide/frameworks.html)
trình bày Express, Fastify, Koa, Hono, NestJS và Next.js.

## Tài liệu

[Mục lục tài liệu](https://terrylinooo.github.io/shieldon.js/vi/guide/)
mô tả từng tài liệu.

- **Bắt đầu:** [Cài đặt](https://terrylinooo.github.io/shieldon.js/vi/guide/installation.html),
  [Cách hoạt động](https://terrylinooo.github.io/shieldon.js/vi/guide/how-it-works.html),
  [Cấu hình](https://terrylinooo.github.io/shieldon.js/vi/guide/configuration.html),
  [Middleware](https://terrylinooo.github.io/shieldon.js/vi/guide/middleware.html),
  [Framework](https://terrylinooo.github.io/shieldon.js/vi/guide/frameworks.html).
- **Bảo vệ:** [Thành phần quy tắc](https://terrylinooo.github.io/shieldon.js/vi/guide/rule-components.html),
  [Honeypot](https://terrylinooo.github.io/shieldon.js/vi/guide/honeypot.html),
  [Probe quét lỗ hổng](https://terrylinooo.github.io/shieldon.js/vi/guide/scanner-probes.html),
  [Cấm các yêu cầu được tạo cho trang web khác](https://terrylinooo.github.io/shieldon.js/vi/guide/cross-site-bans.html),
  [Cookie JavaScript](https://terrylinooo.github.io/shieldon.js/vi/guide/javascript-cookie.html),
  [Trình điều khiển CAPTCHA](https://terrylinooo.github.io/shieldon.js/vi/guide/captcha.html).
- **Vận hành:** [Lưu trữ](https://terrylinooo.github.io/shieldon.js/vi/guide/storage.html),
  [Cảnh báo](https://terrylinooo.github.io/shieldon.js/vi/guide/alerts.html),
  [Tường lửa biên](https://terrylinooo.github.io/shieldon.js/vi/guide/edge-firewalls.html),
  [Chặn trên máy chủ bằng fail2ban](https://terrylinooo.github.io/shieldon.js/vi/guide/fail2ban.html),
  [Chạy trên nhiều máy chủ](https://terrylinooo.github.io/shieldon.js/vi/guide/several-servers.html),
  [Hạn chế đã biết](https://terrylinooo.github.io/shieldon.js/vi/guide/known-limitations.html).
- **Ngoài các bước dựng sẵn:** [Mở rộng](https://terrylinooo.github.io/shieldon.js/vi/guide/extending.html).

[PORTING.md](../PORTING.md) ánh xạ từng tệp PHP sang tệp TypeScript tương
ứng và liệt kê mọi điểm khác biệt có chủ ý so với PHP.
[CHANGELOG.md](../CHANGELOG.md) liệt kê các thay đổi theo từng bản phát hành.

## Phiên bản cho các ngôn ngữ khác

- [PHP](https://github.com/terrylinooo/shieldon), bản gốc, tích hợp tối ưu
  cho Laravel và có bảng quản trị
  ([tài liệu](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## Phát triển

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

Trang tài liệu nằm trong `docs/`: chạy `npm run docs:dev` tại đó để khởi
chạy trang, và `npm run docs:check -- <code>` để kiểm tra một bản dịch.

## Tác giả

Phát triển bởi **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Tiếng Việt)](https://terryl.in/vi/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Giấy phép

MIT, xem [LICENSE](../LICENSE).
