# الإعدادات

[جميع الوثائق](README.md)

ليس لـ Shieldon ملف إعدادات: أنت تبني كل مرحلة ومخزن وإجراء بخياراته، في الكود، مرة واحدة عند بدء التشغيل. تسرد هذه الصفحة خيارات كل مرحلة، وتوضح أي الإعدادات يمكن تغييرها وقت التشغيل وكيف تُطبَّق فوق إعداداتك الثابتة، وتصف الإجراءات التي تحظر وتسمح وتعيد الضبط، وتتناول الصفحات التي يراها الزائر وترجماتها. أما خيارات البرمجية الوسيطة نفسها ففي [البرمجية الوسيطة](middleware.md#options).

## المراحل {#the-stages}

تأخذ كل مرحلة خياراتها في كائن. لكل خيار قيمة افتراضية، لذا يعمل `{}` (أو عدم تمرير شيء)، باستثناء المخازن والمحلِّلات التي تحتاجها المرحلة.

| المرحلة              | طريقة البناء                                             | الخيارات (القيم الافتراضية)                                                                                                                                                                               |
| -------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow` و`deny`: عناوين ونطاقات CIDR (لا شيء)؛ `denyAll`: رفض كل من لم يُسمح له (`false`).                                                                                                                 |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | كائن `Escalation` لتفعيل التصعيد (لا شيء): `attempts` (10)، `within` (5)، `resetAfter` (1,800).                                                                                                           |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`)، `denyImpostors` (`true`)، `lookupsPerClient` (10)، `lookupsTotal` (100؛ `null` لعدم وجود حد)، `rememberVerified` (3,600)، `rememberImpostors` (300)، `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86,400؛ `null` للحظر الدائم)، `crawlers` (لا شيء)، `banCrossSite` (`false`). راجع [مصيدة Honeypot](honeypot.md).                                                                            |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86,400؛ `null` للحظر الدائم)، `banAfter` (3)، `banWindow` (600)، `crawlers` (لا شيء)، `banCrossSite` (`false`)، `routes` (لا شيء). راجع [مسابر الفحص](scanner-probes.md).                   |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: أجزاء من وكلاء المستخدم (لا شيء)؛ `denyEmpty` (`false`).                                                                                                                                          |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: اسم ترويسة مقابل جزء أو أجزاء (لا شيء)؛ `require`: ترويسات يجب أن يرسلها كل طلب (لا شيء).                                                                                                         |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: نطاقات (لا شيء)؛ `requireHostname` (`false`)؛ `requireForwardMatch` (`false`).                                                                                                                    |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond` و`perMinute` و`perHour` و`perDay` (كل منها معطّل عند استبعاده أو ضبطه على `null`)؛ `ipv6Prefix` (64).                                                                                          |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`)، `value` (`1`)، `limit` (5)، `window` (3,600)، `ipv6Prefix` (64). راجع [ملف تعريف ارتباط JavaScript](javascript-cookie.md).                                                               |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10)، `window` (3,600)، `ipv6Prefix` (64).                                                                                                                                                        |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5)، `window` (3,600)، `ipv6Prefix` (64).                                                                                                                                                         |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1,000)، `period` (300 ثانية من الاتصال بعد آخر طلب)، `ipv6Prefix` (64).                                                                                                                          |

المحلِّل الخاص بـ `TrustedBotRule` و`RdnsRule` هو `HostnameResolver`: إذ يستعلم `new CachedResolver(new SystemResolver(), cache)` عن DNS عبر `node:dns` بمهلة زمنية ويخزّن الإجابات مؤقتًا في أي `Cache`. ويأخذ `Firewall` الخيارات `temporaryBans` (`new TemporaryBans(rules, clock, 3600)`) و`requestedBans` (`new RequestedBans(rules, clock, { counters })`) و`events` و`clock`. والخيار الخارج عن النطاق المسموح يرمي `InvalidArgumentError` عند بناء المرحلة، فيفشل الخطأ المطبعي عند بدء التشغيل لا مع طلب ما.

## إعدادات وقت التشغيل {#run-time-settings}

تغيّر لوحة التحكم في حزمة PHP بعض الخيارات دون عملية نشر. اللوحة جزء من تكامل Laravel ولم تُنقل، لكن ما تستدعيه نُقل: الإعدادات ومخططها والإجراءات. ابنِ عليها شاشة الإدارة أو واجهة سطر الأوامر أو API الخاصة بك.

يطبّق `Settings.resolve(staticConfig, stored, schema)` الإعدادات المخزنة (`SettingsRepository`) فوق إعداداتك الثابتة، متداخلةً حسب مقاطع المفتاح، ويحدد نوع كل مفتاح يعرفه المخطط: فسلسلة بيئة مثل `"60"` تصبح `60`، و`"false"` تصبح `false`. والقيمة التي لا تناسب إعدادها تُرفض بخطأ `InvalidSettingError` يسمّي الإعداد (`error.key`)، بدلًا من تخطيها، فلا يُضعف مخزنٌ عُدّل يدويًا جدارَ الحماية بصمت أبدًا.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- يسرد `SettingsSchema.defaults()` المفاتيح التي يجوز للمسؤول تغييرها (قوائم IP، وحدود المرشّحات، والحظر، وحظر مصيدة Honeypot ومسابر الفحص، واسم محرك CAPTCHA، والصفحات، ومدة الاحتفاظ بالسجلات، وأنواع التنبيهات، وإعداد الحافة، وترتيب خط أنابيب الفحص). وكل ما يسمّي صنفًا أو اتصالًا أو ملفًا يبقى ثابتًا عن قصد. أضف مفاتيحك الخاصة؛ راجع [التوسيع](extending.md#your-own-settings).
- يفحص `UpdateSettings` النتيجة كاملة قبل كتابة أي شيء (نطاق بنوع خاطئ، أو نوافذ تصعيد معكوسة)، ويمرّرها إلى دالة `check` الخاصة بك لما لا يستطيع تحديده إلا تطبيقك. ولا يُكتب شيء ولا يُعلَن عن شيء عند رفض قيمة.
- تغذّي الإعدادات مراحلك: اقرأها عند بناء المراحل (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`)، وأعد بناء خط أنابيب الفحص عندما يخبرك `SettingsUpdated` بأنها تغيّرت.
- **بيانات الاعتماد.** يمكن تخزين أسرار مزوّدي الحماية الطرفية (`edge.providers.cloudflare.api_token`، ...) مختومةً بواسطة `SecretBox` تعطيه لـ `UpdateSettings` باسم `secrets`؛ ودونه تُرفض. ويفتح `await settings.secret(key, box)` أحدها في كائن `Secret`. و`SecretBox` عبارة عن دالتين، `seal()` و`open()`، مثل AES-256-GCM عبر `node:crypto` مع مفتاح من مدير الأسرار لديك؛ ودالة `open()` التي لا تستطيع مصادقة قيمة ترمي `UnreadableSecretError.sealedElsewhere()`، وتسمّي رسالتها الإعداد، لا القيمة أبدًا.

