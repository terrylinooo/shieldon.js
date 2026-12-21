# Cảnh báo

[Tất cả tài liệu](README.md)

Shieldon thông báo cho bạn khi cấm một địa chỉ: trên Slack, trên Discord hoặc
trên Telegram, thông qua `fetch` toàn cục, mà không cần cài thêm gói nào. Trang
này hướng dẫn cách nối các kênh vào sự kiện của tường lửa, kiểm tra chúng,
chọn loại lệnh cấm, cơ chế chống ngập thông báo, gửi cảnh báo sau khi phản
hồi, và các kênh khác.

## Thiết lập kênh gửi {#setting-up-the-channels}

Tạo các kênh từ cấu hình của bạn, rồi đưa các listener của chúng cho
`EventDispatcher` mà `Firewall` và các hành động sử dụng:

<!-- test/plain-node-alerts.test.ts runs this wiring. -->

```ts
import {
  AlertChannels,
  AlertComposer,
  AlertKind,
  AlertThrottle,
  BanIp,
  EventDispatcher,
  FetchWebhookPoster,
  SendBanAlerts,
  VisitorBlocked,
  listen,
} from 'shieldon';

// A short timeout: the request that caused the ban waits for the channels.
const poster = new FetchWebhookPoster({ timeout: 3000 });

// Only the channels you configured: an empty or missing setting leaves its
// channel out. A malformed one (a token with a typo) costs its own channel,
// reported, not the request. Telegram needs both its token and the chat id.
const channels = AlertChannels.fromSettings(poster, {
  slack_webhook_url: process.env['SHIELDON_SLACK_WEBHOOK_URL'] ?? null,
  discord_webhook_url: process.env['SHIELDON_DISCORD_WEBHOOK_URL'] ?? null,
  telegram_bot_token: process.env['SHIELDON_TELEGRAM_BOT_TOKEN'] ?? null,
  telegram_chat_id: process.env['SHIELDON_TELEGRAM_CHAT_ID'] ?? null,
});

const alerts = SendBanAlerts.throttled(
  channels,
  // One alert per kind every 10 minutes, then "N more bans during this period".
  new AlertThrottle(counters, clock, { window: 600 }),
  {
    writer: new AlertComposer({ site: 'example.com', timezone: 'Asia/Taipei' }),
    kinds: [AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan],
  },
);

// The alerts' listeners and your own, such as a log of blocked visitors.
const events = new EventDispatcher(alerts.listeners(), [
  listen(VisitorBlocked, (event) => {
    console.log(`Shieldon blocked ${event.visitor.ip}`);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
const ban = new BanIp(rules, clock, events); // manual bans alert too
```

- Hãy giữ các URL webhook và bot token trong cấu hình của bạn: chúng là thông
  tin bí mật. Các bộ gửi giữ chúng trong một `Secret`, nên chúng không bao giờ
  xuất hiện trong những gì bộ gửi ném ra hay báo cáo, trong `console.log()`
  của chúng, cũng như trong `JSON.stringify()`, vốn từ chối chúng.
- `AlertChannels.fromSettings()` bỏ qua kênh có thiết lập sai định dạng và báo
  cáo điều đó (ra standard error, hoặc tới tham số thứ ba của nó, một callback
  `report`); các kênh khác và yêu cầu vẫn tiếp tục.
  `AlertComposer`, `AlertThrottle` và `SendBanAlerts` ném ra
  `InvalidAlertSettingError` khi gặp tùy chọn sai định dạng, một cách có chủ
  ý, để lỗi gõ nhầm không bao giờ bị âm thầm thay thế: hãy truyền hằng số.

## Kiểm tra kênh gửi {#testing-the-channels}

