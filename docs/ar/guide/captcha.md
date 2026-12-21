# محركات CAPTCHA

[جميع الوثائق](README.md)

يرى الزائر الذي يتعرض للتحدي صفحةً تحتوي على اختبار CAPTCHA. يؤدي حله إلى رفع
الحظر المؤقت عنه وإعادة عدادات المرشّحات إلى البداية، بحيث يمر طلبه التالي.
مرّر إلى البرمجية الوسيطة محركاً باسم `captcha`، مع `ResolveChallenge`
باسم `resolve`.

## اختيار محرك {#choosing-a-driver}

| المحرك                     | ما يفعله الزائر                                                             | طرف ثالث    |
| -------------------------- | --------------------------------------------------------------------------- | ----------- |
| `ImageCaptcha`             | يكتب الأحرف الظاهرة في صورة.                                                | لا يوجد.    |
| `ProofOfWorkCaptcha`       | لا شيء: يعمل المتصفح للحظة ويرسل النموذج تلقائياً.                           | لا يوجد.    |
| `SliderCaptcha`            | يسحب قطعة لغز إلى الفراغ في صورة (أو يستخدم مفاتيح الأسهم).                 | لا يوجد.    |
| `ReCaptcha`, `ReCaptchaV3` | يؤشر على مربع اختيار Google، أو لا يفعل شيئاً (يقوم v3 بالتقييم في الخلفية). | Google.     |
| `Turnstile`                | غالباً لا شيء؛ تقرر Cloudflare ذلك.                                          | Cloudflare. |

```ts
import { FetchFormPoster, ImageCaptcha, ProofOfWorkCaptcha, SliderCaptcha, Turnstile } from 'shieldon';

const secret = process.env['SHIELDON_CAPTCHA_SECRET'] ?? ''; // at least 16 random bytes

const image = new ImageCaptcha(secret, counters, clock, { length: 6 });
const pow = new ProofOfWorkCaptcha(secret, counters, clock, { maxNumber: 250_000 });
const slider = await SliderCaptcha.create(secret, counters, clock, {
  backgrounds: ['/var/lib/myapp/puzzle.png'],
  cacheDirectory: '/var/cache/myapp/shieldon',
});
const turnstile = new Turnstile(
  new FetchFormPoster({ timeout: 5000 }),
  process.env['TURNSTILE_SITE_KEY'] ?? '',
  process.env['TURNSTILE_SECRET_KEY'] ?? '',
);
```

- تُرسم الصورة ولغز المنزلق دون أي مكتبة صور: خط نقطي (bitmap font) ومُرمِّز
  PNG فوق `node:zlib`. يجب أن تكون خلفيات المنزلق ملفات PNG غير متشابكة
  (non-interlaced) (يكفي حجم يقارب ضعف حجم اللغز)، ما لم تمرّر `codec`: أي
  `SliderImageCodec` فوق مكتبة الصور التي تستخدمها بالفعل، يقرأ خلفيات JPEG
  أو GIF أو WebP أو أي صيغة أخرى ويحوّلها إلى بايتات RGBA، ويمكنه إعادة
  الصورة بصيغة JPEG:

  ```ts
  import sharp from 'sharp';
  import type { SliderImageCodec } from 'shieldon';

  const codec: SliderImageCodec = {
    decode: async (bytes) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, data };
    },
    encode: async ({ width, height, data }) => ({
      type: 'image/jpeg',
      bytes: await sharp(data, { raw: { width, height, channels: 4 } })
        .jpeg({ quality: 70 })
        .toBuffer(),
    }),
  };

  const slider = await SliderCaptcha.create(secret, counters, clock, {
    backgrounds: ['/var/lib/myapp/puzzle.jpg'],
    codec,
  });
  ```

  تُفك الخلفية التي يقرؤها الـ codec مرة واحدة لكل عملية (process)، ولا
  تُحفظ في `cacheDirectory`.

- يتحقق reCAPTCHA وTurnstile عبر `FetchFormPoster` فوق `fetch` العام، مع
  مهلة زمنية ورفض لعمليات إعادة التوجيه. مع `ReCaptchaV3`، لا يحصل الزائر
  الذي يسجل درجة أقل من `minScore` (0.5) على لغز احتياطي ليحله، لذا لا
  تعتمد عليه وحده للصفحات التي يجب أن يتمكن الناس من الوصول إليها.
- كل إرسال لإجابة reCAPTCHA أو Turnstile يكلّف طلباً واحداً إلى Google أو
  Cloudflare. يمنع حد التحدي في البرمجية الوسيطة (10 إرسالات في الدقيقة لكل عميل
  افتراضياً) العميلَ من إغراق المزود عبر مسار التحدي؛ فلا تعطّله مع هذه
  المحركات. إذا كنت تعالج نموذج التحدي بكودك الخاص بدلاً من البرمجية الوسيطة،
  فضع حداً لمعدل الطلبات (rate limit) أمامه.
