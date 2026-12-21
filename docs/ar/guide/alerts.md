# التنبيهات

[جميع الوثائق](README.md)

يُعلمك Shieldon عندما يحظر عنواناً: عبر Slack، أو Discord، أو Telegram،
من خلال `fetch` العام، ودون الحاجة لأي حزمة إضافية. تغطي هذه الصفحة ربط
القنوات بأحداث جدار الحماية، واختبارها، واختيار أنواع الحظر، والحماية من
الإغراق، وإرسال التنبيهات بعد الاستجابة، والقنوات الأخرى.

## إعداد القنوات {#setting-up-the-channels}

ابنِ القنوات من إعداداتك، ومرّر مستمعيها (listeners) إلى `EventDispatcher`
الذي يستخدمه `Firewall` والإجراءات:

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

- احتفظ بعناوين URL للـ webhook ورمز البوت في إعداداتك: فهي أسرار. يحفظها
  المُرسِلون داخل `Secret`، فلا تظهر أبداً فيما يرميه المُرسِلون من أخطاء أو
  يبلّغون عنه، ولا في `console.log()` لها، ولا في `JSON.stringify()` الذي
  يرفضها.
- يستبعد `AlertChannels.fromSettings()` القناة التي تكون إعداداتها غير صحيحة
  الصيغة ويبلّغ عنها (إلى الخرج القياسي للأخطاء، أو إلى وسيطه الثالث، وهو
  دالة `report`)؛ وتواصل القنوات الأخرى والطلب عملها. أما `AlertComposer`
  و`AlertThrottle` و`SendBanAlerts` فترمي `InvalidAlertSettingError` عند
  وجود خيار غير صحيح الصيغة، عن قصد، حتى لا يُستبدل خطأ مطبعي بصمت أبداً:
  مرّر قيماً ثابتة.

## اختبار القنوات {#testing-the-channels}

أرسل رسالة تجريبية إلى كل قناة:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

تُعيد النتيجةُ سبب فشل كل قناة، أو `null` عندما تصل الرسالة: مثل رد الخدمة
("Telegram answered with HTTP 400: Bad Request: chat not found") أو
الإعداد غير الصحيح الصيغة.

## الأنواع {#kinds}

يسرد `kinds` أنواع الحظر التي ترسل تنبيهاً، كقيم من `AlertKind`:

| النوع           | متى                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `ban_escalated` | تحوّل حظر مؤقت إلى حظر دائم ([التصعيد](how-it-works.md#bans)).                                  |
| `temporary_ban` | حُظر زائر خضع للتحدي لفترة من الوقت؛ يتكرر كثيراً على الموقع المزدحم.                            |
| `manual_ban`    | حظر مسؤولٌ عنواناً (`BanIp`).                                                                    |
| `honeypot_ban`  | طلب عميلٌ [رابط طُعم](honeypot.md) فحُظر.                                                         |
| `probe_ban`     | واصل عميلٌ البحث عن [مسارات تجربها أدوات الفحص](scanner-probes.md) فحُظر؛ يتكرر على أي موقع عام. |
| `stage_ban`     | رفضت [مرحلة خاصة بك](extending.md#asking-for-a-ban) زائراً وطلبت حظره.                          |

القيمة الافتراضية هي `ban_escalated` فقط: حالات الحظر الدائم، كما في
Shieldon 2.x.

## كيفية إرسال التنبيهات {#how-alerts-are-sent}

- **أثناء الطلب، ما لم تؤجلها.** يرسل المستمع تنبيهات الحظر بينما ينتظر
  الطلب الذي تسبب في الحظر. مع التقييد (throttle)، يرسل الحظر رسالتين على
  الأكثر لكل قناة (ملخص النوافذ السابقة، ثم تنبيهه الخاص)، لذا ينتظر ذلك
  الطلب في أسوأ الأحوال نحو 2 × عدد القنوات × المهلة الزمنية. أرسل التنبيهات
  بعد الاستجابة بدلاً من ذلك ([أدناه](#sending-alerts-after-the-response))
  حتى لا ينتظر الزوار على الإطلاق.
- **الحماية من الإغراق.** تنبيه واحد من كل نوع في كل نافذة زمنية، مدتها 10
  دقائق افتراضياً. تُحصى حالات الحظر التي تليه، وعند انتهاء النافذة يذكر
  ملخص واحد عددها ("example.com: 37 more temporary bans during this
  period"). يُرسل الملخص مع أول تنبيه في نافذة لاحقة، ويُتجاهل إن لم يأتِ أي
  تنبيه خلال `lookback` (ست نوافذ، أي ساعة افتراضياً). لإرساله حتى عندما لا
  يتبعه أي حظر، استدعِ `alerts.flush()` من مهمة مجدولة مرة واحدة على الأقل
  في كل نافذة، مبنيّاً كما تبنيه الطلبات (المخزن نفسه، و`window`
  و`scope` و`kinds` نفسها). يُحفظ العدد في `CounterStore`، لذا تتشارك كل
  عملية تستخدمه الحدَّ نفسه. تتبع النوافذ الساعة (10:00، 10:10، ...)، لا
  أول حظر. يرسل `SendBanAlerts.unthrottled()` كل تنبيه.
- **لا تُعاد أي محاولة**، ولا يُرمى أي خطأ داخل الطلب: يُبلَّغ عن القناة
  التي تفشل وتستمر الأخرى.
- **الصياغة.** الرسائل نص عادي، بالإنجليزية ما لم تمنح `AlertComposer`
  رسائلك الخاصة عبر `messages` (بحسب المفتاح، راجع
  `AlertComposer.MESSAGES`؛ وتبقى المفاتيح المفقودة بالإنجليزية)، مع قاعدة
  `plural` للملخصات. `timezone` هي المنطقة الزمنية التي تُكتب بها الأوقات
  (UTC افتراضياً).

## إرسال التنبيهات بعد الاستجابة {#sending-alerts-after-the-response}

احتجز أحداث الحظر باستخدام `DeferredAlerts` وأرسل تنبيهاتها بعد خروج
الاستجابة:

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

أنشئ بوتاً عبر ‎@BotFather، وأضفه إلى المجموعة أو القناة (أو ابدأ محادثة
معه)، واستخدم المعرّف الرقمي للمحادثة (`-100...` للمجموعات والقنوات) أو
`@name` لقناة عامة. يشير `telegram_api_base` إلى خادم Bot API الخاص بك. لا
يستطيع Telegram منع الرسالة من إرسال إشعار، لذا فإن وجود `@username` في اسم
موقعك ينبّه ذلك العضو؛ أما Discord فلا ينبّه أحداً.

## قنوات أخرى {#other-channels}

‏`AlertSender` هو دالة واحدة، `send(alert)`، تُحل (resolve) عند تسليم
التنبيه وتُرفض (reject) عند عدم تسليمه. امنح قناتك لـ `AlertChannels` باسمها،
مع القنوات المدمجة أو بدونها:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

لأي شيء آخر، يُطلق كل حظر حدثاً يمكنك الاستماع إليه؛ راجع
[الأحداث](how-it-works.md#events) ومثال [fail2ban](fail2ban.md).

## انظر أيضًا {#see-also}

- [التشغيل على عدة خوادم](several-servers.md): مخزن العدادات المشترك.
- [الإعدادات](configuration.md#run-time-settings): أنواع التنبيهات بوصفها أحد
  إعدادات وقت التشغيل.
