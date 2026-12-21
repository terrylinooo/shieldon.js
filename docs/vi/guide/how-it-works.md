# Cách hoạt động

[Tất cả tài liệu](README.md)

Trang này giải thích những gì Shieldon thực hiện với một yêu cầu: các thuật ngữ sử dụng, các lớp phòng thủ, quy trình kiểm tra mà mọi yêu cầu đi qua, các phán quyết có thể đưa ra, các quy tắc và bộ lọc dẫn đến phán quyết đó, cùng các lệnh cấm theo sau. Những trang được liên kết từ đây trình bày chi tiết từng phần.

## Thuật ngữ {#terms}

| Thuật ngữ                                             | Ý nghĩa                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Bước (Stage)                                          | Một bước trong quy trình kiểm tra: một quy tắc hoặc một bộ lọc.                                                                                                                                                                                                                            |
| Quy tắc (Rule)                                        | Một bước ra quyết định dựa trên đặc điểm của yêu cầu (địa chỉ, user agent, header, đường dẫn).                                                                                                                                                                                             |
| Bộ lọc (Filter)                                       | Một bước ra quyết định dựa trên hành vi của client theo thời gian (số lượt đếm của nó).                                                                                                                                                                                                    |
| Thành phần (Component)                                | Một bước được tạo từ dữ liệu, không cần viết mã; xem [Thành phần quy tắc](rule-components.md).                                                                                                                                                                                             |
| Phán quyết (Verdict)                                  | Kết quả một bước đưa ra: allow, deny, challenge hoặc queue.                                                                                                                                                                                                                                |
| Bị chặn (Blocked)                                     | Một yêu cầu nhận được bất kỳ phán quyết nào khác allow.                                                                                                                                                                                                                                    |
| Trình thu thập dữ liệu đáng tin cậy (Trusted crawler) | Trình thu thập dữ liệu của công cụ tìm kiếm (Google, Bing và các công cụ khác) được xác minh qua DNS.                                                                                                                                                                                      |
| Lệnh cấm tạm thời (Temporary ban)                     | Lệnh cấm bắt đầu khi một bước (thường là bộ lọc) thử thách khách truy cập; lệnh cấm kết thúc sau một khoảng thời gian, hoặc khi khách truy cập giải được CAPTCHA.                                                                                                                          |
| Lệnh cấm vĩnh viễn (Permanent ban)                    | Lệnh cấm không bao giờ tự kết thúc và CAPTCHA không thể gỡ bỏ: lệnh cấm leo thang, lệnh cấm thủ công không có thời hạn, hoặc lệnh cấm do một bước yêu cầu mà không có thời hạn. Các lệnh này, cùng lệnh cấm thủ công có thời hạn, có thể được đẩy lên [tường lửa biên](edge-firewalls.md). |
| Lệnh cấm thủ công (Manual ban)                        | Lệnh cấm do quản trị viên tạo (`BanIp`), có hoặc không có thời hạn. CAPTCHA không thể gỡ bỏ lệnh cấm này.                                                                                                                                                                                  |
| Lệnh cấm do bước yêu cầu (Stage-requested ban)        | Lệnh cấm mà một bước yêu cầu khi từ chối, chẳng hạn như honeypot: mặc định trong một ngày, hoặc không có thời hạn.                                                                                                                                                                         |

## Các lớp phòng thủ {#layers}

![Các lớp phòng thủ của Shieldon: yêu cầu đi qua danh sách chặn ở tầng biên (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF) nơi loại bỏ các client bị cấm, sau đó qua lớp máy chủ tùy chọn chạy fail2ban, rồi đến middleware tường lửa và quy trình kiểm tra của ứng dụng JavaScript / TypeScript (Node.js) trả về allow, deny 403, challenge CAPTCHA hoặc queue 503; các lệnh cấm có thời hạn nằm lại trong ứng dụng, còn lệnh cấm vĩnh viễn (do leo thang, tắt theo mặc định) và lệnh cấm thủ công được đẩy lên tầng biên và ghi ra tệp nhật ký cho fail2ban.](../../images/layers.svg)

Shieldon phòng thủ theo từng lớp. Từ ngoài vào trong, một yêu cầu sẽ lần lượt gặp:

