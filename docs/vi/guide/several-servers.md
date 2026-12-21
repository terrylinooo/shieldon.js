# Chạy trên nhiều máy chủ

[Tất cả tài liệu](README.md)

Shieldon hoạt động giống hệt nhau trong một tiến trình cũng như trong nhiều
tiến trình: một cluster, PM2, nhiều container, hoặc nhiều máy chủ đứng sau
một bộ cân bằng tải, miễn là chúng dùng chung các trạng thái dưới đây. Trang
này liệt kê trạng thái nào nằm ở đâu, những gì bắt buộc phải dùng chung,
những gì sẽ hỏng nếu không dùng chung, và cách chạy các tác vụ theo lịch
cũng như tin cậy proxy trên nhiều máy chủ.

Nếu chỉ chạy một tiến trình thì không cần làm gì trong số này: các kho lưu
trữ trong bộ nhớ và SQLite đều hoạt động ổn định ở đó.

## Tóm tắt nhanh {#in-short}

Mọi tiến trình phục vụ yêu cầu phải dùng chung một kho quy tắc và một kho bộ
đếm, và các trình điều khiển CAPTCHA tự lưu trữ cần cùng một khóa bí mật
trong mỗi tiến trình. Nếu không, mỗi tiến trình sẽ tự đếm riêng, và một
client rải yêu cầu qua các tiến trình có thể lách qua các giới hạn. Hãy chạy
tác vụ dọn dẹp, bản tóm tắt cảnh báo và đồng bộ biên từ một tác vụ theo lịch,
không chạy trên đường xử lý yêu cầu.

## Trạng thái nào nằm ở đâu {#what-state-lives-where}

| Trạng thái                                                                                                                                                                                                                                                                                         | Nơi lưu                                                                      | Được chia sẻ qua                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Quy tắc (lệnh cấm, cho phép, lệnh cấm tạm thời và các lần thử để leo thang)                                                                                                                                                                                                                        | `RuleRepository`: `SqlRuleRepository`, bảng `shieldon_rules`                 | cơ sở dữ liệu                                                                                |
| Nhật ký                                                                                                                                                                                                                                                                                            | `LogRepository`: `SqlLogRepository`, bảng `shieldon_logs`                    | cơ sở dữ liệu                                                                                |
| Cài đặt khi chạy, thứ tự của quy trình kiểm tra và các công tắc                                                                                                                                                                                                                                    | `SettingsRepository`: `SqlSettingsRepository`, bảng `shieldon_settings`      | cơ sở dữ liệu; bộ nhớ đệm riêng của bạn cho chúng phải được làm mới khi có `SettingsUpdated` |
| Trạng thái đồng bộ biên (lần chạy cuối, các mục đang giữ)                                                                                                                                                                                                                                          | `EdgeStateRepository`: `SqlEdgeStateRepository`                              | cơ sở dữ liệu                                                                                |
| Bộ đếm của bộ lọc (tần suất, cookie, referer, đa phiên), số probe được đếm trước khi cấm, nhóm giới hạn session, token CAPTCHA đã dùng, giới hạn số lần trượt của câu đố thanh trượt, giới hạn của biểu mẫu thử thách, hạn mức tra cứu của trình thu thập dữ liệu đáng tin cậy, điều tiết cảnh báo | `CounterStore`: `SqlCounterStore`, hoặc `CacheCounterStore` trên một `Cache` | cơ sở dữ liệu, hoặc một bộ nhớ đệm mà mọi tiến trình đều truy cập được                       |
| Kết quả DNS cho các quy tắc trình thu thập dữ liệu đáng tin cậy và rDNS                                                                                                                                                                                                                            | `Cache` của `CachedResolver`                                                 | không cần chia sẻ: bộ nhớ đệm riêng từng tiến trình chỉ tra cứu lại                          |
| Token CAPTCHA                                                                                                                                                                                                                                                                                      | biểu mẫu của khách truy cập, ký bằng khóa bí mật của trình điều khiển        | cùng khóa bí mật trong mọi tiến trình                                                        |
| Bản sao thu phóng của ảnh nền câu đố thanh trượt                                                                                                                                                                                                                                                   | tiến trình, và `cacheDirectory` trên đĩa riêng của từng máy chủ              | không cần chia sẻ: mỗi tiến trình tự giải mã ảnh một lần                                     |
| Tệp bẫy honeypot                                                                                                                                                                                                                                                                                   | đường dẫn của `TrapFile`                                                     | quá trình triển khai: mọi máy chủ nhận cùng một tệp                                          |

Các CAPTCHA hình ảnh, proof of work và câu đố thanh trượt không lưu gì trong
session:
token của chúng được ký gắn với IP của khách truy cập và đánh dấu là đã sử
dụng trong kho bộ đếm, nên một token do tiến trình này cấp chỉ được tiến
trình khác chấp nhận khi cả hai có cùng khóa bí mật và cùng kho bộ đếm. Giới
hạn số lần trượt của câu đố thanh trượt cũng nằm trong kho bộ đếm. reCAPTCHA và
Turnstile được xác minh trực tiếp với nhà cung cấp.

## Những gì bắt buộc phải dùng chung {#what-must-be-shared}

