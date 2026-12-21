# Chặn trên máy chủ bằng fail2ban

[Tất cả tài liệu](README.md)

Shieldon không thay đổi tường lửa riêng của máy chủ (iptables, nftables).
Trang này trình bày cách một máy chủ đơn lẻ nhận truy cập trực tiếp từ khách
truy cập vẫn có thể loại bỏ các địa chỉ bị cấm trước khi chúng chạm tới
Node.js: một listener do bạn viết sẽ ghi mỗi lệnh cấm vĩnh viễn ra một tệp
nhật ký, và [fail2ban](https://github.com/fail2ban/fail2ban) sẽ đọc tệp đó.

## Khi nào nên dùng {#when-to-use-it}

Thay đổi tường lửa của máy chủ cần quyền root, quyền mà Node.js tuyệt đối
không được có; còn phía sau một CDN, bộ cân bằng tải hoặc reverse proxy,
máy chủ chỉ nhìn thấy địa chỉ của proxy, nên cấm tại đây sẽ chặn luôn cả
proxy và cùng với nó là toàn bộ khách truy cập. Phía sau tầng biên, hãy
dùng [Tường lửa biên](edge-firewalls.md) thay thế.

fail2ban chạy độc lập với quyền root và đọc từ một tệp nhật ký. Hãy ghi mỗi
lệnh cấm vĩnh viễn thành một dòng vào một tệp nhật ký riêng. Các lệnh cấm
tạm thời được cố ý bỏ qua: việc giải CAPTCHA có thể gỡ bỏ chúng, điều mà một
kết nối bị loại bỏ không bao giờ làm được.

## Ghi các lệnh cấm ra nhật ký {#write-the-bans-to-a-log}

Lắng nghe các sự kiện cấm trên `EventDispatcher` mà bạn truyền cho
`Firewall` và các hành động:

```ts
import { appendFile } from 'node:fs/promises';
import { BanEscalated, DesiredBlocklist, EventDispatcher, IpBanned, listen } from 'shieldon';

const LOG = '/var/log/myapp/fail2ban.log';

// "[2026-12-12 08:30:00] Shieldon ban 203.0.113.7", in UTC.
const logBan = async (ip: string): Promise<void> => {
  const time = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await appendFile(LOG, `[${time}] Shieldon ban ${ip}\n`);
};

const events = new EventDispatcher([
  listen(IpBanned, async (event) => {
    if (DesiredBlocklist.pushes(event.rule)) {
      await logBan(event.rule.ip);
    }
  }),
  listen(BanEscalated, async (event) => {
    await logBan(event.visitor.ip);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
```

`DesiredBlocklist.pushes()` chính là phép kiểm tra mà cơ chế
[đồng bộ biên](edge-firewalls.md#what-is-pushed) sử dụng: nó cho qua các
lệnh cấm thủ công và các lệnh cấm do một bước yêu cầu mà không có thời hạn,
đồng thời bỏ qua các lệnh cấm tạm thời và những lệnh cấm tự hết hạn của một
bước, chẳng hạn như mức một ngày của [honeypot](honeypot.md) và của
[probe quét lỗ hổng](scanner-probes.md). Nếu không bỏ qua, những lệnh này sẽ
kéo dài theo `bantime` của fail2ban (một tuần như cấu hình bên dưới) thay vì
một ngày. Một lệnh cấm được leo thang sẽ đến dưới dạng `BanEscalated`. Hãy
truyền cùng `events` đó cho `BanIp`, để các lệnh cấm thủ công cũng được ghi
lại.

## Cấu hình fail2ban {#configure-fail2ban}

Trên máy chủ, tạo `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

và `/etc/fail2ban/jail.d/shieldon.local`:

```ini
[shieldon]
enabled     = true
filter      = shieldon
logpath     = /var/log/myapp/fail2ban.log
backend     = auto
logtimezone = UTC
maxretry    = 1
bantime     = 1w
port        = http,https
banaction   = nftables-multiport
ignoreip    = 127.0.0.1/8 ::1
```

- fail2ban cắt phần thời gian mà nó tìm thấy bằng `datepattern` ra khỏi dòng
  trước khi thử `failregex`, nên biểu thức chính quy bắt đầu sau phần đó.
- `logtimezone = UTC` khớp với thời gian mà listener ghi ra
  (`toISOString()` dùng múi giờ UTC).
- `backend = auto` đọc trực tiếp từ tệp; trên các bản phân phối mặc định
  dùng `systemd`, nếu thiếu dòng này thì jail sẽ không bao giờ nhìn thấy tệp
  nhật ký.
- `maxretry = 1`: một dòng tương ứng với một lệnh cấm. `bantime` là thời
  gian riêng của fail2ban: thời hạn đặt trong Shieldon không được truyền sang
  đây, và việc gỡ cấm trong Shieldon không tự gỡ cấm trong fail2ban. Hãy gỡ
  cấm tại đó nữa: `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- Đưa địa chỉ của chính bạn và của hệ thống giám sát vào `ignoreip`.
- Kiểm tra bộ lọc bằng
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` và kiểm tra cấu hình
  bằng `sudo fail2ban-client --test`.
- Xoay vòng tệp nhật ký bằng logrotate như mọi tệp nhật ký khác; fail2ban
  sẽ tự theo dõi tệp.

## Xem thêm {#see-also}

- [Tường lửa biên](edge-firewalls.md): đẩy chính những lệnh cấm đó lên CDN
  hoặc cloud WAF.
- [Sự kiện](how-it-works.md#events): các sự kiện mà Shieldon phát ra.
