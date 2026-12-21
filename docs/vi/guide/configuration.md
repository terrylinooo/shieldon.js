# Cấu hình

[Tất cả tài liệu](README.md)

Shieldon không có tệp cấu hình: bạn tạo từng bước, kho lưu trữ và hành động cùng các tùy chọn của chúng, bằng mã, một lần khi khởi động. Trang này liệt kê các tùy chọn của từng bước, cho biết những cài đặt nào có thể thay đổi khi chạy và cách xếp chúng chồng lên cấu hình tĩnh của bạn, mô tả các hành động cấm, cho phép và đặt lại, và trình bày các trang hiển thị cho khách truy cập cùng bản dịch của chúng. Các tùy chọn riêng của middleware nằm trong [Middleware](middleware.md#options).

## Các bước {#the-stages}

Mỗi bước nhận các tùy chọn dưới dạng một object. Mọi tùy chọn đều có giá trị mặc định, nên `{}` (hoặc không truyền gì) đều hoạt động, ngoại trừ các kho lưu trữ và trình phân giải mà một bước cần.

| Bước                 | Cách tạo                                                 | Tùy chọn (mặc định)                                                                                                                                                                                            |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: địa chỉ và dải CIDR (không có); `denyAll`: từ chối mọi địa chỉ không được cho phép (`false`).                                                                                                 |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Một `Escalation` để bật cơ chế leo thang (không có): `attempts` (10), `within` (5), `resetAfter` (1.800).                                                                                                      |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` để không giới hạn), `rememberVerified` (3.600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86.400; `null` để cấm vĩnh viễn), `crawlers` (không có), `banCrossSite` (`false`). Xem [Honeypot](honeypot.md).                                                                                  |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86.400; `null` để cấm vĩnh viễn), `banAfter` (3), `banWindow` (600), `crawlers` (không có), `banCrossSite` (`false`), `routes` (không có). Xem [Probe quét lỗ hổng](scanner-probes.md).          |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: các đoạn user agent (không có); `denyEmpty` (`false`).                                                                                                                                                 |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: tên header ánh xạ tới một hoặc nhiều đoạn giá trị (không có); `require`: các header mà mọi yêu cầu phải gửi (không có).                                                                                |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: các tên miền (không có); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                 |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (mỗi giới hạn bị tắt khi bỏ trống hoặc là `null`); `ipv6Prefix` (64).                                                                                            |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3.600), `ipv6Prefix` (64). Xem [Cookie JavaScript](javascript-cookie.md).                                                                               |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                             |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                              |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1.000), `period` (được tính là trực tuyến trong 300 giây sau yêu cầu cuối cùng), `ipv6Prefix` (64).                                                                                                   |

Trình phân giải của `TrustedBotRule` và `RdnsRule` là một `HostnameResolver`: `new CachedResolver(new SystemResolver(), cache)` tra cứu DNS qua `node:dns` có thời gian chờ và lưu đệm kết quả trong bất kỳ `Cache` nào. `Firewall` nhận `temporaryBans` (`new TemporaryBans(rules, clock, 3600)`), `requestedBans` (`new RequestedBans(rules, clock, { counters })`), `events` và `clock`. Một tùy chọn nằm ngoài phạm vi sẽ ném `InvalidArgumentError` khi bước được tạo, nên lỗi gõ nhầm sẽ thất bại ngay lúc khởi động thay vì khi đang xử lý một yêu cầu.

## Cài đặt khi chạy {#run-time-settings}

Bảng quản trị của gói PHP có thể thay đổi một số tùy chọn mà không cần triển khai lại. Bảng quản trị là một phần của tích hợp Laravel và không được chuyển sang, nhưng những gì nó gọi thì có: các cài đặt, schema của chúng và các hành động. Hãy tự xây dựng màn hình quản trị, CLI hoặc API của riêng bạn dựa trên chúng.

`Settings.resolve(staticConfig, stored, schema)` xếp các cài đặt đã lưu (một `SettingsRepository`) chồng lên cấu hình tĩnh của bạn, lồng nhau theo từng đoạn của khóa, và định kiểu mọi khóa mà schema biết: một chuỗi từ biến môi trường như `"60"` trở thành `60`, `"false"` trở thành `false`. Một giá trị không phù hợp với cài đặt của nó sẽ bị từ chối bằng `InvalidSettingError` nêu tên cài đặt (`error.key`), thay vì bị bỏ qua, để một kho lưu trữ bị sửa tay không bao giờ âm thầm làm suy yếu tường lửa.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` liệt kê các khóa mà quản trị viên được phép thay đổi (danh sách IP, giới hạn của các bộ lọc, lệnh cấm, lệnh cấm của honeypot và probe, tên trình điều khiển CAPTCHA, các trang, thời gian lưu giữ nhật ký, các loại cảnh báo, thiết lập biên và thứ tự của quy trình kiểm tra). Bất cứ thứ gì chỉ định một lớp, một kết nối hoặc một tệp đều được cố ý giữ tĩnh. Bạn có thể thêm khóa của riêng mình; xem [Mở rộng](extending.md#your-own-settings).
- `UpdateSettings` kiểm tra toàn bộ kết quả trước khi ghi bất cứ thứ gì (một khoảng giá trị sai kiểu, các cửa sổ leo thang bị đảo ngược), và chuyển nó cho callback `check` của bạn để kiểm tra những điều chỉ ứng dụng của bạn mới biết. Không có gì được ghi hoặc thông báo khi một giá trị bị từ chối.
- Các cài đặt cung cấp dữ liệu cho các bước của bạn: đọc chúng khi tạo các bước (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`), và tạo lại quy trình kiểm tra khi `SettingsUpdated` báo rằng chúng đã thay đổi.
- **Thông tin xác thực.** Các khóa bí mật của nhà cung cấp biên (`edge.providers.cloudflare.api_token`, ...) có thể được lưu, được niêm phong bởi một `SecretBox` mà bạn truyền cho `UpdateSettings` dưới dạng `secrets`; nếu không có nó, chúng sẽ bị từ chối. `await settings.secret(key, box)` mở một giá trị thành một `Secret`. `SecretBox` gồm hai phương thức, `seal()` và `open()`, chẳng hạn AES-256-GCM với `node:crypto` và một khóa lấy từ trình quản lý bí mật của bạn; một `open()` không thể xác thực một giá trị sẽ ném `UnreadableSecretError.sealedElsewhere()`, với thông báo nêu tên cài đặt, không bao giờ nêu giá trị.

## Hành động {#actions}

Mỗi hành động là một lớp có một phương thức `run()`, nhận các kho lưu trữ và, tùy chọn, một `EventDispatcher` để nắm được những gì nó đã làm:

| Hành động          | Chức năng                                                                                                 | Sự kiện           |
| ------------------ | --------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Cấm một địa chỉ, trong `seconds` hoặc vĩnh viễn. CAPTCHA không thể gỡ bỏ. Thay thế lệnh cho phép nếu có.  | `IpBanned`        |
| `UnbanIp`          | Gỡ lệnh cấm của một địa chỉ, tạm thời hoặc vĩnh viễn; giữ nguyên lệnh cho phép.                           | `IpUnbanned`      |
| `AllowIp`          | Cho phép một địa chỉ, trong `seconds` hoặc vĩnh viễn: địa chỉ đó bỏ qua mọi bước đứng sau `RuleListRule`. | `IpAllowed`       |
| `RevokeAllow`      | Thu hồi lệnh cho phép của một địa chỉ; giữ nguyên lệnh cấm.                                               | `AllowRevoked`    |
| `ResetCounters`    | Đặt lại số lượt đếm của các bộ lọc cho một địa chỉ, giống như khi giải được CAPTCHA.                      | `CountersReset`   |
| `PruneExpired`     | Xóa các quy tắc đã hết hạn và nhật ký cũ hơn thời gian lưu giữ. Một tác vụ định kỳ.                       | `ExpiredPruned`   |
| `ResolveChallenge` | Kiểm tra câu trả lời của khách truy cập bị thử thách (middleware gọi nó).                                 | `CaptchaPassed`   |
| `UpdateSettings`   | Lưu các cài đặt khi chạy, được kiểm tra theo schema.                                                      | `SettingsUpdated` |
| `ArrangePipeline`  | Lưu thứ tự mới của các bước, bị từ chối khi `OrderJudge` phát hiện lỗi.                                   | `SettingsUpdated` |
| `KeepOffEdge`      | Thêm địa chỉ vào cài đặt `edge.never_block`, để lần đồng bộ biên tiếp theo gỡ chúng ra.                   | `SettingsUpdated` |
| `SyncEdge`         | Đẩy các lệnh cấm vĩnh viễn lên tường lửa biên và ghi lại lần chạy.                                        | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Một địa chỉ được chấp nhận ở bất kỳ cách viết nào và được lưu ở dạng chuẩn (`2001:DB8::1` thành `2001:db8::1`); một địa chỉ không hợp lệ, hoặc một khoảng thời gian nằm ngoài phạm vi từ một giây đến một trăm năm, sẽ bị từ chối với `InvalidArgumentError`.

## Các trang và bản dịch {#pages-and-translations}

Trang thử thách, trang từ chối và trang hàng đợi là HTML thuần do middleware tạo ra, mặc định bằng tiếng Anh. Hãy dịch chúng bằng các tùy chọn của middleware:

- `locale`: ngôn ngữ của các trang và CAPTCHA (một giá trị, hoặc `(req, res) => value` cho từng yêu cầu), được đặt vào `<html lang>`. Một ngôn ngữ viết từ phải sang trái (tiếng Ả Rập, tiếng Do Thái, tiếng Ba Tư, ...) cũng sẽ đặt `dir="rtl"`.
- `texts`: văn bản của các trang, với khóa theo `PAGE_TEXTS` (`challenge.heading`, `rejection.message`, `queue.position`, ...); khóa nào bạn bỏ trống sẽ giữ văn bản tiếng Anh.
- `captchaTexts`: văn bản của các trình điều khiển CAPTCHA (`image.label`, `pow.working`, `slider.hint`, ...; xem `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` thêm một liên kết cho những người bị chặn nhầm: một URL `http(s)` hoặc `mailto`, hoặc một đường dẫn. `showReason: true` thêm mã lý do, chẳng hạn `minutely_limit`, vào các trang và JSON; xem [Phán quyết](how-it-works.md#verdicts). Để dùng các trang của riêng bạn, hãy tự gọi `Firewall` và xử lý phán quyết của nó; xem [Middleware](middleware.md#answering-the-verdict-yourself).

## Xem thêm {#see-also}

- [Cài đặt](installation.md).
- [Middleware](middleware.md): các tùy chọn của middleware.
- [Mở rộng](extending.md#your-own-settings): cài đặt của riêng bạn.
