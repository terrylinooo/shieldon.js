# Middleware

[Tất cả tài liệu](README.md)

Shieldon không cần gì ngoài Node.js. Bạn tự tạo các bước, các kho lưu trữ và `Firewall` ([Cài đặt](installation.md)), rồi đặt chúng phía trước máy chủ bằng middleware. Trang này trình bày ba dạng của middleware, mọi tùy chọn, những gì nó làm với một yêu cầu bị chặn và với biểu mẫu thử thách, điều gì xảy ra khi một kho lưu trữ gặp lỗi, và cách tự xử lý phán quyết. Với Express, Fastify, Koa và các framework khác, xem [Framework](frameworks.md).

## Ba dạng {#three-forms}

- `shieldonHandler(options, listener)` bọc một request listener của `node:http`.
- `shieldonMiddleware(options)` là cùng chức năng đó dưới dạng middleware connect / Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` là thứ mà cả hai dạng trên gọi tới, dành cho mọi framework cung cấp `req` và `res` của Node. Nó resolve thành `true` khi đã tự trả lời yêu cầu, và `false` khi yêu cầu được chuyển tiếp tới ứng dụng của bạn.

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

## Tùy chọn {#options}

| Tùy chọn         | Mặc định                        | Chức năng                                                                                                                                                                                                                                                           |
| ---------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (bắt buộc)                      | `Firewall` kiểm tra mọi yêu cầu.                                                                                                                                                                                                                                    |
| `visitors`       | `new VisitorFactory()`          | Tạo `Visitor`: các proxy tin cậy, hoặc `VisitorFactory.forEdge()`.                                                                                                                                                                                                  |
| `captcha`        | không có                        | CAPTCHA mà khách truy cập bị thử thách phải giải. Truyền cùng với `resolve`, hoặc không truyền cả hai (chỉ truyền một sẽ ném lỗi): nếu không có chúng, khách truy cập bị thử thách sẽ nhận trang từ chối cho đến khi lệnh cấm kết thúc.                             |
| `resolve`        | không có                        | Một `ResolveChallenge`: kiểm tra câu trả lời, gỡ lệnh cấm tạm thời, đặt lại số lượt đếm.                                                                                                                                                                            |
| `challengePath`  | `'/shieldon/challenge'`         | Nơi biểu mẫu thử thách gửi tới. Middleware tự trả lời yêu cầu POST tại đó.                                                                                                                                                                                          |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Số lần gửi biểu mẫu thử thách mà một client (một địa chỉ IPv4, hoặc một dải IPv6 /64; `ipv6Prefix` đặt số bit) được phép thực hiện trong mỗi cửa sổ thời gian, giống `throttle:10,1` của gói PHP; vượt quá sẽ nhận 429 kèm Retry-After. `null` sẽ tắt giới hạn này. |
| `counters`       | một kho trong tiến trình        | `CounterStore` dùng để đếm giới hạn thử thách. Hãy truyền kho dùng chung của bạn (`SqlCounterStore`, ...) khi ứng dụng chạy nhiều tiến trình.                                                                                                                       |
| `clock`          | `new SystemClock()`             | Đồng hồ của giới hạn thử thách.                                                                                                                                                                                                                                     |
| `sessionId`      | không có                        | `(req) => string \| null`: session của khách truy cập, dùng cho các bộ lọc session.                                                                                                                                                                                 |
| `locale`         | `'en'`                          | Ngôn ngữ của các trang và CAPTCHA (một giá trị hoặc `(req, res) => value`), đồng thời đặt `dir="rtl"` cho tiếng Ả Rập, tiếng Do Thái, tiếng Ba Tư, ...                                                                                                              |
| `nonce`          | không có                        | Nonce Content-Security-Policy của trang (một giá trị hoặc một hàm), được gắn vào `<style>` của trang và các script của CAPTCHA.                                                                                                                                     |
| `texts`          | Tiếng Anh                       | Văn bản trang đã dịch, với khóa theo `PAGE_TEXTS` (một giá trị hoặc một hàm).                                                                                                                                                                                       |
| `captchaTexts`   | Tiếng Anh                       | Văn bản CAPTCHA đã dịch (`image.label`, `pow.working`, ...; xem `FormOptions`).                                                                                                                                                                                     |
| `contactUrl`     | không có                        | Một liên kết cho khách truy cập cho rằng mình bị chặn nhầm: một URL http(s) hoặc mailto, hoặc một đường dẫn; mọi giá trị khác sẽ ném lỗi.                                                                                                                           |
| `showReason`     | `false`                         | Hiển thị mã lý do (`minutely_limit`, ...) trên các trang và trong JSON.                                                                                                                                                                                             |
| `maxBodyBytes`   | `65536`                         | Kích thước lớn nhất của biểu mẫu thử thách được đọc; biểu mẫu lớn hơn sẽ nhận 413.                                                                                                                                                                                  |
| `skip`           | không có                        | `(req) => boolean`: các yêu cầu mà tường lửa bỏ qua, chẳng hạn health check.                                                                                                                                                                                        |
| `onError`        | một phản hồi 500 trống          | Chỉ dành cho `shieldonHandler`: việc cần làm khi tường lửa hoặc một kho lưu trữ gặp lỗi. `shieldonMiddleware` thay vào đó gọi `next(error)`.                                                                                                                        |

## Middleware làm gì {#what-the-middleware-does}

- **Tường lửa đóng khi lỗi (fail closed).** Khi một kho lưu trữ gặp lỗi, yêu cầu không được cho đi qua mà không kiểm tra: `shieldonHandler` trả về 500 (và ghi tên cùng thông báo của lỗi, không bao giờ ghi thông tin bí mật, ra standard error), middleware connect chuyển lỗi cho `next(error)`, và `Shield.handle()` reject trước khi bất cứ thứ gì được gửi đi.
- **Biểu mẫu thử thách** gửi tới `challengePath`, với một trường ẩn `return` chứa trang đã được yêu cầu. Bất cứ thứ gì có thể dẫn ra khỏi trang web (`//host`, một scheme, một dấu gạch chéo ngược) sẽ được chuyển về `/` thay thế, để biểu mẫu không trở thành open redirect. Một CAPTCHA được giải đúng sẽ trả về 303 tới trang đó (hoặc `{"passed": true, "redirect": ...}` cho client JSON), câu trả lời sai sẽ hiển thị lại trang với 422 và một CAPTCHA mới, còn khách truy cập bị cấm vĩnh viễn sẽ nhận trang từ chối mà CAPTCHA không hề được kiểm tra. Biểu mẫu được đọc từ yêu cầu (`application/x-www-form-urlencoded`), hoặc từ `req.body` khi một body parser đã chạy trước.
- **Biểu mẫu thử thách bị giới hạn tốc độ.** Mọi yêu cầu POST tới `challengePath` đều được tính vào `challengeLimit` của client (mặc định 10 lần mỗi phút, giống `throttle:10,1` của gói PHP), bất kể trình điều khiển CAPTCHA là gì. Nếu không có giới hạn này, một công cụ giải tự động có thể giải, được cho vào lại với số lượt đếm đã được đặt lại, rồi lặp lại, và các trình điều khiển reCAPTCHA và Turnstile sẽ gọi tới Google hoặc Cloudflare một lần cho mỗi lần gửi. Khi vượt giới hạn, client nhận 429 kèm Retry-After và nội dung gửi lên không được kiểm tra. Hãy luôn bật giới hạn này; khi chạy nhiều tiến trình, hãy truyền `counters` dùng chung để chúng đếm chung với nhau.
- **Các trang không bao giờ được lưu đệm** (`Cache-Control: no-store, private`), và chỉ hiển thị `Verdict.visibleContext()`: thời gian lệnh cấm kéo dài và vị trí trong hàng đợi.
- **Một lần cho mỗi yêu cầu.** Một yêu cầu chỉ đi qua tường lửa một lần, ngay cả khi có hai lớp cùng dùng middleware.
- **Style của CAPTCHA.** Trình điều khiển có style (câu đố thanh trượt) sẽ được tự động đưa style vào thẻ `<style>` của trang.
- **Chạy nó đầu tiên**, trước các route và tệp tĩnh, và ở mọi yêu cầu: probe quét lỗ hổng và honeypot chỉ thấy những gì đến được chúng.