- **Tầng biên (Edge).** Cloudflare, AWS WAF, Google Cloud Armor hoặc Azure WAF, đứng trước máy chủ. Các lệnh cấm vĩnh viễn có thể được đẩy lên đây, để client bị cấm bị loại bỏ trước khi tiêu tốn bất kỳ tài nguyên nào của máy chủ. Phía sau tầng biên, Shieldon đọc địa chỉ thực của client từ header của tầng biên. Xem [Tường lửa biên](edge-firewalls.md).
- **Máy chủ (Server)** (tùy chọn). fail2ban, nằm giữa tầng biên và ứng dụng. Shieldon không bao giờ thay đổi tường lửa riêng của máy chủ, nhưng vài dòng mã của chính bạn có thể ghi mỗi lệnh cấm vĩnh viễn vào một tệp nhật ký mà fail2ban đọc, để tường lửa của máy chủ chặn client trước khi Node.js kịp chạy. Cách này phù hợp với một máy chủ đơn lẻ mà khách truy cập kết nối trực tiếp; phía sau tầng biên, máy chủ chỉ nhìn thấy địa chỉ của tầng biên. Xem [fail2ban](fail2ban.md).
- **Ứng dụng (Application).** Shieldon chạy phía trước mã nguồn của bạn. Các quy tắc quyết định dựa trên đặc điểm của yêu cầu, còn các bộ lọc dựa trên hành vi của client; một client đáng ngờ sẽ nhận CAPTCHA và một lệnh cấm tạm thời, và nếu tiếp tục có thể bị cấm vĩnh viễn.

## Quy trình kiểm tra {#the-inspection-pipeline}

![Cách một yêu cầu đi qua quy trình kiểm tra: các bước chạy theo thứ tự, quy tắc IP và các quy tắc đã lưu trước, tiếp đến là trình thu thập dữ liệu đáng tin cậy, honeypot, probe quét lỗ hổng và các quy tắc khác, rồi đến các bộ lọc; bước đầu tiên trả về phán quyết sẽ quyết định; allow cho yêu cầu đi tiếp vào ứng dụng, deny trả về 403, challenge hiển thị CAPTCHA và bắt đầu lệnh cấm tạm thời, queue trả về 503; một yêu cầu không có bước nào quyết định sẽ được cho phép.](../../images/pipeline.svg)

Mỗi yêu cầu được chuyển thành một `Visitor` (IP, user agent, header, session, phương thức, đường dẫn), do một `VisitorFactory` tạo ra. `Firewall` đưa nó qua `InspectionPipeline`: các bước bạn truyền vào, theo thứ tự. Bước đầu tiên trả về phán quyết sẽ quyết định; khách truy cập vượt qua mọi bước sẽ được cho phép.

Thứ tự mà Shieldon cung cấp sẵn (`BuiltinStages.CLASSES`, thứ tự trong cấu hình mặc định của gói PHP):

| Bước                 | Căn cứ ra quyết định                                                          |
| -------------------- | ----------------------------------------------------------------------------- |
| `IpRule`             | Danh sách cho phép và từ chối theo IP.                                        |
| `RuleListRule`       | Các lệnh cho phép và lệnh cấm lưu trong kho quy tắc.                          |
| `TrustedBotRule`     | Trình thu thập dữ liệu đáng tin cậy: công cụ tìm kiếm, được xác minh qua DNS. |
| `HoneypotRule`       | Một yêu cầu tới [URL mồi nhử](honeypot.md).                                   |
| `ProbeRule`          | Một đường dẫn mà các [trình quét lỗ hổng](scanner-probes.md) thường thử.      |
| `UserAgentRule`      | User agent.                                                                   |
| `HeaderRule`         | Các header của yêu cầu.                                                       |
| `RdnsRule`           | Tên DNS ngược (reverse DNS) của client.                                       |
| `FrequencyFilter`    | Số lượng yêu cầu mà client đã gửi.                                            |
| `CookieFilter`       | Client có chạy đoạn mã [cookie JavaScript](javascript-cookie.md) hay không.   |
| `RefererFilter`      | Các yêu cầu không có `Referer`.                                               |
| `MultiSessionFilter` | Số session trên mỗi client.                                                   |
| `SessionLimitFilter` | Số khách truy cập trực tuyến cùng một lúc.                                    |

