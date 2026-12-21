# Tài liệu Shieldon for JavaScript

Hướng dẫn cài đặt, cấu hình và vận hành Shieldon for JavaScript /
TypeScript (Node.js), bản chuyển thể của tường lửa ứng dụng web Shieldon
3.x Core. Hãy bắt đầu với [Cài đặt](installation.md) và
[Cách hoạt động](how-it-works.md); các tài liệu còn lại có thể đọc theo bất
kỳ thứ tự nào. Trang chủ của dự án là [README](../../../readmes/README.vi.md).

Các hướng dẫn dưới đây dành cho những người cài đặt và vận hành Shieldon.
Những hướng dẫn dài hơn 400 dòng sẽ mở đầu bằng danh sách các mục của nó.

## Bắt đầu {#getting-started}

| Tài liệu                          | Nội dung bao gồm                                                                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Cài đặt](installation.md)        | Yêu cầu hệ thống, gói, các bảng dữ liệu, middleware, địa chỉ của client phía sau CDN hoặc bộ cân bằng tải, các tác vụ theo lịch, cập nhật Shieldon. |
| [Cách hoạt động](how-it-works.md) | Thuật ngữ, các lớp phòng thủ, quy trình kiểm tra, phán quyết, quy tắc, bộ lọc, lệnh cấm và sự kiện.                                                 |
| [Cấu hình](configuration.md)      | Tùy chọn của từng bước, cài đặt khi chạy, các hành động cấm và cho phép, cùng các trang hiển thị cho khách truy cập và bản dịch của chúng.          |
| [Middleware](middleware.md)       | `shieldonHandler`, `shieldonMiddleware` và `Shield`: mọi tùy chọn, biểu mẫu thử thách, xử lý lỗi và phán quyết của một yêu cầu được cho qua.        |
| [Framework](frameworks.md)        | Express, Fastify, Koa, Hono, NestJS và Next.js.                                                                                                     |

## Bảo vệ {#protection}

| Tài liệu                                                          | Nội dung bao gồm                                                                                                        |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [Thành phần quy tắc](rule-components.md)                          | Thứ tự các bước và bộ kiểm tra thứ tự, các thành phần được tạo từ dữ liệu mà không cần viết mã, thử nghiệm một yêu cầu. |
| [Honeypot](honeypot.md)                                           | Các URL mồi nhử ẩn trong JavaScript của bạn, cấm bất kỳ ai gửi yêu cầu tới chúng.                                       |
| [Probe quét lỗ hổng](scanner-probes.md)                           | Từ chối các đường dẫn mà trình quét lỗ hổng thường thử, và cấm những ai cứ tiếp tục thử.                                |
| [Cấm các yêu cầu được tạo cho trang web khác](cross-site-bans.md) | Lý do một yêu cầu mà trình duyệt tạo cho một trang web khác mặc định không bị cấm, và công tắc để cấm nó.               |
| [Cookie JavaScript](javascript-cookie.md)                         | Thử thách các client không chạy JavaScript, đồng thời giữ cho các client AJAX và API hoạt động bình thường.             |
| [Trình điều khiển CAPTCHA](captcha.md)                            | Hình ảnh, proof of work, câu đố thanh trượt, reCAPTCHA và Turnstile: mỗi loại chứng minh điều gì và tốn chi phí ra sao. |

## Vận hành {#operations}

| Tài liệu                                       | Nội dung bao gồm                                                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Lưu trữ](storage.md)                          | SQLite, MySQL, PostgreSQL và bộ nhớ đệm: các kho lưu trữ, bảng dữ liệu và giao dịch của chúng.                                       |
| [Cảnh báo](alerts.md)                          | Cảnh báo lệnh cấm qua Slack, Discord và Telegram, cùng cơ chế chống ngập thông báo.                                                  |
| [Tường lửa biên](edge-firewalls.md)            | Đẩy các lệnh cấm vĩnh viễn lên Cloudflare, AWS WAF, Google Cloud Armor hoặc Azure WAF, và đọc địa chỉ của client phía sau tầng biên. |
| [Chặn trên máy chủ bằng fail2ban](fail2ban.md) | Loại bỏ các địa chỉ bị cấm trên một máy chủ đơn lẻ được truy cập trực tiếp.                                                          |
| [Chạy trên nhiều máy chủ](several-servers.md)  | Trạng thái nào nằm ở đâu và những gì mọi tiến trình và máy chủ phải dùng chung.                                                      |
| [Hạn chế đã biết](known-limitations.md)        | Những đánh đổi cần lưu ý.                                                                                                            |

## Ngoài các bước dựng sẵn {#beyond-the-built-in-stages}

| Tài liệu                | Nội dung bao gồm                                                      |
| ----------------------- | --------------------------------------------------------------------- |
| [Mở rộng](extending.md) | Bước, trình điều khiển CAPTCHA, cài đặt và kho lưu trữ của riêng bạn. |

## Dành cho người đóng góp {#for-contributors}

[PORTING.md](../../../PORTING.md) ánh xạ từng tệp PHP sang tệp TypeScript
tương ứng và liệt kê mọi điểm khác biệt có chủ ý so với gói PHP;
[CHANGELOG.md](../../../CHANGELOG.md) liệt kê các thay đổi theo từng bản
phát hành.
