/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'كيف أُعِدّ هذا التثبيت وهل هو سليم، دون قراءة البيئة أو الإعدادات يدويًا. للقراءة فقط: لا شيء في هذه الصفحة يغيّر أي إعداد.',
  'system.healthIntro': 'فحوص المخازن والإعدادات وجدران الحماية الطرفية، تعمل في كل مرة تُحمَّل فيها هذه الصفحة، دون اتصالات بالشبكة.',
  'system.healthNetworkIntro': 'فحوص المخازن والإعدادات وجدران الحماية الطرفية: طُلبت من كل جدار حماية طرفي قائمته.',
  'system.envVar': 'البيئة:',
  'system.storageIntro': 'تُحفظ العدّادات قصيرة الأمد في مخزن العدّادات، والقواعد وسجل جدار الحماية والإعدادات في قاعدة البيانات، أو في ذاكرة هذه العملية إن لم توجد قاعدة بيانات. إفراغ مخزن العدّادات يعيد العدّادات من البداية فقط: لا يُرفع أي حظر.',
  'system.storage.settings.what': 'ما غُيّر في صفحة الإعدادات، فوق الإعدادات الثابتة التي يقدّمها التطبيق.',
  'system.storage.hint.single_server': 'مناسب لخادم واحد يشغّل عملية واحدة. مع عدة عمليات، أو خلف موازن أحمال، يعدّ كلٌّ منها وحده، فتمرّ الطلبات الموزعة على الخوادم تحت الحدود: استخدم خادم قاعدة بيانات أو ذاكرة تخزين مؤقت مشتركة.',
  'system.storage.custom': 'مخزن خاص بالتطبيق، مُعطى بدلًا من مخزن Shieldon:',
  'mcp.notInstalledHint': 'خادم MCP غير متاح بعد في هذا الإصدار المنقول.',
  'logo.configured': 'مضبوط في خيارات لوحة التطبيق',
  'edge.unreadable': 'تتعذّر قراءة حالة المزامنة. شغّل الأمر "npx shieldon migrate".',
  'secret.hintConfig': 'مصدره الإعدادات الثابتة التي يقدّمها التطبيق، ولا يُحفظ هنا. أي قيمة تُدخلها هنا تُحفظ مشفَّرة ولا تُعرض مرة أخرى أبدًا.',
  'edgePage.proxyNone': 'لا شيء: يحدّد الوكلاءُ الموثوقون المُمرَّرون إلى جدار الحماية عنوانَ IP للعميل.',
  'system.storage.hint.uncached': 'يقرأ كل طلب الإعدادات المحفوظة دون نسخة مخزّنة مؤقتًا: هذا يعمل، لكن بتكلفة قراءة واحدة لكل طلب.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'غير متاح بعد في هذا الإصدار المنقول',
  'system.state.mcp.not_installed': 'غير متاح بعد في هذا الإصدار المنقول',
} satisfies PortMessages;