- يجب أن تسمح سياسة أمان المحتوى (Content-Security-Policy) لديك بسكربتات
  المزودين؛ مرّر الـ nonce الخاص بالصفحة إلى البرمجية الوسيطة باسم `nonce`.

## الرموز المميزة المستضافة ذاتياً {#self-hosted-tokens}

لا تحتفظ المحركات الثلاثة المستضافة ذاتياً بأي جلسة: يحمل النموذج رمزاً
مميزاً (token) مرتبطاً بعنوان IP الخاص بالزائر، صالحاً لمحاولة واحدة
ويُستهلك في مخزن العدادات، وموقَّعاً بالمفتاح السري الذي تمنحه لها. عند
التشغيل على عدة خوادم، يحتاج كل خادم إلى المفتاح السري نفسه ومخزن العدادات
نفسه.

## إثبات العمل {#proof-of-work}

تنشر الصفحة قيمة SHA-256 لملح (salt) عشوائي ورقم سري، ويجرب سكربت في
المتصفح أرقاماً حتى يعثر عليه، ثم يرسل النموذج؛ ويتحقق الخادم من الإجابة
بعملية تجزئة (hash) واحدة. يُضمَّن السكربت داخل الصفحة؛ ولا يوجد ملف خارجي
أو ملف تعريف ارتباط أو تتبع.

ما يثبته هذا الأسلوب هو أن العميل يشغّل JavaScript؛ وليس الهدف استهلاك
المعالج. يدفع برنامج الحل الآلي بضعة أجزاء من الألف من الثانية لكل رمز،
والحل يرفع التحدي. يقيّد حد التحدي في البرمجية الوسيطة (10 إرسالات في الدقيقة لكل
عميل افتراضياً؛ `challengeLimit` في
[خيارات البرمجية الوسيطة](middleware.md#options)) عدد المرات التي يستطيع فيها
جامع البيانات (scraper) فعل ذلك؛ وللمزيد من الحماية، استخدم الصورة أو
Turnstile أو reCAPTCHA. يحدد `maxNumber` الصعوبة (من 1,000 إلى
10,000,000)؛ وعند القيمة الافتراضية 250,000، تبلغ أسوأ حالة نحو 0.3 ثانية
في متصفح سطح المكتب، ومن 1 إلى 3 ثوانٍ على الهاتف.

## لغز المنزلق {#slider-puzzle}

يُقتطع من صورة فراغ على شكل قطعة أحجية، ويسحب الزائر القطعة إليه بالفأرة أو
بالإصبع أو بالقلم، أو يحرّكها بمفاتيح الأسهم ثم يضغط Enter. ميزته على
الصورة هي سهولة الاستخدام على الشاشات اللمسية، لا أكثر: فالسكربت الذي يخمّن
عشوائياً ينجح في نحو 5% من محاولاته، ويمكن العثور على الفراغ بمطابقة
القوالب (template matching)، وفحوص السحب يجريها متصفح الزائر نفسه. ما يعيق
السكربت هو **حد الإخفاقات**: بعد `maxMisses` إجابات خاطئة (3) ينتظر العميل
حتى `missWindow` ثانية (600). كل من يقف خلف عنوان واحد يُعد عميلاً واحداً
هنا، لذا قد يُمنع زائر على عنوان مشترك بسبب إخفاقات زائر آخر؛ ويؤدي
`maxMisses: 0` إلى تعطيل هذا الحد.

للمحرك أنماط (styles) خاصة به (`hasStyles(captcha)`)؛ وتضعها البرمجية الوسيطة في
`<style>` الخاص بصفحتها. تُحفظ نسخة من كل خلفية مُصغَّرة إلى ضعف حجم اللغز
داخل العملية، ومع `cacheDirectory` على القرص أيضًا، بحيث لا يقرؤها إلا
مالكها.

## الترجمات {#translations}

نصوص كل محرك مفهرسة بحسب المحرك (`noscript`، `image.label`،
`pow.working`، `slider.hint`، ... راجع `FormOptions`)؛ مرّر الترجمات إلى
البرمجية الوسيطة باسم `captchaTexts`، ولغتها باسم `locale`.

## محرك خاص بك {#your-own-driver}

نفّذ `CaptchaInterface`: تُعيد `form(visitor, options)` حقول النموذج بصيغة
HTML (مع تهريب كل قيمة)، وتُعيد `verify(visitor, input)` ما إذا كانت الحقول
المرسلة تحل التحدي؛ ويمكن أن تكون أي منهما غير متزامنة (async). يجب أن
يُعامل أي خطأ على أنه فشل، وليس نجاحاً أبداً. المحرك الذي يحتاج نموذجه إلى
أنماط يملك أيضًا الدالة `styles()`.

## انظر أيضًا {#see-also}

- [البرمجية الوسيطة](middleware.md#what-the-middleware-does): نموذج التحدي.
- [آلية العمل](how-it-works.md#verdicts).
