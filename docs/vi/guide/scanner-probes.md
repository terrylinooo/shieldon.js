# Probe quét lỗ hổng

[Tất cả tài liệu](README.md)

Các trình quét lỗ hổng luôn thử cùng một loạt đường dẫn trên mọi trang web:
`/.env`, `/.git/config`, `/wp-login.php`, `/phpmyadmin/`, `/backup.sql`,
`/vendor/phpunit/.../eval-stdin.php`, hay tên của một web shell. Bước
`ProbeRule` từ chối các yêu cầu này và cấm client nào tiếp tục thử. Trang này
trình bày cơ chế cấm, danh mục đường dẫn, cách chọn nhóm và viết mẫu khớp, lý
do route của ứng dụng luôn được ưu tiên, và cách bước này nhìn thấy các yêu cầu
không có route nào trả lời.

## Cách hoạt động {#what-it-does}

`ProbeRule` từ chối yêu cầu tới một đường dẫn probe, với bất kỳ phương thức
nào, với lý do `scan_probe`, và cấm client ngay khi nó gửi đủ `banAfter` yêu
cầu như vậy trong vòng `banWindow` giây (mặc định 3 lần trong 10 phút) với
thời hạn `banSeconds` (một ngày; `null` để cấm vĩnh viễn, đồng thời đẩy lệnh
cấm lên [tường lửa biên](edge-firewalls.md)). Dù thế nào thì mỗi probe đều bị
từ chối: bộ đếm chỉ nhằm tha cho một người bấm vào một liên kết cũ, trong khi
trình quét thử hàng chục đường dẫn.

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- Bước này yêu cầu cấm; `RequestedBans` của `Firewall` lưu lệnh cấm và đếm
  các probe trong kho bộ đếm bạn truyền vào. Không có `counters` thì probe đầu
  tiên đã bị cấm; không có `requestedBans` thì không ai bị cấm.
- Số đếm được giữ trong kho bộ đếm, nên được dùng chung giữa các tiến trình và
  máy chủ của bạn khi kho đó được dùng chung.
- Client IPv6 được đếm theo dải mạng (`ipv6Prefix` của `RequestedBans`, mặc
  định /64), giống bộ lọc tần suất; mỗi địa chỉ chạm ngưỡng đếm đều bị cấm.
- Lệnh cấm được phát [cảnh báo](alerts.md) dưới dạng `probe_ban`, vốn không
  nằm trong các loại cảnh báo mặc định, vì hoạt động dò quét là nhiễu nền
  thường trực của mọi trang web công khai.

## Danh mục đường dẫn {#the-catalogue}

Các đường dẫn được chia theo nhóm, lưu trong `DefaultCatalogue.GROUPS` và được
cập nhật cùng với gói:

