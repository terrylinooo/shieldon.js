# Trình điều khiển CAPTCHA

[Tất cả tài liệu](README.md)

Khách truy cập bị thử thách sẽ nhìn thấy một trang có CAPTCHA. Giải đúng sẽ gỡ
bỏ lệnh cấm tạm thời của họ và đặt lại số lượt đếm của các bộ lọc, để yêu cầu tiếp
theo đi qua. Hãy truyền cho middleware một trình điều khiển qua `captcha`, kèm
một `ResolveChallenge` qua `resolve`.

## Chọn trình điều khiển {#choosing-a-driver}

| Trình điều khiển           | Khách truy cập làm gì                                                            | Bên thứ ba  |
| -------------------------- | -------------------------------------------------------------------------------- | ----------- |
| `ImageCaptcha`             | Nhập các ký tự trong một hình ảnh.                                               | Không.      |
| `ProofOfWorkCaptcha`       | Không làm gì: trình duyệt tính toán trong giây lát rồi tự gửi biểu mẫu.          | Không.      |
| `SliderCaptcha`            | Kéo mảnh ghép vào ô trống của một bức ảnh (hoặc dùng các phím mũi tên).          | Không.      |
| `ReCaptcha`, `ReCaptchaV3` | Đánh dấu vào hộp kiểm của Google, hoặc không làm gì (v3 chấm điểm ở chế độ nền). | Google.     |
| `Turnstile`                | Thường không cần làm gì; Cloudflare tự quyết định.                               | Cloudflare. |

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

- Hình ảnh và câu đố thanh trượt được vẽ mà không cần thư viện xử lý ảnh nào:
  chỉ một phông chữ bitmap và một bộ mã hóa PNG dựa trên `node:zlib`. Ảnh nền
  của thanh trượt phải là tệp PNG không xen kẽ (non-interlaced) (kích thước
  khoảng gấp đôi câu đố là đủ), trừ khi bạn truyền một `codec`: một
  `SliderImageCodec` dựa trên thư viện xử lý ảnh bạn đang dùng, có thể đọc
  JPEG, GIF, WebP hoặc bất kỳ ảnh nền nào khác thành các byte RGBA và có thể
  gửi ảnh trở lại dưới dạng JPEG:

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

  Ảnh nền mà codec đọc sẽ được giải mã một lần cho mỗi tiến trình và không
  được lưu trong `cacheDirectory`.

- reCAPTCHA và Turnstile xác minh thông qua `FetchFormPoster` dựa trên
  `fetch` toàn cục, có thời gian chờ và từ chối chuyển hướng. Với
  `ReCaptchaV3`, một khách truy cập có điểm dưới `minScore` (0.5) sẽ không có
  câu đố dự phòng, nên đừng chỉ dựa vào nó cho những trang mà người dùng bắt
  buộc phải truy cập được.
- Mỗi lần gửi câu trả lời reCAPTCHA hoặc Turnstile tốn một yêu cầu tới Google
  hoặc Cloudflare. Giới hạn thử thách của middleware (mặc định 10 lần gửi mỗi
  phút cho mỗi client) ngăn một client gửi ồ ạt yêu cầu tới nhà cung cấp qua
  đường dẫn thử thách; đừng tắt nó khi dùng các trình điều khiển này. Nếu bạn
  tự xử lý biểu mẫu thử thách bằng mã của mình thay vì middleware, hãy đặt một
  bộ giới hạn tần suất phía trước nó.
- Các script của nhà cung cấp phải được cho phép trong Content-Security-Policy
  của bạn; hãy truyền nonce của trang cho middleware qua `nonce`.

## Token tự lưu trữ {#self-hosted-tokens}

Ba trình điều khiển tự lưu trữ (self-hosted) không lưu session: biểu mẫu mang
theo một token gắn với IP của khách truy cập, chỉ có giá trị cho một lần thử
và được tiêu thụ trong kho bộ đếm, đồng thời được ký bằng khóa bí mật bạn cung
cấp. Khi chạy trên nhiều máy chủ, mỗi máy chủ cần cùng một khóa bí mật và cùng
một kho bộ đếm.