- **Một kho quy tắc** cho mọi tiến trình: các kho SQL trên cùng một cơ sở dữ
  liệu. Tạo các bảng một lần cho mỗi lần triển khai (`SqlSchema.create()` là
  idempotent).
- **Một kho bộ đếm** cho mọi tiến trình: `SqlCounterStore` trên cùng cơ sở
  dữ liệu đó (có tính nguyên tử), hoặc `CacheCounterStore` trên một bộ nhớ
  đệm mà mọi tiến trình đều truy cập được: `FileCache` trong một thư mục dùng
  chung bởi các tiến trình trên cùng một máy chủ, hoặc một adapter do bạn
  viết trên Redis hay Memcached cho nhiều máy chủ.
- **`counters` của middleware.** Giới hạn tần suất của biểu mẫu thử thách
  được đếm trong kho riêng của middleware, là một kho trong tiến trình trừ
  khi bạn truyền kho dùng chung vào `counters`.
- **Cùng một khóa bí mật CAPTCHA** trong mọi tiến trình (và cùng kho bộ đếm,
  như trên).
- **Session ID.** Các bộ lọc session (`MultiSessionFilter`,
  `SessionLimitFilter`) đếm theo session ID mà `sessionId` của middleware
  cung cấp, không bao giờ theo dữ liệu bên trong session. Mọi tiến trình phải
  đọc cùng một ID từ cookie của khách truy cập; chúng cần kho bộ đếm dùng
  chung, chứ không cần kho session dùng chung hay sticky session.

## Những gì sẽ hỏng nếu không dùng chung {#what-breaks-when-it-is-not}

- **Bộ đếm nằm trong bộ nhớ của từng tiến trình** (`InMemoryCounterStore`,
  `MapCache`). Mỗi tiến trình đếm riêng. Kẻ tấn công rải yêu cầu qua N tiến
  trình sẽ gửi được gấp N lần giới hạn trước khi bộ lọc kích hoạt; một token
  CAPTCHA đã dùng trong tiến trình này vẫn được chấp nhận lại trong tiến
  trình khác, và mỗi tiến trình tiêu riêng hạn mức tra cứu trình thu thập dữ
  liệu đáng tin cậy của mình.
- **Quy tắc nằm trong bộ nhớ của từng tiến trình**
  (`InMemoryRuleRepository`). Một lệnh cấm tạo trong tiến trình này không
  được các tiến trình khác biết đến.
- **`node:sqlite` dùng chung bởi nhiều tiến trình.** Các lời gọi của nó là
  đồng bộ, nên trong lúc một câu lệnh chờ khóa của tiến trình khác, toàn bộ
  event loop cũng phải chờ theo; xem [Lưu trữ](storage.md). Hãy dùng
  `timeout` ngắn và WAL, hoặc dùng MySQL hay PostgreSQL.
- **Khóa bí mật CAPTCHA khác nhau trong mỗi tiến trình.** Một token ký trong
  tiến trình này sẽ bị từ chối trong tiến trình khác.

## Lập lịch {#scheduling}

Chạy các tác vụ tác động vào kho dùng chung hoặc vào một nhà cung cấp chỉ một
lần cho cả cụm: từ cron trên một máy chủ, hoặc dưới một khóa do bạn tự quản
lý.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- Đồng bộ biên (`EdgeSync.run()`, [Tường lửa biên](edge-firewalls.md)) chạy
  mỗi năm phút, mỗi danh sách chỉ một lượt chạy tại một thời điểm.
- Các dải mạng biên đã làm mới (`EdgeRanges.write()`) là tệp trên đĩa cục
  bộ: hãy làm mới chúng trên mọi máy chủ, hoặc giữ thư mục đó trên vùng lưu
  trữ dùng chung.

## Proxy tin cậy phía sau bộ cân bằng tải và tầng biên {#trusted-proxies-behind-a-load-balancer-and-an-edge}

Địa chỉ của client phải được giữ nguyên qua mọi chặng:

- **Chỉ có bộ cân bằng tải.** Liệt kê địa chỉ hoặc subnet của nó:
  `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Có tầng biên (Cloudflare, CloudFront, Google, Azure Front Door) đứng
  trước bộ cân bằng tải.** Tạo các đối tượng khách truy cập cho tầng biên và
  liệt kê subnet của bộ cân bằng tải trong `proxies`:
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Khi đó Shieldon tin cậy cả các dải của tầng biên lẫn bộ cân bằng tải của
  bạn, và lần ngược `X-Forwarded-For` từ bên phải qua cả hai lớp. Xem
  [Tường lửa biên](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Chỉ cho phép truy cập vào các máy chủ qua bộ cân bằng tải, nếu không một
  client có thể kết nối thẳng và tự điền bất kỳ địa chỉ nào nó muốn vào
  các header.
- Đưa địa chỉ của các máy chủ, bộ cân bằng tải và NAT gateway vào
  `neverBlock` của đồng bộ biên và danh sách IP cho phép, để chúng không bao
  giờ bị đẩy lên tầng biên hoặc bị cấm.

## Xem thêm {#see-also}

- [Lưu trữ](storage.md).
- [Cài đặt](installation.md).
