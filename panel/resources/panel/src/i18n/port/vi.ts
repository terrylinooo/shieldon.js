/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'Bản cài đặt này được thiết lập thế nào và có ổn không, mà không cần tự đọc biến môi trường hay cấu hình. Chỉ xem: không gì trên trang này thay đổi cài đặt.',
  'system.healthIntro': 'Kiểm tra các kho lưu trữ, cài đặt và tường lửa biên, chạy mỗi lần tải trang này, không gọi mạng.',
  'system.healthNetworkIntro': 'Kiểm tra các kho lưu trữ, cài đặt và tường lửa biên: đã hỏi mỗi tường lửa biên danh sách của nó.',
  'system.envVar': 'Môi trường:',
  'system.storageIntro': 'Các bộ đếm ngắn hạn được giữ trong kho bộ đếm; quy tắc, nhật ký tường lửa và cài đặt được giữ trong cơ sở dữ liệu, hoặc trong bộ nhớ của tiến trình này nếu không có cơ sở dữ liệu. Làm trống kho bộ đếm chỉ khiến các bộ đếm bắt đầu lại: không lệnh chặn nào được gỡ.',
  'system.storage.settings.what': 'Những gì đã thay đổi trên trang Cài đặt, đè lên cài đặt tĩnh mà ứng dụng cung cấp.',
  'system.storage.hint.single_server': 'Ổn trên một máy chủ chạy một tiến trình. Khi có nhiều tiến trình, hoặc sau bộ cân bằng tải, mỗi nơi đếm riêng, và các yêu cầu chia ra nhiều máy chủ sẽ lọt dưới giới hạn: hãy dùng máy chủ cơ sở dữ liệu hoặc bộ nhớ đệm dùng chung.',
  'system.storage.custom': 'Kho lưu trữ riêng của ứng dụng, được đưa vào thay cho của Shieldon:',
  'mcp.notInstalledHint': 'Bản chuyển này chưa có máy chủ MCP.',
  'logo.configured': 'Đặt trong tùy chọn bảng quản trị của ứng dụng',
  'edge.unreadable': 'Không đọc được trạng thái đồng bộ. Hãy chạy "npx shieldon migrate".',
  'secret.hintConfig': 'Lấy từ cài đặt tĩnh mà ứng dụng cung cấp, không lưu ở đây. Giá trị nhập ở đây sẽ được mã hóa khi lưu và không bao giờ hiển thị lại.',
  'system.storage.hint.uncached': 'Mọi yêu cầu đều đọc cài đặt đã lưu, không có bản sao trong bộ nhớ đệm: vẫn hoạt động, nhưng tốn một lần đọc cho mỗi yêu cầu.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Bản chuyển này chưa có',
  'system.state.mcp.not_installed': 'Bản chuyển này chưa có',
  'components.how.config': 'Chuỗi kiểm tra của ứng dụng quy định thứ tự và trạng thái bật/tắt; những gì bạn lưu ở đây sẽ ghi đè lên từng giai đoạn, và “Quay về cấu hình” sẽ bỏ chúng đi. Thay đổi có hiệu lực từ yêu cầu tiếp theo; thứ tự có lỗi sẽ bị từ chối.',
  'components.fromConfig': 'Thứ tự lấy theo chuỗi kiểm tra của ứng dụng cho đến khi bạn lưu một thứ tự ở đây.',
  'components.resetConfirm': 'Bỏ thứ tự và trạng thái bật/tắt đã lưu ở đây? Chuỗi kiểm tra của ứng dụng sẽ quyết định lại kể từ yêu cầu tiếp theo.',
  'components.resetDone': 'Chuỗi kiểm tra lại theo cấu hình của ứng dụng, kể từ yêu cầu tiếp theo.',
  'probes.intro': 'Các nhóm và mẫu của chúng đi kèm Shieldon; cấu hình tĩnh của ứng dụng có thể thay thế (probes.catalogue) hoặc bổ sung (probes.extra). Bạn có thể tắt nhóm, thêm mẫu và ngoại lệ của riêng mình trong phần tùy chọn ở trên; nhóm mới do phiên bản sau thêm vào sẽ được bật. Route của ứng dụng luôn được ưu tiên hơn mẫu, nhưng ứng dụng một trang (SPA) hoặc route bắt mọi đường dẫn sẽ trả lời mọi đường dẫn: hãy liệt kê các đường dẫn nó thực sự phục vụ vào mục ngoại lệ.',
  'blocklist.keepBanNote': 'Khi đó never_block được lưu trong cơ sở dữ liệu cùng toàn bộ danh sách đang áp dụng, nên thay đổi sau này trong cấu hình tĩnh của ứng dụng chỉ có hiệu lực sau khi chọn “Dùng giá trị cấu hình” trên trang Tường lửa biên.',
  'ranges.manualList': '{edge} công bố danh sách ở một địa chỉ mới mỗi tuần: hãy sửa nó bên dưới.',
} satisfies PortMessages;