| Nhóm           | Ví dụ                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`, `.env.*`, `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.htpasswd`, `.DS_Store`, `.idea/`, ở mọi độ sâu                                                  |
| `wordpress`    | `wp-login.php`, `xmlrpc.php`, `wp-config.php*`, `wp-admin/`, `wp-includes/`, `wp-content/plugins/` (không gồm `wp-content/uploads`)                     |
| `db_admin`     | `phpmyadmin*/`, `adminer*.php` ở mọi độ sâu; `/pma/`, `/adminer/` từ thư mục gốc                                                                        |
| `server_info`  | `phpinfo.php`, `info.php`, `server-status`                                                                                                              |
| `cms`          | Các đường dẫn của Drupal, Joomla, Magento, TYPO3 và các CMS khác                                                                                        |
| `frameworks`   | `_ignition/`, `telescope/`, `horizon/`, `_debugbar/`, `vendor/phpunit/`; `/actuator/` từ thư mục gốc                                                    |
| `config_files` | `config.json`, `config.php.bak`, `web.config`, `docker-compose.yml`, `composer.json`                                                                    |
| `backups`      | `*.sql` và các tệp nén của nó, `backup.zip`, `site.tar.gz`, `*.php.bak` và các bản sao khác của trình soạn thảo; `/backup/`, `/backups/` từ thư mục gốc |
| `webshells`    | `shell*.php`, `c99.php`, `wso*.php`, `alfa*.php`                                                                                                        |
| `devices`      | Các đường dẫn của router, cổng VPN, Exchange, Tomcat, WebLogic và Solr                                                                                  |
| `php_files`    | Bất kỳ URL `.php`, `.asp`, `.aspx` hoặc `.jsp` nào; mặc định tắt, dành cho ứng dụng không phục vụ loại tệp nào trong số đó                              |

Mẫu khớp là một từ thông thường (`backups`, `adminer`, `actuator`) chỉ khớp từ
thư mục gốc, nên `/settings/backups` vẫn thuộc về bạn.

## Chọn nhóm và mẫu khớp {#choosing-groups-and-patterns}

- `DefaultCatalogue.groups()` gồm mọi nhóm trừ những nhóm trong
  `DefaultCatalogue.OFF` (`php_files`). Thay vào đó, hãy truyền tên các nhóm
  muốn loại ra, như ở trên. Hãy dựa trên nó thay vì sao chép các danh sách,
  để mỗi bản cập nhật mang theo những đường dẫn mà trình quét mới bắt đầu dùng.
- Ứng dụng Node.js không phục vụ tệp `.php` nào, nên thường đáng bật
  `php_files`: `DefaultCatalogue.groups([])` giữ lại mọi nhóm.
- Thêm các nhóm của riêng bạn vào đối tượng, trước hoặc sau các nhóm của danh
  mục: chúng được thử theo thứ tự, và một kết quả khớp sẽ nêu tên nhóm của nó.
- Đối số thứ hai của `ProbeCatalogue` liệt kê các ngoại lệ: những đường dẫn
  không bao giờ là probe, chẳng hạn những đường dẫn trang web của bạn phục vụ
  mà không qua ứng dụng, hoặc từng phục vụ (một trang web đã chuyển khỏi
  WordPress vẫn còn các liên kết cũ tới `/wp-content/...`).

Để xem danh mục đánh giá một đường dẫn ra sao, hãy hỏi nó:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## Viết mẫu khớp {#writing-a-pattern}

Mẫu khớp được viết giống các mẫu của danh mục, không dùng biểu thức chính quy:

| Mẫu khớp        | Khớp với                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `/wp-login.php` | Đúng đường dẫn đó, từ thư mục gốc.                                                                  |
| `/wp-admin/`    | Có `/` ở cuối: đường dẫn đó và mọi thứ bên dưới nó.                                                 |
| `/*.sql`        | `*` đại diện cho ký tự bất kỳ trong phạm vi một đoạn.                                               |
| `**/.env`       | Đoạn đầu tiên là `**` khớp ở mọi độ sâu: `/.env`, `/api/.env` và `/laravel/core/.env` đều như nhau. |

Chữ hoa chữ thường được bỏ qua. Một mẫu khớp cần ít nhất 3 ký tự ngoài `*` và
`/`, và tối đa 8 dấu sao, để không mẫu nào có thể chiếm mọi đường dẫn. Mẫu
khớp không được kết thúc một đoạn bằng dấu chấm, vì không đường dẫn nào được
so sánh còn giữ nó. Mẫu khớp không hợp lệ sẽ ném ra
`InvalidProbePatternError` khi danh mục được tạo.

Đường dẫn được so sánh ở dạng đã giải mã và phân giải, `\` được đọc thành `/`,
mỗi đoạn bị cắt tại byte NUL và bỏ dấu chấm cùng khoảng trắng ở cuối, nên
`/%2eenv`, `//.env`, `/x/../.env`, `/.ENV` và `/.env.` đều là `/.env`.

## Route của ứng dụng luôn được ưu tiên {#a-route-of-your-app-always-wins}

