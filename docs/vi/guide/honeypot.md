# Honeypot

[Tất cả tài liệu](README.md)

Các trình quét thường trích xuất endpoint API từ script của trang web rồi gửi
yêu cầu thử chúng. Honeypot tạo sẵn một vài endpoint cho chúng tìm thấy: các
URL mồi nhử trông giống endpoint thanh toán, đơn hàng và tài khoản, được giấu
trong mã JavaScript đã build của bạn, mà không một người thật nào từng truy
cập. Trang này trình bày điều gì xảy ra khi một URL như vậy bị yêu cầu, các
yêu cầu bị từ chối nhưng không bị cấm, cách thiết lập bẫy, và cách duy trì
hoạt động của chúng.

![Honeypot: TrapGenerator ghi các đường dẫn mồi nhử vào shieldon-honeypot.json; quá trình build của bạn đưa mã mồi nhử chứa các đường dẫn đó vào JavaScript đã build; trình quét yêu cầu một URL mồi nhử sẽ bị từ chối và cấm, trong khi yêu cầu cross-site từ trình duyệt mặc định bị từ chối nhưng không bị cấm.](../../images/honeypot.svg)

## Tác dụng của một bẫy {#what-a-trap-does}

Mọi yêu cầu tới một bẫy, với bất kỳ phương thức nào, đều bị từ chối và địa
chỉ đó bị cấm trong `banSeconds` (86.400, tức một ngày; `null` để cấm vĩnh
viễn, đồng thời đẩy lệnh cấm lên [tường lửa biên](edge-firewalls.md); lệnh
cấm có thời hạn chỉ nằm trong ứng dụng). Lý do của phán quyết là `honeypot`,
và lệnh cấm được phát [cảnh báo](alerts.md) dưới dạng `honeypot_ban`.

Bước này chỉ yêu cầu cấm: hãy truyền cho `Firewall` một `RequestedBans` để
lưu lệnh cấm. Nếu không có, mỗi yêu cầu tới bẫy chỉ bị từ chối, không hơn.

## Các lượt truy cập không bị cấm {#hits-that-do-not-ban}

Một số lượt truy cập bị từ chối nhưng không bị cấm, để không ai có thể lợi
dụng honeypot chống lại chính khách truy cập của bạn:

- Yêu cầu từ trình duyệt không phải do script của chính trang web gọi: chỉ
  những yêu cầu có `Sec-Fetch-Site` là `same-origin` (hoặc `none`),
  `Sec-Fetch-Dest` là `empty`, `Sec-Fetch-Mode` là `cors` (hoặc
  `same-origin`) và không có `Sec-Purpose` mới bị cấm. Thẻ `<img>` trên một
  trang web khác trỏ vào bẫy, một liên kết tới bẫy, hay `<a ping>` hoặc
  `<link rel=prefetch>` trong HTML do người dùng của bạn đăng lên sẽ không làm
  ai bị cấm. Một yêu cầu không có header nào trong số này (trình quét, script,
  client dòng lệnh) sẽ bị cấm, trừ khi nó gửi `Sec-Purpose` (prefetch hoặc
  prerender).

  Các header này chỉ là lời khai của client: một trình quét gửi
  `Sec-Fetch-Site: cross-site` trong mọi yêu cầu sẽ thoát khỏi lệnh cấm. Từng
  yêu cầu của nó tới bẫy vẫn bị từ chối, nhưng địa chỉ của nó không bị cấm trên
  phần còn lại của trang web. Để vẫn cấm nó, hãy truyền `banCrossSite: true`:
  khi đó một yêu cầu khai `Sec-Fetch-Site: cross-site` hoặc `same-site` sẽ bị
  cấm bất kể các header khác nói gì. Cái giá phải trả chính là kiểu tấn công
  mà chế độ mặc định ngăn chặn: bất kỳ trang nào khách truy cập của bạn mở đều
  có thể đặt một bẫy vào thẻ `<img>` và khiến họ bị cấm. Bẫy được giấu trong
  script của bạn, nên một trang phải đọc bundle của bạn mới tìm ra; xem
  [Cấm các yêu cầu được tạo cho trang web khác](cross-site-bans.md).