## الإجراءات {#actions}

كل إجراء صنف له دالة `run()` واحدة، ويُعطى المخازن، واختياريًا `EventDispatcher` يسمع ما فعله:

| الإجراء            | ما يفعله                                                                              | الحدث             |
| ------------------ | ------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | يحظر عنوانًا لمدة `seconds` أو نهائيًا. ولا يستطيع اختبار CAPTCHA رفعه. يحل محل السماح. | `IpBanned`        |
| `UnbanIp`          | يرفع الحظر عن عنوان، مؤقتًا كان أو دائمًا؛ ويترك السماح كما هو.                         | `IpUnbanned`      |
| `AllowIp`          | يسمح لعنوان لمدة `seconds` أو نهائيًا: فيتخطى كل مرحلة بعد `RuleListRule`.             | `IpAllowed`       |
| `RevokeAllow`      | يسحب السماح من عنوان؛ ويترك الحظر كما هو.                                             | `AllowRevoked`    |
| `ResetCounters`    | يعيد عدادات المرشّحات لعنوان من البداية، كما يفعل حل اختبار CAPTCHA.                   | `CountersReset`   |
| `PruneExpired`     | يحذف القواعد المنتهية والسجلات الأقدم من مدة الاحتفاظ. مهمة مجدولة.                   | `ExpiredPruned`   |
| `ResolveChallenge` | يفحص إجابة الزائر الذي خضع للتحدي (تستدعيه البرمجية الوسيطة).                         | `CaptchaPassed`   |
| `UpdateSettings`   | يخزّن إعدادات وقت التشغيل بعد فحصها مقابل المخطط.                                      | `SettingsUpdated` |
| `ArrangePipeline`  | يخزّن ترتيبًا جديدًا للمراحل، ويُرفض عندما يجد `OrderJudge` خطأً.                          | `SettingsUpdated` |
| `KeepOffEdge`      | يضيف عناوين إلى الإعداد `edge.never_block`، فتزيلها المزامنة الطرفية التالية.         | `SettingsUpdated` |
| `SyncEdge`         | يدفع الحظر الدائم إلى جدران الحماية الطرفية ويسجّل عملية التشغيل.                      | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

يُقبل العنوان بأي كتابة ويُخزَّن بصيغته القانونية (`2001:DB8::1` يصبح `2001:db8::1`)؛ أما العنوان غير الصالح، أو المدة الخارجة عن النطاق من ثانية واحدة إلى مئة عام، فيُرفض بـ `InvalidArgumentError`.

## الصفحات والترجمات {#pages-and-translations}

صفحات التحدي والرفض والطابور هي HTML بسيط تبنيه البرمجية الوسيطة، بالإنجليزية افتراضيًا. ترجمها بخيارات البرمجية الوسيطة:

- `locale`: لغة الصفحات واختبار CAPTCHA (قيمة، أو `(req, res) => value` لكل طلب)، وتوضع في `<html lang>`. واللغة التي تُكتب من اليمين إلى اليسار (العربية، والعبرية، والفارسية، ...) تضبط أيضًا `dir="rtl"`.
- `texts`: نصوص الصفحات، بمفاتيح `PAGE_TEXTS` (`challenge.heading` و`rejection.message` و`queue.position`، ...)؛ والمفتاح الذي تستبعده يحتفظ بنصه الإنجليزي.
- `captchaTexts`: نصوص محركات CAPTCHA (`image.label` و`pow.working` و`slider.hint`، ...؛ راجع `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

يضيف `contactUrl` رابطًا لمن حُجبوا عن طريق الخطأ: عنوان URL من نوع `http(s)` أو `mailto`، أو مسارًا. ويضيف `showReason: true` رمز السبب، مثل `minutely_limit`، إلى الصفحات وJSON؛ راجع [الأحكام](how-it-works.md#verdicts). ولصفحاتك الخاصة، استدعِ `Firewall` بنفسك وأجب على حكمه؛ راجع [البرمجية الوسيطة](middleware.md#answering-the-verdict-yourself).

## انظر أيضًا {#see-also}

- [التثبيت](installation.md).
- [البرمجية الوسيطة](middleware.md): خيارات البرمجية الوسيطة.
- [التوسيع](extending.md#your-own-settings): إعداداتك الخاصة.