Đường dẫn mà ứng dụng của bạn phục vụ không bao giờ là probe, bất kể mẫu khớp
nói gì: một ứng dụng phục vụ `/info.php` vẫn giữ được nó. Hãy cho bước này biết
những đường dẫn nào thuộc về bạn bằng `routes`, một `AppRoutes`: chỉ có một
phương thức, `answering(visitor)`, cho biết phần nào của ứng dụng trả lời
đường dẫn của khách truy cập, hoặc trả về `null`.

- `StaticAppRoutes` nhận danh sách đường dẫn ứng dụng của bạn phục vụ, viết
  dưới dạng mẫu khớp (`'/info.php'`, `'/admin/'`, `'**/status.json'`).
- Với router của riêng bạn, hãy hiện thực `answering()` dựa trên cơ chế khớp
  của router. Nó phải trả lời ngay lập tức (bước này quyết định trong bộ nhớ)
  và không bao giờ ném lỗi: một đường dẫn nó không xác định được thì không
  thuộc về ứng dụng.
- Một route catch-all (route dự phòng của ứng dụng một trang, `app.get('*')`)
  trả lời mọi đường dẫn, nên không được tính: hãy trả về `null` cho nó, nếu
  không route catch-all sẽ cho mọi probe đi qua.

## Tiếp nhận các probe không có route nào trả lời {#reaching-the-probes-no-route-answers}

![Cách một probe quét lỗ hổng tới được tường lửa: middleware chạy trước router của bạn trên mọi yêu cầu, nên một đường dẫn không có route nào trả lời, một đường dẫn bị route catch-all nhận, và một đường dẫn do route của bạn phục vụ đều tới được bước probe quét lỗ hổng; một probe bị từ chối với mã 403 được ghi là scan_probe và client bị cấm ở probe thứ ba trong vòng 10 phút, còn đường dẫn ứng dụng của bạn phục vụ (AppRoutes) sẽ đi tới trình xử lý của bạn.](../../images/probes.svg)

Hầu hết các probe không khớp với route nào của ứng dụng. Middleware của
Shieldon chạy trước router của bạn, trên mọi yêu cầu, nên nó vẫn nhìn thấy
chúng: hãy đặt nó lên đầu tiên, trước các route, tệp tĩnh và trình xử lý 404.
Một yêu cầu mà tường lửa không bao giờ thấy thì không thể bị từ chối: một trang
được cache phía trước ứng dụng (một CDN, một tệp tĩnh do web server phục vụ)
không bao giờ tới được Node.js, và một probe do web server tự trả lời cũng vậy.

## Các lượt truy cập không bị cấm {#hits-that-do-not-ban}

Phần còn lại hoạt động giống như với [honeypot](honeypot.md#hits-that-do-not-ban):

- Địa chỉ nội bộ bị từ chối nhưng không bao giờ bị cấm.
- Lệnh cấm thủ công được giữ nguyên.
- Một client khai user agent của trình thu thập dữ liệu đáng tin cậy mà không
  được xác minh sẽ bị cấm tối đa 10 phút, khi bạn truyền `crawlers`.
- Yêu cầu từ trình duyệt được tạo cho một trang web khác (một thẻ `<img>` trên
  trang của ai đó trỏ tới `/.env`) bị từ chối nhưng không bị cấm, trừ khi bạn
  truyền `banCrossSite: true`; xem
  [Cấm các yêu cầu được tạo cho trang web khác](cross-site-bans.md) để biết
  công tắc này bắt được gì và không bắt được gì.

Hãy giữ bước này bên dưới quy tắc IP, quy tắc lưu trữ và trình thu thập dữ
liệu đáng tin cậy; hãy cho phép các trình quét bảo mật của riêng bạn trước khi
trỏ chúng vào trang web.

## Xem thêm {#see-also}

- [Honeypot](honeypot.md).
- [Cấm các yêu cầu được tạo cho trang web khác](cross-site-bans.md).
- [Thành phần quy tắc](rule-components.md): bộ kiểm tra thứ tự.
