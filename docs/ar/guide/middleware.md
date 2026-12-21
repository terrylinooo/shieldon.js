# البرمجية الوسيطة

[جميع الوثائق](README.md)

لا يحتاج Shieldon إلا إلى Node.js. تبني المراحل والمخازن و`Firewall` بنفسك ([التثبيت](installation.md))، وتضعها أمام خادمك بواسطة البرمجية الوسيطة. تتناول هذه الصفحة الصيغ الثلاث للبرمجية الوسيطة، وكل خيار، وما تفعله مع الطلب المحجوب ومع نموذج التحدي، وما يحدث عندما يتعطل مخزن، وكيف تجيب على الحكم بنفسك. أما Express وFastify وKoa وغيرها، فراجع [أطر العمل](frameworks.md).

## ثلاث صيغ {#three-forms}

- يغلّف `shieldonHandler(options, listener)` مستمع الطلبات في `node:http`.
- `shieldonMiddleware(options)` هو الشيء نفسه في صورة برمجية وسيطة لـ connect / Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` هو ما يستدعيه كلاهما، لأي إطار عمل يعطيك `req` و`res` الخاصين بـ Node. ويُحلّ إلى `true` عندما يكون قد أجاب على الطلب، وإلى `false` عندما يمضي الطلب إلى تطبيقك.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## الخيارات {#options}

| الخيار           | القيمة الافتراضية               | ما يفعله                                                                                                                                                                                                                   |
| ---------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (مطلوب)                         | كائن `Firewall` الذي يفحص كل طلب.                                                                                                                                                                                          |
| `visitors`       | `new VisitorFactory()`          | يبني `Visitor`: الوكلاء الموثوقون، أو `VisitorFactory.forEdge()`.                                                                                                                                                          |
| `captcha`        | لا شيء                          | اختبار CAPTCHA الذي يحله الزائر الذي تم تحديه. أعطه مع `resolve`، أو لا تعطِ أيًا منهما (أحدهما وحده يرمي خطأً): فدونهما يحصل الزائر الذي تم تحديه على صفحة الرفض إلى أن ينتهي الحظر.                                         |
| `resolve`        | لا شيء                          | كائن `ResolveChallenge`: يفحص الإجابة، ويرفع الحظر المؤقت، ويعيد ضبط العدادات.                                                                                                                                             |
| `challengePath`  | `'/shieldon/challenge'`         | المسار الذي يُرسَل إليه نموذج التحدي. وتجيب البرمجية الوسيطة على طلب POST هناك بنفسها.                                                                                                                                       |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | عدد مرات إرسال التحدي المسموح بها لعميل واحد (عنوان IPv4، أو نطاق IPv6 بطول /64؛ ويحدد `ipv6Prefix` عدد البتات) في كل نافذة زمنية، مثل `throttle:10,1` في حزمة PHP؛ وعند تجاوزه يُجاب بـ 429 مع Retry-After. و`null` يعطّله. |
| `counters`       | مخزن داخل العملية               | `CounterStore` الذي يُعدّ فيه حد التحدي. مرّر مخزنك المشترك (`SqlCounterStore`، ...) عندما يعمل التطبيق في عدة عمليات.                                                                                                        |
| `clock`          | `new SystemClock()`             | ساعة حد التحدي.                                                                                                                                                                                                            |
| `sessionId`      | لا شيء                          | `(req) => string \| null`: جلسة الزائر، لمرشّحات الجلسات.                                                                                                                                                                   |
| `locale`         | `'en'`                          | لغة الصفحات وCAPTCHA (قيمة أو `(req, res) => value`)، وتضبط أيضًا `dir="rtl"` للعربية والعبرية والفارسية، ...                                                                                                               |
| `nonce`          | لا شيء                          | قيمة nonce لسياسة Content-Security-Policy الخاصة بالصفحة (قيمة أو دالة)، توضع على `<style>` في الصفحة وعلى سكربتات CAPTCHA.                                                                                                |
| `texts`          | الإنجليزية                      | نصوص الصفحات المترجمة، بمفاتيح `PAGE_TEXTS` (قيمة أو دالة).                                                                                                                                                                |
| `captchaTexts`   | الإنجليزية                      | نصوص CAPTCHA المترجمة (`image.label` و`pow.working`، ...؛ راجع `FormOptions`).                                                                                                                                             |
| `contactUrl`     | لا شيء                          | رابط للزائر الذي يرى أن الحجب خطأ: عنوان URL من نوع http(s) أو mailto، أو مسار؛ وأي شيء آخر يرمي خطأً.                                                                                                                      |
| `showReason`     | `false`                         | عرض رمز السبب (`minutely_limit`، ...) في الصفحات وفي JSON.                                                                                                                                                                 |
| `maxBodyBytes`   | `65536`                         | أكبر حجم لنموذج التحدي يُقرأ؛ والأكبر منه يحصل على 413.                                                                                                                                                                     |
| `skip`           | لا شيء                          | `(req) => boolean`: طلبات يتركها جدار الحماية وشأنها، مثل فحص السلامة (health check).                                                                                                                                      |
| `onError`        | استجابة 500 مجردة               | لـ `shieldonHandler` فقط: ما يجب فعله عندما يتعطل جدار الحماية أو مخزن. أما `shieldonMiddleware` فيستدعي `next(error)` بدلًا من ذلك.                                                                                        |

## ما تفعله البرمجية الوسيطة {#what-the-middleware-does}

- **جدار الحماية يفشل مغلقًا.** عندما يتعطل مخزن، لا يُسمح للطلب بالمرور دون فحص: فيجيب `shieldonHandler` بـ 500 (ويكتب اسم الخطأ ورسالته، لا أي سر أبدًا، في الخرج القياسي للأخطاء)، وتمرّر البرمجية الوسيطة لـ connect الخطأ إلى `next(error)`، ويُرفض `Shield.handle()` قبل إرسال أي شيء.
- **نموذج التحدي** يُرسَل إلى `challengePath`، مع حقل مخفي `return` يحمل الصفحة المطلوبة. وكل ما قد يُخرج الزائر من الموقع (`//host`، أو مخطط بروتوكول، أو شرطة مائلة عكسية) يُعاد بدلًا من ذلك إلى `/`، فلا يكون النموذج إعادة توجيه مفتوحة. حل CAPTCHA بنجاح يُجاب بـ 303 إلى تلك الصفحة (أو بـ `{"passed": true, "redirect": ...}` لعملاء JSON)، والحل الخاطئ يعرض الصفحة مجددًا مع 422 وCAPTCHA جديد، والزائر المحظور نهائيًا يحصل على صفحة الرفض دون فحص CAPTCHA. يُقرأ النموذج من الطلب (`application/x-www-form-urlencoded`)، أو من `req.body` عندما يكون محلل جسم الطلب (body parser) قد عمل أولًا.
- **نموذج التحدي محدود المعدل.** كل طلب POST إلى `challengePath` يُحتسب ضمن `challengeLimit` الخاص بالعميل (10 في الدقيقة افتراضيًا، مثل `throttle:10,1` في حزمة PHP)، أيًا كان محرك CAPTCHA. ودونه، يستطيع حلّال آلي أن يحل الاختبار، ويُسمح له بالعودة مع إعادة ضبط عداداته، ثم يكرر ذلك، وسيستدعي محركا reCAPTCHA وTurnstile خدمة Google أو Cloudflare مرة لكل إرسال. وعند تجاوز الحد يحصل العميل على 429 مع Retry-After ولا يُفحص ما أرسله. أبقِ الحد مفعّلًا؛ ومع عدة عمليات، مرّر `counters` المشترك لكي تعدّ معًا.
- **الصفحات لا تُخزَّن مؤقتًا أبدًا** (`Cache-Control: no-store, private`)، ولا تعرض إلا `Verdict.visibleContext()`: مدة الحظر وموقعًا في الطابور.
- **مرة واحدة لكل طلب.** يمر الطلب عبر جدار الحماية مرة واحدة، حتى عندما تستخدم طبقتان البرمجية الوسيطة.
- **أنماط CAPTCHA.** المحرك الذي له أنماط (لغز المنزلق) توضع أنماطه في `<style>` الخاص بالصفحة نيابةً عنك.
- **شغّلها أولًا**، قبل مساراتك وملفاتك الثابتة، ومع كل طلب: فمسابر الفحص ومصيدة Honeypot لا ترى إلا ما يصل إليها.

## قراءة الحكم {#reading-the-verdict}

يعطي `verdictOf(req)` حكم الطلب الذي سمح به جدار الحماية، مثلًا لتسجيله أو لتخطي عمل ما للزواحف الموثوقة؛ وقيمته `undefined` للطلب الذي لم يفحصه جدار الحماية:

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## الإجابة على الحكم بنفسك {#answering-the-verdict-yourself}

لصفحاتك الخاصة، تخطَّ البرمجية الوسيطة: ابنِ `Visitor` بواسطة `VisitorFactory`، واسأل `Firewall`، وأجب على الحكم:

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

الزائر الذي تم تحديه يحتاج إلى نموذج: يعطي `captcha.form(visitor, options)` حقوله، ويفحص `resolve.run(visitor, captcha, input)` الإجابة المرسلة، ويرفع الحظر المؤقت، ويعيد العدادات من البداية. قيّد معدل ذلك المسار بنفسك؛ فالبرمجية الوسيطة تفعل كل هذا نيابةً عنك.

## انظر أيضًا {#see-also}

- [أطر العمل](frameworks.md).
- [آلية العمل](how-it-works.md): المراحل والأحكام.
- [الإعدادات](configuration.md#pages-and-translations): ترجمات الصفحات.