## Proof of work {#proof-of-work}

Trang công bố giá trị SHA-256 của một salt ngẫu nhiên và một con số bí mật,
và một script trong trình duyệt thử lần lượt các con số cho đến khi tìm ra nó,
rồi gửi biểu mẫu; máy chủ kiểm tra câu trả lời chỉ bằng một lần băm. Script
được nhúng trực tiếp vào trang; không có tệp bên ngoài, cookie hay theo dõi
nào.

Điều nó chứng minh là client có chạy JavaScript; mục đích không phải là đốt
CPU. Một trình giải tự động bằng script chỉ tốn vài mili giây cho mỗi token, và
giải xong là thử thách được gỡ bỏ. Giới hạn thử thách của middleware (mặc định
10 lần gửi mỗi phút cho mỗi client; `challengeLimit` trong
[các tùy chọn của middleware](middleware.md#options)) giới hạn tần suất một
scraper có thể làm điều đó; nếu cần chặt hơn, hãy dùng hình ảnh, Turnstile
hoặc reCAPTCHA. `maxNumber` đặt độ khó (từ 1.000 đến 10.000.000); với giá trị
mặc định 250.000, trường hợp xấu nhất mất khoảng 0,3 giây trên trình duyệt máy
tính và 1 đến 3 giây trên điện thoại.

## Câu đố thanh trượt {#slider-puzzle}

Một ô trống hình mảnh ghép được cắt ra khỏi bức ảnh, và khách truy cập kéo
mảnh ghép vào đó bằng chuột, ngón tay hoặc bút, hoặc di chuyển nó bằng các
phím mũi tên rồi nhấn Enter. Ưu điểm của nó so với hình ảnh chỉ là dễ dùng
trên màn hình cảm ứng, không hơn: một script đoán mò sẽ vượt qua khoảng 5% số
lần thử, ô trống có thể được tìm ra bằng so khớp mẫu (template matching), và
các phép kiểm tra thao tác kéo được thực hiện bởi chính trình duyệt của khách
truy cập. Thứ thực sự kìm hãm script là **giới hạn số lần trượt**: sau
`maxMisses` câu trả lời sai (3), client phải chờ tối đa `missWindow` giây
(600). Mọi người dùng chung một địa chỉ được tính là một client, nên một khách
truy cập trên địa chỉ dùng chung có thể bị khóa vì những lần trượt của người
khác; `maxMisses: 0` sẽ tắt giới hạn này.

Trình điều khiển có các style riêng (`hasStyles(captcha)`); middleware đặt
chúng vào thẻ `<style>` của trang. Một bản sao của mỗi ảnh nền, được thu
phóng về kích thước gấp đôi câu đố, được giữ trong tiến trình và, nếu có
`cacheDirectory`, trên đĩa, chỉ chủ sở hữu mới đọc được.

## Bản dịch {#translations}

Văn bản của mọi trình điều khiển được đặt khóa theo trình điều khiển
(`noscript`, `image.label`, `pow.working`, `slider.hint`, ... xem
`FormOptions`); hãy truyền bản dịch qua `captchaTexts` của middleware, và ngôn
ngữ của nó qua `locale`.

## Trình điều khiển của riêng bạn {#your-own-driver}

Triển khai `CaptchaInterface`: `form(visitor, options)` trả về các trường của
biểu mẫu dưới dạng HTML (mọi giá trị đều được escape), `verify(visitor, input)`
cho biết các trường được gửi lên có giải đúng hay không; cả hai đều có thể là
async. Mọi lỗi phải được coi là thất bại, không bao giờ là vượt qua. Trình điều
khiển nào có biểu mẫu cần style thì có thêm phương thức `styles()`.

## Xem thêm {#see-also}

- [Middleware](middleware.md#what-the-middleware-does): biểu mẫu thử thách.
- [Cách hoạt động](how-it-works.md#verdicts).
