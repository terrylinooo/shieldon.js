# Cài đặt

[Tất cả tài liệu](README.md)

Hướng dẫn này cài đặt Shieldon vào một ứng dụng Node.js: gói thư viện, các
bảng dữ liệu, tường lửa và middleware, địa chỉ của client phía sau proxy,
và tác vụ dọn dẹp định kỳ. Cuối trang là một phép kiểm tra nên chạy và
những việc cần làm sau khi cập nhật Shieldon. Với Express, Fastify, Koa và
các framework khác, xem [Framework](frameworks.md).

## Yêu cầu {#requirements}

- Node.js 22.13 trở lên. Gói chỉ hỗ trợ ESM, được viết bằng TypeScript ở
  chế độ strict và kèm sẵn các khai báo kiểu.
- Không có phụ thuộc lúc chạy: Shieldon chỉ dùng các module có sẵn `node:`
  và hàm `fetch` toàn cục.
- Một kho lưu trữ cho các quy tắc đã lưu, nhật ký và cài đặt: SQLite thông
  qua `node:sqlite` (có sẵn), hoặc MySQL, MariaDB hay PostgreSQL thông qua
  vài dòng mã bọc quanh driver bạn đang dùng. Xem [Lưu trữ](storage.md).
- Một kho bộ đếm mà mọi tiến trình dùng chung, cho số lượt đếm của các bộ
  lọc: kho SQL, hoặc một bộ nhớ đệm mà mọi tiến trình đều truy cập được
  (`FileCache` trên một máy chủ, một adapter bọc Redis hoặc Memcached khi
  chạy trên nhiều máy chủ). Một kho nằm trong tiến trình sẽ đếm riêng cho
  từng tiến trình, nên một client rải yêu cầu qua nhiều tiến trình có thể
  lọt dưới các ngưỡng giới hạn.
- Không cần gì thêm cho CAPTCHA hình ảnh, proof of work và câu đố thanh
  trượt (chúng tự vẽ mà không cần thư viện xử lý ảnh); Google reCAPTCHA và
  Cloudflare Turnstile cần khóa của chúng. Xem
  [Trình điều khiển CAPTCHA](captcha.md).

## Cài đặt gói {#install-the-package}

```sh
npm install shieldon
```

## Tạo các bảng {#create-the-tables}

Các kho SQL dùng cùng các bảng với kho PDO của gói PHP, nên một ứng dụng
PHP và một ứng dụng Node có thể dùng chung một cơ sở dữ liệu. `SqlSchema`
tạo những gì còn thiếu và giữ nguyên phần còn lại, vì vậy hãy chạy nó ở mỗi
lần triển khai:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

Tiền tố bảng là đối số thứ hai của `Database` (mặc định là `shieldon_`).

> **Hãy tạo các bảng trước khi tường lửa bắt đầu nhận yêu cầu.** Các quy
> tắc đã lưu được đọc ở mọi yêu cầu. Khi các bảng chưa tồn tại, và bất cứ
> lúc nào cơ sở dữ liệu ngừng hoạt động, các yêu cầu đi qua middleware sẽ
> thất bại với một lỗi thay vì được cho đi qua mà không kiểm tra: tường lửa
> chọn cách đóng khi lỗi (fail closed).

## Bảo vệ máy chủ của bạn {#protect-your-server}

Tạo các bước, các kho lưu trữ và `Firewall` một lần khi khởi động, rồi đặt
middleware phía trước ứng dụng của bạn. Một máy chủ `node:http` với các kho
lưu trữ trong SQLite:

<!-- test/plain-node-setup.test.ts runs this wiring. -->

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
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

Một yêu cầu được tường lửa cho qua sẽ đến listener của bạn. Một yêu cầu bị
chặn sẽ nhận trang 403 (kèm CAPTCHA khi bị thử thách) hoặc trang hàng đợi
503, hoặc JSON khi client yêu cầu JSON. Biểu mẫu CAPTCHA gửi tới
`/shieldon/challenge`, và khách truy cập giải được CAPTCHA sẽ được đưa trở
lại trang họ đã yêu cầu.

