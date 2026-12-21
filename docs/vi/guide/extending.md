# Mở rộng

[Tất cả tài liệu](README.md)

Các phần của Shieldon nằm sau những hợp đồng (contract) nhỏ, nên bạn có thể
thêm phần của riêng mình: bước, trình điều khiển CAPTCHA,
cài đặt, kho lưu trữ, kênh cảnh báo và bộ phân giải. Trang này trình bày
từng loại, cùng những gì tường lửa mong đợi ở chúng.

## Bước của riêng bạn {#your-own-stage}

Triển khai `Stage`: `inspect(visitor)` trả về một `Verdict` để quyết định,
hoặc `null` để nhường bước tiếp theo quyết định, theo cách đồng bộ hoặc
dưới dạng Promise. Gán `Reason.CustomRule` cho các phán quyết của nó và ghi
rõ quy tắc nào đã khớp trong phần chi tiết. Thêm phương thức
`reset(visitor)` nếu bước có đếm theo từng khách truy cập
(`Resettable`), để khi giải xong CAPTCHA số đếm của nó được đặt lại từ đầu.

```ts
import { Reason, Verdict, type Stage, type Visitor } from 'shieldon';

export class BlockWpLoginProbes implements Stage {
  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/wp-login.php')
      ? Verdict.deny(Reason.CustomRule, { detail: 'probe for WordPress' })
      : null;
  }
}
```

Khi không có bước nào quyết định, phán quyết của quy trình kiểm tra là
`Verdict.undecided()`, với hành động là `Action.Allow`: hãy kiểm tra phán
quyết bằng `isAllowed()` hoặc thuộc tính `action` của nó, không bao giờ so
sánh trực tiếp với `Verdict.allow()`.

### Mô tả bước của bạn {#describing-your-stage}

Một phương thức tĩnh `describe()` trả về `StageDescription` sẽ cấp cho bước
một id, một tên gọi, những gì nó quyết định và chi phí của nó, được đọc mà
không cần khởi tạo bước; `OrderJudge` dựa vào đó để đánh giá một thứ tự:

```ts
import { Action, StageCost, StageDescription, StageKind } from 'shieldon';

export class BlockCountries {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'app.countries',
      name: 'Countries',
      description: 'Denies requests from the blocked countries. One GeoIP lookup in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  // inspect(visitor) { ... }
}
```

### Yêu cầu một lệnh cấm {#asking-for-a-ban}

Một bước có thể yêu cầu tường lửa cấm khách truy cập, giống như honeypot
và probe quét lỗ hổng: trả về
`Verdict.deny(reason, { ban: BanRequest.for(3600) })` (hoặc
`BanRequest.forGood()`), và mô tả nó với `bans: true`. Truyền cho `Firewall`
một `RequestedBans` để lưu chúng; địa chỉ nội bộ không bao giờ bị cấm.
`BanRequest.for(3600).waitingFor(3, 600)` chờ đến yêu cầu thứ ba như vậy từ
địa chỉ đó trong vòng 600 giây; `RequestedBans` đếm chúng trong kho bộ đếm mà
bạn truyền vào (`{ counters }`), và cấm ngay từ yêu cầu đầu tiên nếu không
có kho đó. Lệnh cấm được [gửi cảnh báo](alerts.md) dưới dạng `stage_ban`.

## CAPTCHA của riêng bạn {#your-own-captcha}

Triển khai `CaptchaInterface`; xem
[Trình điều khiển CAPTCHA](captcha.md#your-own-driver).

## Cài đặt của riêng bạn {#your-own-settings}

Thêm cài đặt của riêng bạn vào lược đồ, để `UpdateSettings` kiểm tra và lưu
chúng giống như cài đặt của Shieldon, và `Settings.resolve()` gán kiểu cho
chúng:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Mỗi cài đặt có một kiểu (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) và có thể có một
khoảng giá trị (`min`, `max`), một `pattern` mà mọi chuỗi phải khớp, hoặc các
lựa chọn `choices` duy nhất được phép. Hãy truyền cùng một lược đồ cho
`UpdateSettings` và cho `Settings.resolve()`; xem
[Cấu hình](configuration.md#run-time-settings).

## Kho lưu trữ của riêng bạn {#your-own-stores}

Triển khai các hợp đồng (`RuleRepository`, `CounterStore`,
`LogRepository`, `SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`): mọi phương thức có thực hiện I/O đều trả về
một Promise. Các bài kiểm thử hợp đồng trong `test/contracts/` cho thấy mỗi
hợp đồng phải làm gì.

- Một `Cache` trên Redis hoặc Memcached cung cấp cho `CacheCounterStore` và
  `CachedResolver` một kho mà mọi tiến trình dùng chung; xem
  [Chạy trên nhiều máy chủ](several-servers.md).
- Một `AlertSender` là một kênh cảnh báo của riêng bạn; xem
  [Cảnh báo](alerts.md#other-channels).
- Một `EdgeBlocklist` là một tường lửa biên của riêng bạn: truyền nó cho
  `EdgeSync` theo tên, bên cạnh các tường lửa biên dựng sẵn.
- Một `AppRoutes` cho bước probe quét lỗ hổng biết những đường dẫn nào
  router của bạn phục vụ; xem
  [Probe quét lỗ hổng](scanner-probes.md#a-route-of-your-app-always-wins).

## Xem thêm {#see-also}

- [Cách hoạt động](how-it-works.md): quy trình kiểm tra mà bước của bạn tham
  gia.
- [Thành phần quy tắc](rule-components.md): bộ kiểm tra thứ tự dùng phần mô
  tả bước của bạn, và các bước được tạo từ dữ liệu.
