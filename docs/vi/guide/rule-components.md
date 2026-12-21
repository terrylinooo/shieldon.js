# Thành phần quy tắc

[Tất cả tài liệu](README.md)

Trong gói PHP, trang Thành phần quy tắc (Rule components) của bảng quản trị
sắp xếp thứ tự các bước kiểm tra, bật và tắt chúng, đánh giá mọi thứ tự trước
khi lưu, tạo thành phần mới mà không cần viết mã, và chạy thử một yêu cầu qua
quy trình kiểm tra. Bảng quản trị không được chuyển sang, nhưng mọi thành phần
đứng sau nó thì có. Trang này trình bày mã định danh của các bước, bộ kiểm tra
thứ tự, các thành phần tạo từ dữ liệu, việc chạy thử một yêu cầu, và cách lưu
một thứ tự dưới dạng cài đặt khi chạy. Để tìm hiểu bản thân các bước, xem
[Cách hoạt động](how-it-works.md).

## Mã định danh của các bước {#stage-ids}

Mỗi bước tự mô tả được mình (`static describe()`, xem
[Mở rộng](extending.md#describing-your-stage)) đều có một mã định danh, một
loại (rule, filter hoặc custom), các phán quyết nó có thể đưa ra và chi phí
của nó trên mỗi yêu cầu (kiểm tra trong bộ nhớ, một lần tra cứu kho lưu trữ,
ghi bộ đếm hoặc tra cứu DNS). Các mã định danh sẵn có là `ip`, `rule_list`,
`trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`, `rdns`,
`frequency`, `cookie`, `referer`, `multi_session` và `session_limit`; mã định
danh của một thành phần là `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## Kiểm tra thứ tự {#the-order-check}

`OrderJudge` đánh giá một thứ tự và liệt kê những gì nó phát hiện, mỗi phát
hiện là một `OrderFinding` gồm `problem` (vấn đề), `stage` (bước gây ra vấn
đề) và `other` (bước liên quan); `isError()` cho biết đó là lỗi hay cảnh báo.
Hãy đánh giá thứ tự của quy trình kiểm tra trong một bài test hoặc lúc khởi
động. Một `PipelineLayout` giữ các bước theo thứ tự, mỗi bước ở trạng thái
bật hoặc tắt:

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

Một số quy tắc áp dụng cho mọi bước, dựa trên những gì bước đó khai báo:

| Phát hiện                                                                                           | Mức độ                                                                                | Lý do                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Một bước có thể cho phép chạy bên dưới một bộ lọc                                                   | lỗi đối với các bước của Shieldon, cảnh báo đối với thành phần hoặc bước của ứng dụng | Khách truy cập được bước đó cho qua đã bị đếm, và có thể bị thử thách, từ trước. Một thành phần có thể cố tình làm vậy (đếm tất cả mọi người, rồi cho API bỏ qua kiểm tra cookie). |
| Một bước từ chối hoặc thử thách (không phải bộ lọc, và không thể cho phép) chạy bên dưới một bộ lọc | cảnh báo                                                                              | Yêu cầu bị đếm trước, và bộ lọc có thể thử thách hoặc cấm nó thay cho bước kia.                                                                                                    |
| Một bước tra cứu DNS không thể cho phép chạy trước một bước từ chối ít tốn kém hơn                  | cảnh báo                                                                              | Yêu cầu mà bước rẻ hơn đáng lẽ đã từ chối lại tốn một lần tra cứu.                                                                                                                 |
| Tất cả các bước đều tắt                                                                             | cảnh báo                                                                              | Mọi yêu cầu đều được cho qua.                                                                                                                                                      |

Các quy tắc khác bảo vệ những gì quản trị viên kỳ vọng ở các bước của chính
Shieldon, dựa theo mã định danh của chúng:

| Phát hiện                                                                                                                                                             | Mức độ                                                                                              | Lý do                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Quy tắc lưu trữ (`rule_list`) chạy bên dưới một bước chặn (không phải bộ lọc), ngoại trừ quy tắc IP và bước có thể cho phép (hàng tiếp theo)                          | lỗi                                                                                                 | Một địa chỉ được cho phép bằng `AllowIp` vẫn có thể bị chặn.                                         |
| Một bước có thể cho phép, ngoại trừ quy tắc IP, chạy bên trên quy tắc lưu trữ                                                                                         | lỗi đối với trình thu thập dữ liệu đáng tin cậy, cảnh báo đối với thành phần hoặc bước của ứng dụng | Những ai được bước đó cho vào sẽ bỏ qua lệnh cấm thủ công và lệnh cấm tạm thời.                      |
| Quy tắc IP (`ip`) chạy bên dưới một bước chặn, ngoại trừ quy tắc lưu trữ                                                                                              | lỗi                                                                                                 | Danh sách cho phép của nó không còn được ưu tiên.                                                    |
| Quy tắc lưu trữ chạy bên trên quy tắc IP                                                                                                                              | cảnh báo                                                                                            | Một lệnh cấm được ưu tiên hơn danh sách IP cho phép.                                                 |
| Một thành phần hoặc bước của ứng dụng có thể cho phép chạy bên trên quy tắc IP                                                                                        | cảnh báo                                                                                            | Những ai được nó cho vào sẽ bỏ qua danh sách IP bị từ chối.                                          |
| Một bước chặn (không phải bộ lọc) và không thể cho phép, ngoại trừ quy tắc IP, quy tắc lưu trữ và bước yêu cầu cấm, chạy bên trên trình thu thập dữ liệu đáng tin cậy | cảnh báo                                                                                            | Một công cụ tìm kiếm thật khớp với bước đó sẽ bị chặn trước khi kịp được xác minh.                   |
| Một bước yêu cầu cấm (honeypot, probe quét lỗ hổng) chạy bên trên một bước có thể cho phép, ngoại trừ quy tắc IP và quy tắc lưu trữ                                   | cảnh báo                                                                                            | Bất kỳ ai mà bước kia đáng lẽ cho vào, chẳng hạn một trình thu thập dữ liệu đáng tin cậy, sẽ bị cấm. |
| Giới hạn trực tuyến chạy mà không có bộ lọc tần suất bên trên                                                                                                         | cảnh báo                                                                                            | Một bot bỏ cookie sẽ chiếm một chỗ trên mỗi yêu cầu.                                                 |
| Quy tắc lưu trữ bị tắt trong khi lệnh cấm tạm thời đang bật                                                                                                           | cảnh báo                                                                                            | Các lệnh cấm được lưu nhưng không có gì thực thi chúng.                                              |

Vì vậy, hãy giữ [honeypot](honeypot.md#where-it-sits-in-the-order) và
[probe quét lỗ hổng](scanner-probes.md#hits-that-do-not-ban) bên dưới quy tắc
IP, quy tắc lưu trữ và trình thu thập dữ liệu đáng tin cậy, như trong thứ tự
Shieldon cung cấp sẵn. `orderProblemNeedsConfirmation(problem)` chỉ ra những
phát hiện làm nới lỏng tường lửa (mọi bước đều tắt, quy tắc lưu trữ bị tắt
trong khi lệnh cấm tạm thời đang bật, một thành phần hoặc bước của ứng dụng có
thể cho phép được đặt bên trên quy tắc lưu trữ hoặc quy tắc IP), để màn hình
quản trị của riêng bạn yêu cầu nhập lại mật khẩu trước khi lưu một thứ tự như
vậy.

## Thành phần tạo từ dữ liệu {#components-built-from-data}

Thành phần là một bước được tạo từ dữ liệu thay vì mã nguồn: một cái tên, mục
đích sử dụng, từ một đến 20 điều kiện, và việc yêu cầu phải thỏa mãn tất cả
hay chỉ cần một trong số đó, rồi cho phép, từ chối hoặc thử thách yêu cầu.
Một điều kiện đọc đường dẫn, phương thức, một header (có gửi, bằng, chứa), user
agent (chứa, bằng) hoặc địa chỉ (nằm trong một dải IPv4 hoặc IPv6), và có thể
được phủ định. Hãy lưu chúng trong một kho lưu trữ của riêng bạn (cấu trúc
giống bảng `shieldon_components` của gói PHP) và chạy mỗi thành phần dưới dạng
một `ComponentStage`:

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

`Component.fromArray()` ném ra `InvalidComponentError` kèm tên trường bị lỗi
(`conditions.2.value`) khi dữ liệu không hợp lệ, nhờ đó một dòng dữ liệu bị
sửa tay sẽ không bao giờ âm thầm trở thành một quy tắc yếu hơn. Một yêu cầu bị
thành phần chặn sẽ nhận lý do `custom_rule`, với tên của thành phần làm chi
tiết.

### Cách khớp đường dẫn {#how-a-path-is-matched}

- Đường dẫn của yêu cầu được đọc theo hai cách, cả hai đều được giải mã một
  lần: theo cách router khớp nó (`visitor.routerPath`: bỏ `/` ở cuối, giữ
  nguyên `//` ở đầu, `.`, `..` và `/` được mã hóa), và dạng đã phân giải
  (`visitor.normalizedPath`, với các thành phần trên được thu gọn). Vì vậy
  `/%61dmin` và `/admin/` đều là `/admin` theo cả hai cách, trong khi
  `/x/../admin`, `//admin` và `/admin%2F` là những route khác đối với router
  và là `/admin` khi đã phân giải. "Bắt đầu bằng" không bao giờ coi một đoạn
  rỗng là nằm dưới đường dẫn, nên `/webhooks//x` không nằm dưới `/webhooks`.
- Một thành phần từ chối hoặc thử thách sẽ khớp khi các điều kiện của nó đúng
  với một trong hai cách đọc, nên `/x/../admin` vẫn bị chặn bởi một lệnh từ
  chối trên `/admin`; một thành phần cho phép chỉ khớp khi điều kiện đúng với
  cả hai, nên `/x/../webhooks` hay `/webhooks/../admin` không thể mượn quyền
  cho phép được viết cho `/webhooks`. Điều kiện đường dẫn bị phủ định cũng
  tuân theo quy tắc này: lệnh từ chối "POST và không phải `/api`" sẽ chặn
  `POST /login/../api`.
- Đường dẫn trong điều kiện được viết ở dạng đã phân giải (các ký tự thoát
  `%`, `//`, `.`, `..` và `/` ở cuối đều bị từ chối).
- "Bằng" so sánh toàn bộ đường dẫn; "bắt đầu bằng" dừng ở ranh giới đoạn, nên
  `/webhooks` khớp với `/webhooks` và `/webhooks/github` nhưng không khớp với
  `/webhooksevil`; dấu `*` trong mẫu đại diện cho một chuỗi ký tự bất kỳ, bao
  gồm cả `/`.
- Phương thức `GET` cũng khớp với `HEAD`.

Không có biểu thức chính quy, nên một điều kiện không thể bị làm cho chậm; một
mẫu chứa tối đa 8 dấu `*`. Thành phần không đọc được query string hay body
(một `Visitor` không chứa cả hai). Với bất cứ điều gì một điều kiện không diễn
đạt được, hãy viết một [bước của riêng bạn](extending.md#your-own-stage).

## Chạy thử một yêu cầu {#try-a-request}

`PipelineTrial` chạy một yêu cầu mẫu qua một layout và cho biết bước nào sẽ
quyết định nó và vì sao. Chỉ những bước kiểm tra trong bộ nhớ mới chạy (quy
tắc IP, user agent và header, các thành phần, và bước của ứng dụng có khai báo
như vậy): quy tắc lưu trữ, trình thu thập dữ liệu đáng tin cậy, quy tắc DNS
ngược, honeypot, probe và các bộ lọc đều bị bỏ qua, nên một lần chạy thử không
đếm, không lưu và không tra cứu gì cả. Bạn truyền vào một hàm dựng bước cho
mỗi mục:

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

`result.steps` liệt kê mọi bước cùng kết quả của nó: `passed`, `decided`,
`skipped`, `off` hoặc `not_reached`.

## Lưu một thứ tự {#storing-an-order}

Để quản trị viên thay đổi thứ tự mà không cần triển khai lại, hãy lưu nó dưới
dạng cài đặt khi chạy, đè lên thứ tự bạn đã cấu hình. `ArrangePipeline` đánh
giá thứ tự mới và từ chối thứ tự có lỗi (`PipelineRefusedError`, kèm các phát
hiện); nếu không, nó chỉ lưu những gì khác với cấu hình (`pipeline.order`,
`pipeline.enabled`, `pipeline.disabled`) thông qua `UpdateSettings`:

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

Trên mỗi máy chủ, hãy dựng layout với cấu hình đã lưu làm đối số thứ tư
(`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) và dựng quy trình kiểm tra từ
`layout.enabled()`, rồi dựng lại mỗi khi `SettingsUpdated` báo rằng chúng đã
thay đổi. Một bước đang tắt sẽ không bao giờ được khởi tạo, nên hàm tạo của nó
không tốn chi phí nào.

## Xem thêm {#see-also}

- [Cách hoạt động](how-it-works.md): các bước và phán quyết của chúng.
- [Mở rộng](extending.md): các bước của riêng bạn, tự mô tả mình cho bộ kiểm
  tra thứ tự.
- [Cấu hình](configuration.md#run-time-settings): các cài đặt dùng để lưu thứ tự.
