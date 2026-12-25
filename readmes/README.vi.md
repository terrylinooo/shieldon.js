<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`; với `Shieldon.create()`,
dùng khóa `trustedProxies` trong "Chọn kho lưu trữ"), nếu không mọi khách truy
cập đều trông như địa chỉ của proxy và chính proxy đó sẽ bị cấm; xem
[Cài đặt](https://terrylinooo.github.io/shieldon.js/vi/guide/installation.html#behind-a-cdn-or-a-load-balancer).
Lên lịch dọn dẹp (`PruneExpired`, `counters.prune()`) trên một máy chủ.

[Cài đặt](https://terrylinooo.github.io/shieldon.js/vi/guide/installation.html)
hướng dẫn đầy đủ từng bước, và
[Framework](https://terrylinooo.github.io/shieldon.js/vi/guide/frameworks.html)
trình bày Express, Fastify, Koa, Hono, NestJS và Next.js.

## Chọn kho lưu trữ

Nơi lưu giữ mọi thứ là một lựa chọn trong cấu hình, giống như
`config/shieldon.php` của gói PHP: một `database` cho mọi bảng (quy tắc, nhật
ký, cài đặt, trạng thái biên cùng tài khoản, chính sách xác thực hai yếu tố và
session của bảng quản trị), `counters` cho số đếm của các bộ lọc và giới hạn
tần suất, và `panel.sessions` cho các phiên đăng nhập vào bảng quản trị.
`Shieldon.create()` dựng mọi kho lưu trữ từ cấu hình đó và trả chúng về cùng
với các thành phần Firewall và middleware cần đến chúng; không có gì là toàn
cục, ứng dụng tự gắn những gì nó nhận được. Dựng từng kho lưu trữ bằng
constructor của nó, như các ví dụ ở trên, vẫn là cách làm cho những gì cấu
hình không bao quát.

Một tệp SQLite, do gói mở bằng `node:sqlite`:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

Tường lửa chạy `shieldon.pipeline`, một `ArrangedPipeline`: các `stages` đã
cấu hình, các bước riêng của Shieldon mà chúng bỏ ra (ở trạng thái tắt) và các
thành phần được dựng trong bảng quản trị, theo thứ tự và với các công tắc mà
trang Rule components của bảng quản trị lưu lại. Mỗi yêu cầu đọc các cài đặt
đã lưu (và, khi có một thành phần đang bật, đọc cả bảng components), và các
bước chỉ được dựng lại khi chúng hoặc các thành phần đang bật thay đổi, nên
một thay đổi thực hiện trong bảng quản trị, bởi tiến trình này hay bất kỳ tiến
trình nào khác trên cùng cơ sở dữ liệu, có hiệu lực từ yêu cầu kế tiếp mà
không cần khởi động lại. Các thành phần cũng được lưu trong cơ sở dữ liệu
(bảng `components` do `migrate()` tạo, `SqlComponentRepository`); với `driver:
'memory'`, mọi thứ, kể cả các thành phần, chỉ thuộc về tiến trình này. Một
bước đã tắt sẽ không bao giờ được dựng. Thời hạn của một lệnh cấm tạm thời
cũng là giá trị `bans.temporary_seconds` đã lưu (trang Settings; `firewall({
banSeconds })` sẽ ghi đè nó). Khi không có `stages`, cấu hình chạy danh sách
mặc định của gói PHP (`StageRegistry.DEFAULT`: `ip`, `rule_list`,
`trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`, `frequency`).

Bước riêng của ứng dụng được đặt trong `stages` theo id của nó: một instance,
hoặc một factory chỉ được gọi khi bước đó đang bật. Một lớp bước có phương
thức tĩnh `describe()` sẽ cho bảng quản trị biết tên, các phán quyết (verdict)
và chi phí của nó mà không cần dựng:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

Các đối tượng này vẫn có thể được dựng thủ công: một `InspectionPipeline` gồm
các bước do bạn tạo, trong một `Firewall` của riêng bạn. Khi đó bảng quản trị
chỉ mô tả quy trình kiểm tra đó (`panelOptions({ pipeline })`): thứ tự và công
tắc của trang Rule components không tác động tới nó, và trang System sẽ cảnh
báo điều này. `panelOptions({ pipeline })` cung cấp cho bảng quản trị các
`components`, `traps` và `routes` đã cấu hình để liệt kê và chạy thử (dry
run).

Factory của ứng dụng nhận các cài đặt và bố cục mà nó được dựng cho; lần chạy
thử của bảng quản trị dùng lại các bước mà tường lửa đã dựng thay vì gọi lại
factory. Một factory hoặc instance đặt dưới id của một trong các bước riêng
của Shieldon (`ip`, `header`...) sẽ thay đổi cách dựng bước đó, và bảng quản
trị vẫn liệt kê nó là bước Shieldon mang id đó.

MySQL, MariaDB hoặc PostgreSQL chạy trên kết nối riêng của ứng dụng: adapter
`SqlConnection` trong [Lưu
trữ](https://terrylinooo.github.io/shieldon.js/vi/guide/storage.html#sql-stores)
bọc quanh `mysql2` hoặc `pg` (`driver: 'pgsql'` cho PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

Bộ đếm và session của bảng quản trị có thể đặt trong một bộ nhớ đệm mà mọi
tiến trình dùng chung, chẳng hạn Redis, còn các quy tắc vẫn nằm trong cơ sở dữ
liệu (bộ nhớ đệm có thể loại bỏ chúng). Bất kỳ `Cache` nào cũng dùng được: chỉ
cần vài dòng mã bọc quanh client mà ứng dụng đang dùng.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

Khi đặt sau mạng biên hoặc bộ cân bằng tải, `trustedProxies` khai báo điều đó
một lần cho cả tường lửa lẫn bảng quản trị (`shieldon.trusted_proxies` của gói
PHP): `shieldon.visitors`, tức `VisitorFactory` mà cả `middleware()` và
`panelOptions()` cung cấp, tin cậy các dải địa chỉ đã công bố của preset
(`VisitorFactory.forEdge()`, hoặc các dải đã làm mới từ `rangesDirectory` khi
thư mục đó có chúng) cùng `proxies`, và đọc địa chỉ của client từ header của
tầng biên. Các trang Edge và trang System của bảng quản trị hiển thị preset
đó, nên chúng không bao giờ mâu thuẫn với tường lửa:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

Các tường lửa biên được thiết lập trên trang Edge firewalls của bảng quản trị
(`edge.*` trong cài đặt tĩnh hoặc được lưu từ bảng quản trị) được đẩy lên bởi
`shieldon.runEdgeSync()`: hãy chạy nó từ một tác vụ theo lịch. Hàm này dựng
một `SyncEdge` (`shieldon.syncEdge()`) trên các driver mà `edge.drivers` liệt
kê, lưu lại kết quả của mỗi lần chạy cho các trang Edge, tuân theo công tắc
"Dry run" (`edge.dry_run`), và giữ các trình thu thập dữ liệu mà bước trình
thu thập đáng tin cậy đã xác thực ở ngoài tầng biên khi
`edge.skip_trusted_bots` đang bật, như trang Edge blocklist hiển thị. Để dùng
"Sync soon after each ban or unban" (`edge.sync_on_change`), hãy đưa các
listener của `shieldon.edgeSyncOnChange()` cho `EventDispatcher` mà tường lửa
và các hành động (`BanIp`, `UnbanIp`, ...) gửi sự kiện tới: nó sẽ chạy một lần
đồng bộ vài giây sau một loạt thay đổi, ngay trong tiến trình này, khi công
tắc đang bật.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

`database.driver: 'memory'` giữ mọi thứ trong tiến trình này, mất khi khởi
động lại và không được chia sẻ giữa các tiến trình: chỉ dành cho kiểm thử và
demo.

Một máy chủ hay nhiều máy chủ:

- `sqlite` là một máy: một tệp trên ổ đĩa cục bộ của máy đó, chỉ dành cho các
  tiến trình trên máy đó (không đặt trên ổ chia sẻ qua mạng).
- `mysql` và `pgsql` được dùng chung bởi mọi máy chủ kết nối tới: quy tắc,
  lệnh cấm, nhật ký, tài khoản và, theo mặc định, cả bộ đếm và session. Bộ đếm
  của chúng (`SqlCounterStore`) đếm một cách nguyên tử, nên các yêu cầu đồng
  thời trên nhiều máy chủ không bao giờ làm mất số đếm.
- Bộ đếm và session `cache` được dùng chung bởi mọi tiến trình trên bộ nhớ đệm
  đó, nhưng `CacheCounterStore` không nguyên tử: hai yêu cầu cùng một thời
  điểm có thể chỉ được đếm một lần. Trên một cơ sở dữ liệu MySQL hoặc
  PostgreSQL dùng chung, bộ đếm `database` vốn đã được chia sẻ và chính xác;
  bộ nhớ đệm là để giảm tải cho cơ sở dữ liệu.
- Bộ đếm hoặc session `memory` là riêng của từng tiến trình ngay cả khi cơ sở
  dữ liệu được dùng chung: mỗi tiến trình tự đếm riêng, và một phiên đăng nhập
  chỉ có hiệu lực trên tiến trình đã tạo ra nó.

Các khóa bộ nhớ đệm bắt đầu bằng `shieldon.`: hai ứng dụng trên cùng một Redis
cần mỗi ứng dụng một database riêng (`SELECT`) hoặc `CacheCounterStore` và
`CacheSessionStore` riêng với một `prefix`, được dựng thủ công. `migrate()`
tạo mọi bảng, kể cả bảng `counters` và `panel_sessions` khi các kho đó nằm
trên bộ nhớ đệm (chúng sẽ để trống). `requestedBans` của honeypot không được
`firewall()` dựng: hãy truyền nó trong các tùy chọn của honeypot, dựa trên
`shieldon.stores.rules`.

| Khóa                                                                                           | Giá trị                                             | Mặc định                                                                |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------- |
| `database.driver`                                                                              | `memory`, `sqlite`, `mysql`, `pgsql`                | driver của kết nối, hoặc `sqlite` khi có `path`; nếu không thì bắt buộc |
| `database.path`                                                                                | tệp SQLite                                          | bắt buộc với `sqlite` (hoặc một `connection`)                           |
| `database.connection`                                                                          | `SqlConnection` của ứng dụng                        | bắt buộc với `mysql` và `pgsql`                                         |
| `database.prefix`                                                                              | tiền tố bảng                                        | `shieldon_`                                                             |
| `counters.driver`                                                                              | `database`, `cache`, `memory`                       | `database` (`memory` khi dùng cơ sở dữ liệu trong bộ nhớ)               |
| `counters.cache`                                                                               | `Cache` của ứng dụng                                | bắt buộc với `cache`                                                    |
| `panel.secretKey`, `path`, `sessionMinutes`, `secureCookie`, `cookieName`, `appName`, `locale` | các tùy chọn của bảng quản trị                      | như `PanelOptions`; không có bảng quản trị nếu thiếu `secretKey`        |
| `panel.sessions.driver`                                                                        | `database`, `cache`, `memory`                       | như `counters.driver`                                                   |
| `panel.sessions.cache`                                                                         | `Cache` của ứng dụng                                | bắt buộc với `cache`                                                    |
| `trustedProxies.preset`                                                                        | `cloudflare`, `aws`, `google` (hoặc `gcp`), `azure` | không có: địa chỉ của kết nối là địa chỉ của client                     |
| `trustedProxies.proxies`                                                                       | các địa chỉ và dải CIDR                             | không có                                                                |
| `trustedProxies.rangesDirectory`                                                               | nơi `EdgeRanges.write()` lưu các dải đã làm mới     | các dải đi kèm Shieldon                                                 |

Các driver không cần đối tượng nào từ ứng dụng cũng có thể lấy từ biến môi
trường: `SHIELDON_DB_DRIVER`, `SHIELDON_DB_PATH`, `SHIELDON_DB_PREFIX`,
`SHIELDON_COUNTERS_DRIVER`, `SHIELDON_PANEL_SESSIONS_DRIVER`,
`SHIELDON_PANEL_PATH`, `SHIELDON_PANEL_SECRET_KEY`,
`SHIELDON_PANEL_SESSION_MINUTES` và `SHIELDON_TRUSTED_PROXY_PRESET`. Một khóa
do cấu hình đặt sẽ được ưu tiên hơn biến tương ứng, và biến được ưu tiên hơn
giá trị mặc định: mã nguồn nêu những gì bắt buộc, phần triển khai điền phần
còn lại. Vị trí của cơ sở dữ liệu được tính là một khóa: khi cấu hình đã chỉ
định driver, đường dẫn hoặc kết nối, `SHIELDON_DB_DRIVER` sẽ không được đọc,
và `SHIELDON_DB_PATH` chỉ cung cấp tệp cho một driver `sqlite` mà cấu hình chỉ
định nhưng không kèm tệp. Một biến rỗng, hoặc `panel.secretKey` rỗng, được coi
như chưa đặt. Một cấu hình bị từ chối sẽ nêu tên khóa của nó, và cả tên biến
khi biến đó gây lỗi (`database.connection is required for driver mysql: ...`);
nó không bao giờ hiển thị giá trị có thể chứa bí mật. `console.log(shieldon)`
không hiển thị khóa bí mật: cấu hình đã kiểm tra là riêng tư, và
`shieldon.drivers` cho biết những driver nào đã được chọn.

Dòng lệnh đọc cùng cấu hình đó: một tệp JSON với các khóa giống vậy (`--config
shieldon.json`), hoặc chỉ các biến môi trường. Nó chỉ đọc cơ sở dữ liệu và
`panel.sessions` (cùng các biến `SHIELDON_DB_*` và
`SHIELDON_PANEL_SESSIONS_DRIVER`): khóa bí mật của bảng quản trị và bộ đếm
thuộc về máy chủ, nên một tệp `shieldon.json` dùng chung vẫn hoạt động trên
shell không có chúng. Các session nằm trên bộ nhớ đệm mà lệnh không được cung
cấp sẽ bị bỏ qua; dù vậy, một mật khẩu mới vẫn chấm dứt chúng, vì mỗi session
giữ một dấu vân tay của mật khẩu đã dùng để đăng nhập.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

Một tệp JSON không thể chứa kết nối, nên với MySQL và PostgreSQL, ứng dụng
chạy lệnh từ một script của riêng nó, script này cung cấp kết nối cho lệnh:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## Bảng quản trị (bản xem trước)

Gói đi kèm bảng quản trị của Shieldon 3.x: cùng frontend React với gói PHP,
được build sẵn và phát hành trong gói (không cần chạy công cụ Node nào cho
nó), do gói này phục vụ dưới một đường dẫn trên trang web của bạn, mặc định là
`/shieldon`. Bản xem trước này phục vụ trang đăng nhập, các trang và tệp đã
build của bảng quản trị, việc đăng nhập (mật khẩu, sau đó là mã từ ứng dụng
xác thực hoặc mã khôi phục), trang Account (mật khẩu, xác thực hai yếu tố, mã
khôi phục) và các trang chỉ đọc: các trang Dashboard, Rules, Logs, Audit log,
Users, Settings và System, các trang Edge firewalls (thiết lập cho từng nhà
cung cấp, kiểm tra kết nối, các địa chỉ đang giữ hoặc đang chờ, và các dải địa
chỉ của mạng biên) và trang Rule components (quy trình kiểm tra cùng những gì
sai trong thứ tự của nó, chạy thử một yêu cầu, và các probe quét lỗ hổng kèm
công cụ thử đường dẫn). Các bước kiểm tra tình trạng của trang System là những
bước trong `shieldon:doctor` của gói PHP áp dụng được ở đây: mỗi kho lưu trữ
phản hồi một lần đọc (tài khoản, session, chính sách xác thực hai yếu tố, quy
tắc, nhật ký, nhật ký kiểm toán và trạng thái đồng bộ biên), kho bộ đếm đếm
được, thông tin xác thực đã lưu mở được bằng khóa bí mật, quy trình kiểm tra
của tường lửa dựng được và thứ tự của nó qua được bộ kiểm tra thứ tự, cùng các
cảnh báo khi chưa có Owner (hãy chạy `npx shieldon admin create`), khi bộ đếm
nằm trong bộ nhớ của một tiến trình hoặc một tệp SQLite, khi `edge.dry_run`
đang bật và khi một tường lửa biên trong danh sách chưa đồng bộ lần nào. Việc
thay đổi quy tắc, cài đặt, tài khoản, thành phần và tầng biên từ bảng quản trị
sẽ có trong các bản phát hành tới.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

Với Express hoặc connect: `app.use(shieldonPanelMiddleware(panel))`,
middleware này chuyển tiếp mọi yêu cầu nằm ngoài đường dẫn của bảng quản trị.
Hãy đưa cho bảng quản trị `visitors` của tường lửa (một `VisitorFactory` với
các proxy tin cậy của bạn) để cả hai thấy cùng một địa chỉ client; trang Edge
hiển thị preset của factory do `VisitorFactory.forEdge()` dựng
(`Shieldon.panelOptions()` cung cấp factory đã cấu hình).

Trang Rule components hiển thị và sắp xếp quy trình kiểm tra riêng của tường
lửa: hãy đưa cho bảng quản trị `ArrangedPipeline` mà tường lửa chạy dưới dạng
`pipeline` (`Shieldon.panelOptions()` làm sẵn việc này), và thứ tự cùng các
công tắc mà trang lưu lại sẽ có hiệu lực từ yêu cầu kế tiếp. Các bước, thành
phần (`ComponentRepository`: `SqlComponentRepository` trên cơ sở dữ liệu,
`InMemoryComponentRepository` trong bộ nhớ), `traps` và `routes` của honeypot
đều là của quy trình kiểm tra, và cũng được dùng cho lần chạy thử và công cụ
thử probe; khi đó bảng quản trị đọc cài đặt của quy trình kiểm tra, nên hãy bỏ
`settings` và `staticSettings` của nó ra. Một `InspectionPipeline` dựng thủ
công chỉ được mô tả ở đó: thứ tự và công tắc không tác động tới nó, và trang
System sẽ cảnh báo điều này; hãy đưa cho bảng quản trị `components`, `traps`
và `routes` của quy trình kiểm tra đó để nó liệt kê chúng và chạy chúng trong
lần chạy thử.

Bảng quản trị có tài khoản riêng. Owner đầu tiên chỉ được tạo trên dòng lệnh,
không bao giờ qua web:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

Mật khẩu được hỏi hai lần mà không hiển thị ra màn hình (`--password-stdin` sẽ
đọc nó từ đầu vào chuẩn thay thế, dành cho script). Lệnh này cũng đọc cấu hình
trong "Chọn kho lưu trữ" (`--config shieldon.json`, các biến `SHIELDON_DB_*`,
hoặc script riêng của ứng dụng với `shieldonCli()` cho MySQL và PostgreSQL),
hoặc một module có default export là các tùy chọn của bảng quản trị, hay một
hàm trả về các tùy chọn đó: khi ấy lệnh dùng `accounts` (cùng `sessions`,
`hasher`) của nó. `npx shieldon admin --help` liệt kê mọi tác vụ và tùy chọn.
Mật khẩu được băm bằng PBKDF2-HMAC-SHA256 với 600 000 vòng lặp. Mật khẩu mới
chấm dứt mọi session đã đăng nhập bằng mật khẩu cũ, trong bất kỳ kho nào máy
chủ dùng để lưu session (kể cả bộ nhớ của chính nó): mỗi session giữ một dấu
vân tay của hàm băm mật khẩu đã dùng khi đăng nhập, và bảng quản trị kiểm tra
nó ở mỗi yêu cầu.

Việc đăng nhập tuân theo hợp đồng (contract) của bảng quản trị: mật khẩu sai
bị giới hạn theo tên người dùng và địa chỉ (5 lần mỗi phút) và theo địa chỉ
(20), mã sai bị giới hạn theo tài khoản (5 lần mỗi phút từ một địa chỉ, 15 lần
trong 15 phút từ mọi địa chỉ); đặt mật khẩu mới cần mật khẩu hiện tại trong
cùng yêu cầu; bật hoặc tắt xác thực hai yếu tố và tạo mã khôi phục mới cần mật
khẩu (hoặc một mã) được nhập trong vòng 15 phút gần nhất. Mọi lần đăng nhập và
sự kiện tài khoản đều được ghi vào nhật ký kiểm toán, được liệt kê trên trang
Audit log, và mỗi thay đổi do `shieldon admin` thực hiện (create, password,
reset-2fa) cũng vậy, được ghi là thay đổi từ dòng lệnh: `SqlAuditStore` lưu nó
trong bảng `panel_audit` (do `PanelSqlSchema` tạo), `InMemoryAuditStore` lưu
trong bộ nhớ của tiến trình này, tối đa 10 000 mục mới nhất. Tùy chọn `audit`
và các kiểu của nó còn ở mức thử nghiệm cho tới khi nhật ký kiểm toán của bảng
quản trị hoàn thiện: chúng có thể thay đổi trong một bản phát hành minor. Với
`Shieldon.create()`, `panelOptions()` cung cấp mọi kho lưu trữ này từ cấu
hình, cùng `ArrangedPipeline` của tường lửa và `visitors` của nó, nên trang
Edge hiển thị preset của `trustedProxies`. Các trang nói về gói này bằng cả 15
ngôn ngữ (cài đặt tĩnh và quy trình kiểm tra của ứng dụng, các lệnh `npx
shieldon`, Node.js), chứ không nói về `config/shieldon.php`, `.env` hay `php
artisan` của gói PHP, trừ ba ngoại lệ mà frontend viết trong các component
thay vì trong thông điệp, và hợp đồng sẽ giải quyết ở một giai đoạn sau: cho
tới khi Owner đầu tiên tồn tại, gợi ý thiết lập trên trang đăng nhập ghi `php
artisan shieldon:admin create` (hãy chạy `npx shieldon admin create` ở trên
thay thế); còn đường dẫn cấu hình dự phòng của trang System và lệnh cài đặt
MCP của trang API keys (những trang hoặc trạng thái mà bản chuyển thể này chưa
phục vụ) ghi `config/shieldon.php` và `composer require laravel/mcp`.
[PANEL.md](../PANEL.md) liệt kê chúng. [PANEL.md](../PANEL.md) cho biết
frontend được sao chép từ kho mã PHP và build như thế nào, và máy chủ này khác
máy chủ PHP ở những điểm nào.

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

Trang tài liệu nằm trong `docs/`: chạy `npm run docs:dev` tại đó để khởi
chạy trang, và `npm run docs:check -- <code>` để kiểm tra một bản dịch.

## Tác giả

Phát triển bởi **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (Tiếng Việt)](https://terryl.in/vi/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## Giấy phép

MIT, xem [LICENSE](../LICENSE).