- Với Express hoặc connect, hãy dùng `shieldonMiddleware()` với cùng các
  tùy chọn, đặt trước các route của bạn; xem [Framework](frameworks.md).
- [Middleware](middleware.md) liệt kê mọi tùy chọn, chẳng hạn mã session
  cho các bộ lọc session, ngôn ngữ của các trang và nonce của
  Content-Security-Policy.
- Thêm các bước bạn cần: [honeypot](honeypot.md),
  [probe quét lỗ hổng](scanner-probes.md), trình thu thập dữ liệu đáng
  tin cậy cùng các quy tắc và bộ lọc khác trong
  [Cách hoạt động](how-it-works.md). Truyền chúng vào `InspectionPipeline`
  theo đúng thứ tự cần chạy.
- Chạy tường lửa đầu tiên, trước các route và tệp tĩnh, và ở mọi yêu cầu:
  probe quét lỗ hổng và honeypot chỉ thấy những gì đến được chúng.

## Phía sau CDN hoặc bộ cân bằng tải {#behind-a-cdn-or-a-load-balancer}

Phía sau một CDN hoặc bộ cân bằng tải, kết nối đến từ proxy chứ không phải
từ khách truy cập. Cho đến khi bạn khai báo cho Shieldon, mọi khách truy
cập đều mang địa chỉ của proxy: tất cả dùng chung một bộ đếm, chỉ vài phút
đông khách là mọi người đều bị thử thách, và một lệnh cấm sẽ rơi vào proxy,
kéo theo mọi khách truy cập. Hãy thiết lập phần này trước khi đặt middleware
trước lưu lượng thật:

- **Phía sau tầng biên** (Cloudflare, Amazon CloudFront, bộ cân bằng tải
  của Google, Azure Front Door), hãy tạo các đối tượng khách truy cập dành
  cho nó:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  Khi đó Shieldon đọc địa chỉ của client từ header của tầng biên, và chỉ
  khi kết nối đến từ các dải địa chỉ mà tầng biên công bố. Xem
  [IP thực của client phía sau tầng biên](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **Phía sau bộ cân bằng tải hoặc reverse proxy của riêng bạn**, hãy liệt
  kê các địa chỉ của nó: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
  Shieldon duyệt `X-Forwarded-For` từ phải sang, bỏ qua các địa chỉ đó. Nếu
  còn có thêm một tầng biên phía trước, xem
  [Chạy trên nhiều máy chủ](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

Truyền factory này vào middleware dưới dạng `visitors`. Shieldon tự đọc IP
của client: thiết lập `trust proxy` của Express và các thiết lập tương tự
của framework không được đọc.

## Lên lịch dọn dẹp {#schedule-the-clean-up}

Chạy các lệnh sau từ cron hoặc một trình lập lịch, trên một máy chủ duy
nhất, không bao giờ chạy trong lúc xử lý yêu cầu:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## Kiểm tra thiết lập {#check-the-setup}

Gửi một yêu cầu giả lập qua tường lửa từ một script, với cùng cấu hình như
máy chủ, để thấy các kho lưu trữ có phản hồi và quy trình kiểm tra đưa ra
quyết định gì:

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

Việc chạy script này sẽ đếm một yêu cầu cho địa chỉ đó, giống như một yêu
cầu thật.

## Sau khi cập nhật Shieldon {#after-updating-shieldon}

Sau khi chạy `npm update shieldon`:

1. Chạy `new SqlSchema(db).create()` (ở mỗi lần triển khai, như ở trên) để
   thêm các bảng và cột mới.
2. Đọc [CHANGELOG.md](../../../CHANGELOG.md) để biết những gì đã thay đổi.

## Xem thêm {#see-also}

- [Cách hoạt động](how-it-works.md): tường lửa làm gì với mỗi yêu cầu.
- [Middleware](middleware.md): mọi tùy chọn của middleware.
- [Cấu hình](configuration.md): các tùy chọn của từng bước.