Chỉ đưa vào những bước bạn muốn: một bước bị bỏ ra không tốn chi phí nào. Hãy giữ các quy tắc ở trước các bộ lọc: một IP được phép hoặc một trình thu thập dữ liệu đáng tin cậy sẽ bỏ qua mọi bước đứng sau quy tắc của nó. `OrderJudge` kiểm tra một thứ tự và cho biết nó sai ở đâu (một bộ lọc đứng trên danh sách cho phép, các quy tắc đã lưu bị bỏ ra trong khi lệnh cấm tạm thời đang bật, ...); xem [Thành phần quy tắc](rule-components.md#the-order-check). Một yêu cầu không được bước nào quyết định sẽ nhận `Verdict.undecided()`, tức là cho phép: hãy kiểm tra phán quyết bằng `isAllowed()` hoặc `action` của nó, đừng bao giờ so sánh với `Verdict.allow()`.

## Phán quyết {#verdicts}

| Phán quyết | Khách truy cập nhận được gì từ middleware                                                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| allow      | Ứng dụng của bạn.                                                                                                                                                     |
| deny       | Một trang từ chối 403.                                                                                                                                                |
| challenge  | Một trang 403 kèm [CAPTCHA](captcha.md). Giải được CAPTCHA sẽ gỡ lệnh cấm tạm thời của khách truy cập, đặt lại số lượt đếm của họ và đưa họ trở lại trang đã yêu cầu. |
| queue      | Một trang 503 cho biết trang web đang bận (giới hạn số người trực tuyến).                                                                                             |

Các client yêu cầu JSON (kiểu `Accept` đầu tiên của chúng là JSON) sẽ nhận `{"message", "action"}` thay thế, kèm `retry_after` và header `Retry-After` khi việc chặn có thời điểm kết thúc, hoặc `position` trong hàng đợi. `Retry-After` cũng được gửi kèm các trang 403, một cách có chủ ý: lệnh cấm tạm thời sẽ kết thúc, và đây là header mà các client vốn đã đọc để hiểu "hãy quay lại sau".

Các mã lý do nội bộ (chẳng hạn `minutely_limit`) không bao giờ được hiển thị trừ khi bạn truyền `showReason: true` cho middleware: hữu ích cho việc hỗ trợ, nhưng nó cho kẻ cào dữ liệu biết đã chạm vào giới hạn nào. Chi tiết của phán quyết không bao giờ được hiển thị. Văn bản trên các trang có thể được dịch; xem [Cấu hình](configuration.md#pages-and-translations).

## Quy tắc {#rules}

**Quy tắc** ra quyết định dựa trên đặc điểm của yêu cầu:

- `IpRule`: địa chỉ IPv4 và IPv6 cùng các dải CIDR. Danh sách cho phép được ưu tiên; `denyAll` từ chối mọi địa chỉ không được cho phép.
- `RuleListRule`: các lệnh cho phép và lệnh cấm trong kho quy tắc (cho phép và cấm thủ công, lệnh cấm tạm thời, lệnh cấm do các bước yêu cầu), và cơ chế leo thang.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook và Twitter, cùng bất kỳ trình thu thập dữ liệu nào bạn thêm vào, được xác minh bằng DNS ngược và DNS xuôi. Trình thu thập dữ liệu đáng tin cậy được cho phép; kẻ mạo danh dùng user agent của chúng sẽ bị từ chối. Mỗi kết quả được ghi nhớ theo từng địa chỉ, và các địa chỉ mới được xác minh trong một hạn mức tra cứu cho mỗi client và cho tổng thể (`lookupsPerClient`, `lookupsTotal`), nên một làn sóng trình thu thập giả mạo không thể khiến trình phân giải DNS bận rộn mãi.
- `HoneypotRule`: cấm client yêu cầu một URL mồi nhử; xem [Honeypot](honeypot.md).
- `ProbeRule`: từ chối các đường dẫn mà trình quét lỗ hổng thường thử, chẳng hạn `/.env` hoặc `/wp-login.php`, và cấm client cứ tiếp tục thử; xem [Probe quét lỗ hổng](scanner-probes.md).
- `UserAgentRule`: các đoạn user agent cần từ chối, và tùy chọn từ chối user agent rỗng.
- `HeaderRule`: các giá trị header cần từ chối, và các header mà mọi trình duyệt đều gửi nên yêu cầu bắt buộc phải có.
- `RdnsRule`: từ chối các tên máy chủ thuộc những tên miền bạn liệt kê, và tùy chọn từ chối client không có tên máy chủ hoặc có tên máy chủ không phân giải ngược lại đúng địa chỉ. Quy tắc này tra cứu DNS ở mọi yêu cầu (có lưu đệm theo địa chỉ) mà không có hạn mức tra cứu, vì vậy chỉ dùng nó phía sau một thứ có giới hạn việc đó, chẳng hạn CDN hoặc giới hạn tốc độ của proxy.

[Cấu hình](configuration.md#the-stages) liệt kê các tùy chọn của từng bước.

## Bộ lọc {#filters}

**Bộ lọc** đếm những gì mỗi client làm trong `CounterStore`, và thử thách client vượt quá giới hạn:

- `FrequencyFilter`: số yêu cầu mỗi giây, mỗi phút, mỗi giờ và mỗi ngày; mỗi giới hạn bạn bỏ trống (hoặc đặt là `null`) sẽ bị tắt. Giá trị mặc định của gói PHP là 5, 60, 1.000 và 5.000.
- `CookieFilter`: một cookie do JavaScript đặt; xem [Cookie JavaScript](javascript-cookie.md).
- `RefererFilter`: các yêu cầu không có `Referer`.
- `MultiSessionFilter`: số session khác nhau trên mỗi client. Bộ lọc này cần tùy chọn `sessionId` của middleware.
- `SessionLimitFilter`: số khách truy cập trực tuyến cùng một lúc. Thay vì bị thử thách, khách truy cập vượt quá giới hạn sẽ được đưa vào hàng đợi (503). Khách truy cập được đếm theo session, nên một bot bỏ cookie session sẽ chiếm một chỗ mới cho mỗi yêu cầu: hãy giữ bộ lọc tần suất ở phía trước.

Một client là một địa chỉ IPv4 hoặc một dải IPv6 `/64` (`ipv6Prefix`). Mọi tiến trình phục vụ yêu cầu phải dùng chung kho bộ đếm; xem [Chạy trên nhiều máy chủ](several-servers.md).

## Lệnh cấm {#bans}

- **Lệnh cấm tạm thời.** Khi truyền `TemporaryBans` cho `Firewall`, khách truy cập bị một bước thử thách sẽ bị cấm trong `seconds` của nó (3.600, tức một giờ) và thấy CAPTCHA ở mọi yêu cầu cho đến khi giải được hoặc lệnh cấm kết thúc. Nếu không có nó, thử thách chỉ kéo dài bằng khoảng thời gian của cửa sổ đã bị vượt ngưỡng.
- **Leo thang** (tắt theo mặc định). `RuleListRule` kèm một `Escalation` sẽ cấm vĩnh viễn khách truy cập đang bị cấm mà vẫn gửi yêu cầu dồn dập: `attempts` (10) yêu cầu, mỗi yêu cầu cách yêu cầu trước tối đa `within` (5) giây; một khoảng nghỉ dài hơn `resetAfter` (1.800) giây sẽ đặt lại số đếm. Mỗi yêu cầu từ khách truy cập bị cấm tốn một lần ghi vào kho quy tắc. Hãy bật nó một cách thận trọng: lệnh cấm vĩnh viễn không bao giờ hết hạn, và người thật cũng có thể kích hoạt nó (ai đó tải lại trang thử thách, một ứng dụng một trang gửi nhiều yêu cầu cho mỗi lần xem, nhiều người dùng phía sau một IP dùng chung, trình thu thập của mạng xã hội tải một liên kết nhiều lần).
- **Lệnh cấm thủ công** được tạo bằng `BanIp`; xem [Cấu hình](configuration.md#actions). CAPTCHA không thể gỡ bỏ chúng.
- **Lệnh cấm do một bước yêu cầu.** [Honeypot](honeypot.md) và [probe quét lỗ hổng](scanner-probes.md) yêu cầu `Firewall` cấm client, mặc định trong một ngày; hãy truyền cho nó một `RequestedBans` để lưu các lệnh cấm này. Một [bước của riêng bạn](extending.md#asking-for-a-ban) cũng có thể yêu cầu.

Các lệnh cấm được `RuleListRule` đọc: nếu không có nó, lệnh cấm tạm thời vẫn được lưu nhưng không có gì thực thi chúng. Lệnh cấm vĩnh viễn có thể được đẩy lên [tường lửa biên](edge-firewalls.md) và sang [fail2ban](fail2ban.md).

## Sự kiện {#events}

Truyền cho `Firewall` và các hành động một `EventDispatcher` để nắm được những gì chúng làm: `IpBanned`, `BanEscalated` và `VisitorBlocked` từ tường lửa, `CaptchaPassed` từ `ResolveChallenge`, và các sự kiện của [hành động](configuration.md#actions). Các [cảnh báo](alerts.md) là listener của những sự kiện này, và nhật ký cho [fail2ban](fail2ban.md) cũng vậy.

## Xem thêm {#see-also}

- [Thành phần quy tắc](rule-components.md): bộ kiểm tra thứ tự và các bước được tạo từ dữ liệu.
- [Cấu hình](configuration.md): mọi tùy chọn của quy tắc, bộ lọc và lệnh cấm.
- [Hạn chế đã biết](known-limitations.md).
