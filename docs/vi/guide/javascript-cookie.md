# Cookie JavaScript

[Tất cả tài liệu](README.md)

`CookieFilter` thử thách các client không chạy JavaScript. Trang này trình bày
cách bật bộ lọc, đoạn script thiết lập cookie, những yêu cầu nào mang theo
cookie (AJAX, ứng dụng một trang, host khác, API client) và những gì bộ lọc
không ngăn được.

## Bật bộ lọc {#turning-it-on}

1. Đặt bộ lọc vào quy trình kiểm tra, cùng với các bộ lọc khác:

   ```ts
   import { CookieFilter } from 'shieldon';

   const cookieFilter = new CookieFilter(counters, clock); // { name: 'ssjd', value: '1', limit: 5, window: 3600 }

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // ... the other rules and filters
     cookieFilter,
   ]);
   ```

2. In script của nó vào thẻ `<head>` của mọi trang bạn kết xuất, trước các
   script của riêng bạn:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   Đó là một script nội tuyến duy nhất, thiết lập cookie trong 30 ngày:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

Sau đó, trình duyệt gửi cookie này cùng mọi yêu cầu tới cùng host, bao gồm cả
các lời gọi `fetch` và XHR từ trang, nên chúng đều được cho qua. Một yêu cầu
không có cookie được đếm theo từng client: `limit` yêu cầu như vậy (5) trong
vòng `window` giây (một giờ) được cho qua, vì lượt truy cập đầu tiên chưa có
cookie; yêu cầu tiếp theo bị thử thách, và client bị cấm giống như mọi khách
truy cập bị thử thách khác.

## AJAX và API {#ajax-and-apis}

Điều quyết định là client có chạy script hay không, chứ không phải yêu cầu có
phải là AJAX hay không:

| Yêu cầu                                                                      | Có cookie không?                                     |
| ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| `fetch` / XHR từ một trang đã in script                                      | Có, trên cùng host.                                  |
| Ứng dụng một trang có HTML không do máy chủ của bạn kết xuất, trên cùng host | Chỉ khi ứng dụng tự thiết lập cookie (bên dưới).     |
| Front-end trên một host khác (`app.example.com` gọi `api.example.com`)       | Không: cookie chỉ được thiết lập cho host của trang. |
| curl, ứng dụng di động, webhook, máy chủ khác, API client                    | Không.                                               |

Các client không có cookie sẽ bị thử thách sau `limit` yêu cầu; một client yêu
cầu JSON sẽ nhận mã 403 `{"message", "action": "challenge"}`, thứ mà API
client không thể giải. Vì vậy, hãy để các route dành cho những client như vậy
nằm ngoài tường lửa đang chạy bộ lọc này: chỉ gắn middleware cho các trang của
bạn, hoặc cho API một `Firewall` thứ hai có quy trình kiểm tra không chứa bộ
lọc này. Tùy chọn `skip` của middleware (`(req) => boolean`) loại yêu cầu ra
khỏi mọi bước kiểm tra.

## Front-end không do máy chủ của bạn kết xuất {#a-front-end-your-server-does-not-render}

Một front-end không do máy chủ của bạn kết xuất (một ứng dụng một trang tĩnh)
tự thiết lập cùng cookie đó trước yêu cầu đầu tiên của nó, với `name` và
`value` của bộ lọc:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## Những gì bộ lọc không ngăn được {#what-it-does-not-stop}

Cookie không mang bí mật nào và không thể là `HttpOnly`, vì JavaScript ghi nó.
Một bot tự đặt cookie bằng tay sẽ đi qua: bộ lọc chỉ loại bỏ những client hoàn
toàn không chạy script, và bộ lọc tần suất vẫn đếm tất cả mọi người.

## Xem thêm {#see-also}

- [Cách hoạt động](how-it-works.md#filters): các bộ lọc khác.
- [Trình điều khiển CAPTCHA](captcha.md): những gì client bị thử thách nhìn thấy.
