# Hạn chế đã biết

[Tất cả tài liệu](README.md)

Những gì Shieldon for JavaScript không làm, hoặc thực hiện với sự đánh đổi
mà bạn nên biết trước khi phụ thuộc vào nó.

- **Lệnh cấm tính theo từng địa chỉ, số lượt đếm tính theo mạng.** Các lệnh
  cấm tạm thời và cơ chế leo thang áp dụng cho từng địa chỉ IP, trong khi các
  bộ lọc đếm client IPv6 theo từng `/64` (`ipv6Prefix`). Một client xoay vòng
  địa chỉ bên trong dải `/64` của nó sẽ kích hoạt lại bộ lọc ngay lập tức vì
  số lượt đếm được dùng chung, nhưng mỗi địa chỉ mới lại nhận một lệnh cấm
  riêng.
- **Tường lửa đóng khi gặp lỗi (fail closed).** Nếu một kho lưu trữ bị sập,
  các yêu cầu đi qua middleware sẽ báo lỗi (500, hoặc `next(error)`) thay vì
  đi qua mà không được kiểm tra.
- **`node:sqlite` là đồng bộ.** Trong lúc một câu lệnh chờ khóa của tiến
  trình khác, toàn bộ event loop cũng phải chờ theo; xem
  [Lưu trữ](storage.md). Hãy dùng MySQL hoặc PostgreSQL khi chạy nhiều tiến
  trình.
- **Tra cứu DNS phải chờ bộ phân giải.** Các quy tắc trình thu thập dữ liệu
  đáng tin cậy và rDNS chờ câu trả lời (tối đa bằng `timeout` của
  `SystemResolver`, mặc định 2 giây, cho mỗi lần thử) trước khi yêu cầu được
  xử lý tiếp. Các hạn mức tra cứu và `CachedResolver` giới hạn chúng; hãy giữ
  thời gian chờ ngắn, hoặc chạy một bộ phân giải có bộ nhớ đệm cục bộ.
- **Không có bảng quản trị, REST API hay máy chủ MCP.** Những thứ đó thuộc
  tích hợp Laravel của gói PHP và không được chuyển thể. Các hành động, cài
  đặt, bộ kiểm tra thứ tự và thành phần mà chúng sử dụng thì có: xem
  [Cấu hình](configuration.md) và
  [Thành phần quy tắc](rule-components.md).
- **Các thành phần** không thể đọc chuỗi truy vấn (query string) hay nội
  dung thân yêu cầu (một `Visitor` không chứa cả hai thứ đó).
- **Các trang được dựng sẵn.** Các trang của middleware là HTML thuần với văn
  bản có thể dịch. Để dùng trang của riêng bạn, hãy gọi trực tiếp `Firewall`
  và tự phản hồi theo phán quyết; xem
  [Middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon không bao giờ thay đổi tường lửa riêng của máy chủ.** Node.js
  không được chạy với quyền root, nên nftables và iptables được giữ nguyên
  theo thiết kế. Để loại bỏ các client bị cấm trước khi Node.js chạy, hãy
  dùng [tường lửa biên](edge-firewalls.md), hoặc [fail2ban](fail2ban.md) trên
  một máy chủ đơn lẻ nhận truy cập trực tiếp.

## Xem thêm {#see-also}

- [PORTING.md](../../../PORTING.md): mọi điểm khác biệt có chủ ý so với PHP.
- [CHANGELOG.md](../../../CHANGELOG.md).