Gửi một tin nhắn thử nghiệm tới mọi kênh:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Kết quả trả về là lỗi của từng kênh, hoặc `null` khi tin nhắn đã được gửi đi:
dịch vụ đích đã trả lời gì ("Telegram answered with HTTP 400: Bad Request:
chat not found") hoặc thiết lập nào bị sai định dạng.

## Loại lệnh cấm {#kinds}

`kinds` liệt kê các loại lệnh cấm sẽ gửi cảnh báo, dưới dạng giá trị
`AlertKind`:

| Loại            | Khi nào                                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Một lệnh cấm tạm thời trở thành vĩnh viễn ([leo thang](how-it-works.md#bans)).                                                                      |
| `temporary_ban` | Một khách truy cập bị thử thách bị cấm tạm thời; xảy ra thường xuyên trên trang web đông khách.                                                     |
| `manual_ban`    | Quản trị viên cấm một địa chỉ (`BanIp`).                                                                                                            |
| `honeypot_ban`  | Một client yêu cầu một [URL mồi nhử](honeypot.md) và bị cấm.                                                                                        |
| `probe_ban`     | Một client liên tục dò tìm [các đường dẫn mà trình quét thường thử](scanner-probes.md) và bị cấm; xảy ra thường xuyên trên mọi trang web công khai. |
| `stage_ban`     | Một [bước của riêng bạn](extending.md#asking-for-a-ban) từ chối một khách truy cập và yêu cầu cấm.                                                  |

Mặc định chỉ có `ban_escalated`: các lệnh cấm vĩnh viễn, giống như trong
Shieldon 2.x.

## Cách cảnh báo được gửi {#how-alerts-are-sent}

- **Trong lúc xử lý yêu cầu, trừ khi bạn trì hoãn chúng.** Cảnh báo của một
  lệnh cấm được listener gửi đi trong khi yêu cầu gây ra lệnh cấm phải chờ.
  Khi có điều tiết, một lệnh cấm gửi tối đa hai tin nhắn cho mỗi kênh (bản
  tóm tắt của các cửa sổ trước, rồi đến cảnh báo của chính nó), nên trong
  trường hợp xấu nhất yêu cầu đó phải chờ khoảng 2 x số kênh x thời gian chờ.
  Thay vào đó, hãy gửi cảnh báo sau khi phản hồi
  ([bên dưới](#sending-alerts-after-the-response)) để khách truy cập hoàn
  toàn không phải chờ.
- **Chống ngập thông báo.** Một cảnh báo cho mỗi loại trong mỗi cửa sổ thời
  gian, mặc định 10 phút. Các lệnh cấm sau đó được đếm lại, và khi cửa sổ kết
  thúc, một bản tóm tắt duy nhất sẽ báo có bao nhiêu lệnh cấm đã diễn ra
  ("example.com: 37 more temporary bans during this period"). Bản tóm tắt được
  gửi kèm cảnh báo đầu tiên của một cửa sổ sau đó, và sẽ bị bỏ qua nếu không
  có cảnh báo nào trong khoảng `lookback` (mặc định sáu cửa sổ, tức một giờ).
  Để gửi nó ngay cả khi không có lệnh cấm nào tiếp theo, hãy gọi
  `alerts.flush()` từ một tác vụ định kỳ ít nhất một lần mỗi cửa sổ, được tạo
  giống như cách các yêu cầu tạo ra nó (cùng kho lưu trữ, `window`, `scope` và
  `kinds`). Số đếm nằm trong `CounterStore`, nên mọi tiến trình dùng chung kho
  này đều chia sẻ chung giới hạn. Các cửa sổ chạy theo đồng hồ (10:00, 10:10,
  ...), không tính từ lệnh cấm đầu tiên. `SendBanAlerts.unthrottled()` gửi
  mọi cảnh báo.
- **Không có gì được thử lại**, và không có gì bị ném vào yêu cầu: một kênh
  thất bại sẽ được báo cáo và các kênh khác vẫn tiếp tục.
- **Câu chữ.** Tin nhắn là văn bản thuần, bằng tiếng Anh trừ khi bạn cung cấp
  `messages` của riêng mình cho `AlertComposer` (theo khóa, xem
  `AlertComposer.MESSAGES`; các khóa còn thiếu vẫn dùng tiếng Anh), kèm một
  quy tắc `plural` cho các bản tóm tắt. `timezone` là múi giờ dùng để ghi thời
  gian (mặc định UTC).

## Gửi cảnh báo sau khi phản hồi {#sending-alerts-after-the-response}

Giữ lại các sự kiện cấm bằng `DeferredAlerts` và gửi cảnh báo của chúng sau
khi phản hồi đã được gửi đi:

```ts
import { DeferredAlerts } from 'shieldon';

const deferred = new DeferredAlerts(alerts);
const events = new EventDispatcher(deferred.listeners());

// In your listener, or in a middleware of your own:
res.on('finish', () => {
  void deferred.send();
});
```

## Telegram {#telegram}

Tạo một bot bằng @BotFather, thêm bot vào nhóm hoặc kênh (hoặc bắt đầu trò
chuyện với bot), và dùng ID dạng số của cuộc trò chuyện (`-100...` cho nhóm và
kênh) hoặc `@name` của kênh công khai. `telegram_api_base` trỏ tới máy chủ Bot
API của riêng bạn. Telegram không có cách nào ngăn một tin nhắn ping người
khác, nên một `@username` trong tên trang của bạn sẽ gửi thông báo tới thành
viên đó; Discord thì không ping ai cả.

## Các kênh khác {#other-channels}

Một `AlertSender` chỉ có một phương thức, `send(alert)`, hoàn tất (resolve)
khi cảnh báo được gửi đi và bị từ chối (reject) khi không gửi được. Hãy đưa
bộ gửi của bạn cho `AlertChannels` theo tên, cùng hoặc không cùng các kênh có
sẵn:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Với mọi nhu cầu khác, mỗi lệnh cấm đều phát ra một sự kiện để bạn lắng nghe;
xem [Sự kiện](how-it-works.md#events) và ví dụ [fail2ban](fail2ban.md).

## Xem thêm {#see-also}

- [Chạy trên nhiều máy chủ](several-servers.md): kho bộ đếm dùng chung.
- [Cấu hình](configuration.md#run-time-settings): các loại cảnh báo dưới dạng
  cài đặt khi chạy.
