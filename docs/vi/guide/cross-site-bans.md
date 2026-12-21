# Cấm các yêu cầu được tạo cho trang web khác

[Tất cả tài liệu](README.md)

[Honeypot](honeypot.md) và [probe quét lỗ hổng](scanner-probes.md) cấm một
client vì đã yêu cầu một URL mà không khách truy cập nào của trang web bạn hỏi
tới. Trang này giải thích vì sao một yêu cầu do trình duyệt tạo ra cho một
trang web khác mặc định bị từ chối nhưng không bị cấm, công tắc cấm luôn cả các
yêu cầu đó bắt được những gì, và cái giá phải trả.

## Rủi ro {#the-risk}

Cả hai loại URL đều công khai, nên bất kỳ ai cũng có thể đặt một URL vào trang
web: thẻ `<img src="https://your-site/.env">` trên một diễn đàn sẽ khiến trình
duyệt của mỗi người đọc gửi yêu cầu tới đó, từ chính địa chỉ của người đọc.
Nếu cấm các yêu cầu này, bất kỳ trang nào cũng có thể khiến khách truy cập của
bạn bị cấm.

## Những gì trình duyệt gửi đi {#what-browsers-send}

Trình duyệt cho biết yêu cầu xuất phát từ đâu trong `Sec-Fetch-Site`:

| Giá trị       | Yêu cầu                                                              |
| ------------- | -------------------------------------------------------------------- |
| `same-origin` | Từ chính các trang của bạn.                                          |
| `none`        | Địa chỉ được nhập trực tiếp, hoặc từ dấu trang.                      |
| `same-site`   | Từ một origin khác thuộc cùng trang web (một tên miền phụ cùng cấp). |
| `cross-site`  | Từ bất kỳ trang web nào khác.                                        |

Mặc định, một yêu cầu được tạo cho trang web hoặc origin khác (`cross-site`
hoặc `same-site`) sẽ bị từ chối, nhưng không khiến ai bị cấm. Mỗi bước có một
công tắc để cấm luôn những yêu cầu này, `banCrossSite`, mặc định tắt:

```ts
import { HoneypotRule, ProbeRule } from 'shieldon';

new HoneypotRule(traps, { banCrossSite: true });
new ProbeRule(probes, { banCrossSite: false }); // the default
```

## Công tắc {#the-switch}

- **Tắt** (mặc định): không ai có thể khiến khách truy cập của bạn bị cấm
  bằng cách nhúng URL. Tuy nhiên, header này chỉ là lời khai của client, nên
  một trình quét gửi `Sec-Fetch-Site: cross-site` trong mọi yêu cầu sẽ bị từ
  chối mỗi lần nhưng không bao giờ bị cấm.
- **Bật**: các trình quét đó bị cấm, và bất kỳ khách truy cập nào có trình
  duyệt bị một trang khiến gửi yêu cầu tới URL đó (qua hình ảnh, ping liên
  kết, prefetch, hoặc bấm vào liên kết), trên bất kỳ trang web nào, cũng bị
  cấm, chừng nào trang đó còn tồn tại.

Công tắc này chỉ bắt được trình quét ngây thơ tự giả mạo `cross-site`. Một
trình quét gửi đúng những gì một địa chỉ nhập tay gửi đi
(`Sec-Fetch-Site: none` kèm `Sec-Fetch-Dest: document`) sẽ bị từ chối mỗi lần
nhưng không bao giờ bị cấm, dù công tắc được đặt thế nào: một người dán URL vào
cũng gửi đúng những header đó.

## Vì sao có hai công tắc {#why-there-are-two-switches}

Hai công tắc tách riêng vì mức độ rủi ro khác nhau. Đường dẫn probe thì ai cũng
biết, nên bất kỳ trang nào cũng có thể nhúng một đường dẫn như vậy. Bẫy
honeypot được giấu trong script của bạn, và một trang phải đọc bundle của bạn
mới tìm ra trước; bật công tắc của honeypot vì thế ít tốn kém hơn. Hãy để công
tắc của probe ở trạng thái tắt, trừ khi những trình quét như vậy gây phiền cho
bạn hơn rủi ro kia.

Trình duyệt quá cũ không gửi `Sec-Fetch-*` (Safari trước năm 2023) sẽ bị cấm
dù công tắc thế nào, giống như một trình quét.

## Xem thêm {#see-also}

- [Honeypot](honeypot.md#hits-that-do-not-ban): các lượt truy cập khác mà
  honeypot từ chối nhưng không cấm.
- [Probe quét lỗ hổng](scanner-probes.md#hits-that-do-not-ban).