## Đọc phán quyết {#reading-the-verdict}

`verdictOf(req)` trả về phán quyết của một yêu cầu đã được tường lửa cho qua, chẳng hạn để ghi nhật ký hoặc để bỏ qua một số xử lý với trình thu thập dữ liệu đáng tin cậy; giá trị là `undefined` với yêu cầu mà tường lửa chưa kiểm tra:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Tự xử lý phán quyết {#answering-the-verdict-yourself}

Để dùng các trang của riêng bạn, hãy bỏ qua middleware: tạo `Visitor` bằng một `VisitorFactory`, hỏi `Firewall`, rồi xử lý phán quyết:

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

Khách truy cập bị thử thách cần một biểu mẫu: `captcha.form(visitor, options)` trả về các trường của biểu mẫu, và `resolve.run(visitor, captcha, input)` kiểm tra câu trả lời được gửi lên, gỡ lệnh cấm tạm thời và đặt lại số lượt đếm. Hãy tự giới hạn tốc độ cho đường dẫn đó; middleware làm tất cả những việc này thay cho bạn.

## Xem thêm {#see-also}

- [Framework](frameworks.md).
- [Cách hoạt động](how-it-works.md): các bước và phán quyết.
- [Cấu hình](configuration.md#pages-and-translations): bản dịch của các trang.