- Địa chỉ nội bộ (loopback, mạng riêng, CGNAT). Phía sau một proxy mà
  `VisitorFactory` không tin cậy, mọi client đều trông giống proxy; cấm nó
  đồng nghĩa với cấm tất cả mọi người. Hãy thiết lập tin cậy proxy trước (xem
  [Cài đặt](installation.md#behind-a-cdn-or-a-load-balancer)).

## Thiết lập {#setting-it-up}

1. Tạo tệp bẫy một lần và giữ nó cùng ứng dụng (commit nó, hoặc ghi trên máy
   chủ và giữ lại qua các lần triển khai):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Đoạn mã này ghi ra các đường dẫn như `/api/v2/orders/8507519/refund` hoặc
   `/api/internal/invoices/9447806/pdf`, cùng định dạng với
   `shieldon-honeypot.json` của gói PHP. Truyền `allowed: (path) => boolean`
   cho `generate()` để loại bỏ những đường dẫn mà một route của ứng dụng đang
   trả lời.

2. Đặt `HoneypotRule` vào quy trình kiểm tra, bên dưới quy tắc IP và quy tắc
   lưu trữ, và truyền cho `Firewall` một `RequestedBans`:

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. Đưa các bẫy vào script đã build của bạn, nơi trình quét tìm endpoint.
   `(await traps.load())?.traps` liệt kê chúng (`null` khi tệp không tồn tại
   hoặc không dùng được); mỗi `Trap` có một `path` và một `name` đọc giống tên
   của endpoint (`ordersRefund`). Hãy ghi chúng vào một module mà front-end
   import để lấy side effect, nhờ đó bundler sẽ giữ lại nó:

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   Đoạn mã này không bao giờ được gọi: nó không chạy gì và không gửi yêu cầu
   nào.

4. Triển khai, và cho mọi yêu cầu đi qua tường lửa, với bất kỳ phương thức
   nào: bẫy không khớp với route nào của bạn, nên middleware phải chạy trước
   trang 404 của router.

## Quản lý các bẫy {#managing-the-traps}

`await traps.problem()` cho biết vì sao một tệp bẫy không dùng được, hoặc trả
về `null`; `await traps.exists()` cho biết tệp có tồn tại hay không. Để thay
mới các bẫy, hãy ghi một tệp mới, build lại front-end và triển khai cả hai cùng
lúc. Bước này đọc tệp bẫy mới hoặc đã chỉnh sửa ở yêu cầu tiếp theo (một lần
`stat()` cho mỗi yêu cầu, và phân tích lại khi tệp thay đổi). Khi không có tệp
bẫy, bước này cho tất cả mọi người đi qua.

Tệp là JSON thuần, nên bạn cũng có thể sửa tay các đường dẫn; một đường dẫn
phải gồm từ hai đến mười hai đoạn chứa chữ cái, chữ số, `.`, `_`, `~` và `-`.
Yêu cầu được so khớp ở dạng chữ thường, nên `/API/V2/...` chính là bẫy
`/api/v2/...`.

## Vị trí trong thứ tự {#where-it-sits-in-the-order}

Hãy giữ `HoneypotRule` bên dưới quy tắc IP, quy tắc lưu trữ và trình thu thập
dữ liệu đáng tin cậy ([bộ kiểm tra thứ tự](rule-components.md#the-order-check)
sẽ cảnh báo nếu không): một địa chỉ được cho phép và một trình thu thập dữ
liệu đáng tin cậy, vốn kết xuất script và có thể đi theo URL mà nó tìm thấy,
sẽ bỏ qua bước này.

Một client khai user agent của trình thu thập dữ liệu mà bước trình thu thập
dữ liệu đáng tin cậy không xác minh được (đã hết hạn mức tra cứu, hoặc DNS bị
lỗi) sẽ bị cấm tối đa 10 phút khi bạn truyền `crawlers`; nếu không truyền, hoặc
không có bước trình thu thập dữ liệu đáng tin cậy nào bên trên từ chối kẻ giả
mạo, thì không có gì kiểm tra lời khai đó, và nó bị cấm như bất kỳ ai. Một
khách truy cập đang bị cấm tạm thời sẽ nhận trang thử thách khi chạm vào bẫy,
giống như trên mọi trang khác: lệnh cấm đến sau lệnh cấm tạm thời. Hãy cho
phép các công cụ giám sát và trình quét bảo mật của riêng bạn trước khi trỏ
chúng vào trang web.

## Xem thêm {#see-also}

- [Probe quét lỗ hổng](scanner-probes.md): bước còn lại cấm client vì một URL
  mà không khách truy cập nào yêu cầu.
- [Cấm các yêu cầu được tạo cho trang web khác](cross-site-bans.md).
