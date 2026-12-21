# التثبيت

[جميع الوثائق](README.md)

يشرح هذا الدليل تثبيت Shieldon في تطبيق Node.js: الحزمة وجداولها، وجدار الحماية والبرمجية الوسيطة، وعنوان العميل خلف وكيل (proxy)، والتنظيف المجدول. ويُختم بفحص تشغّله وبما يجب فعله بعد تحديث Shieldon. أما Express وFastify وKoa وبقية أطر العمل، فراجع [أطر العمل](frameworks.md).

## المتطلبات {#requirements}

- Node.js 22.13 أو أحدث. الحزمة بصيغة ESM فقط، ومكتوبة بـ TypeScript الصارمة، وتأتي مع تصريحات الأنواع الخاصة بها.
- لا اعتماديات وقت التشغيل: لا يستخدم Shieldon سوى الوحدات المدمجة `node:` والدالة العامة `fetch`.
- مخزن للقواعد المخزنة والسجلات والإعدادات: SQLite عبر `node:sqlite` (مدمجة)، أو MySQL أو MariaDB أو PostgreSQL عبر بضعة أسطر فوق برنامج التشغيل (driver) الذي تستخدمه أصلًا. راجع [التخزين](storage.md).
- مخزن عدادات تتشاركه كل العمليات، لعدادات المرشّحات: مخزن SQL، أو ذاكرة تخزين مؤقت تصل إليها كل العمليات (`FileCache` على مضيف واحد، أو محوّل فوق Redis أو Memcached عبر عدة مضيفين). المخزن داخل العملية يعدّ كل عملية على حدة، فيتسلل العميل الذي يوزّع طلباته عليها تحت الحدود.
- لا شيء لاختبارات CAPTCHA بالصورة وإثبات العمل (proof-of-work) والمنزلق (فهي تُرسم دون أي مكتبة صور)؛ أما Google reCAPTCHA وCloudflare Turnstile فتحتاجان إلى مفاتيحهما. راجع [محركات CAPTCHA](captcha.md).

## تثبيت الحزمة {#install-the-package}

```sh
npm install shieldon
```

## إنشاء الجداول {#create-the-tables}

تستخدم مخازن SQL جداول مخازن PDO الخاصة بحزمة PHP، فيستطيع تطبيق PHP وتطبيق Node مشاركة قاعدة بيانات واحدة. ينشئ `SqlSchema` ما هو ناقص ويترك الباقي كما هو، لذا شغّله مع كل عملية نشر:

```ts
import { Database, NodeSqliteConnection, SqlSchema } from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create();
```

بادئة الجداول هي المعامل الثاني لـ `Database` (وقيمتها الافتراضية `shieldon_`).

> **أنشئ الجداول قبل أن يستقبل جدار الحماية الطلبات.** تُقرأ القواعد المخزنة مع كل طلب. وإلى أن توجد الجداول، وكلما تعطلت قاعدة البيانات، تفشل الطلبات المارة عبر البرمجية الوسيطة بخطأ بدلًا من أن تمر دون فحص: جدار الحماية يفشل مغلقًا (fails closed).

## حماية الخادم {#protect-your-server}

ابنِ المراحل والمخازن و`Firewall` مرة واحدة عند بدء التشغيل، وضع البرمجية الوسيطة أمام تطبيقك. إليك خادم `node:http` مع المخازن في SQLite:

<!-- test/plain-node-setup.test.ts runs this wiring. -->

```ts
import { createServer } from 'node:http';
import {
  Database,
  Firewall,
  FrequencyFilter,
  ImageCaptcha,
  InspectionPipeline,
  IpRule,
  NodeSqliteConnection,
  ResolveChallenge,
  RuleListRule,
  SqlCounterStore,
  SqlRuleRepository,
  SqlSchema,
  SystemClock,
  TemporaryBans,
  UserAgentRule,
  VisitorFactory,
  shieldonHandler,
} from 'shieldon';

const config = {
  ipAllow: ['127.0.0.1', '203.0.113.7'],
  // A random secret of at least 16 bytes, kept out of the code.
  captchaSecret: process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
};

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
// On each deploy (it adds what is missing):
await new SqlSchema(db).create();

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

// Or ProofOfWorkCaptcha, or SliderCaptcha.create(), with the same arguments.
const captcha = new ImageCaptcha(config.captchaSecret, counters, clock);

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // List your load balancer or CDN here, or the client IP is the socket's address.
      visitors: new VisitorFactory({ trustedProxies: [] }),
      captcha,
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      // ... your application
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

الطلب الذي يسمح به جدار الحماية يصل إلى المستمع (listener) الخاص بك. أما الطلب المحجوب فيحصل على صفحة 403 (مع اختبار CAPTCHA عندما يخضع للتحدي) أو صفحة طابور 503، أو على JSON عندما يطلب العميل JSON. يُرسل نموذج CAPTCHA إلى `/shieldon/challenge`، ويعود الزائر الذي يحله إلى الصفحة التي طلبها.

- مع Express أو connect، استخدم `shieldonMiddleware()` بالخيارات نفسها بدلًا من ذلك، قبل مساراتك؛ راجع [أطر العمل](frameworks.md).
- تسرد صفحة [البرمجية الوسيطة](middleware.md) كل خيار، مثل معرّف الجلسة لمرشّحات الجلسات، ولغة الصفحات، وقيمة nonce لسياسة Content-Security-Policy.
- أضف المراحل التي تحتاجها: [مصيدة Honeypot](honeypot.md)، و[مسابر الفحص](scanner-probes.md)، والزواحف الموثوقة، وبقية القواعد والمرشّحات في [آلية العمل](how-it-works.md). مرّرها إلى `InspectionPipeline` بالترتيب الذي يجب أن تعمل به.
- شغّل جدار الحماية أولًا، قبل مساراتك وملفاتك الثابتة، ومع كل طلب: فمرحلتا مسابر الفحص ومصيدة Honeypot لا تريان إلا ما يصل إليهما.

## خلف CDN أو موازن أحمال {#behind-a-cdn-or-a-load-balancer}

خلف CDN أو موازن أحمال، يأتي الاتصال من الوكيل لا من الزائر. وإلى أن يُبلَّغ Shieldon بذلك، يحمل كل زائر عنوان الوكيل: فيتشاركون جميعًا مجموعة عدادات واحدة، وتكفي دقائق قليلة مزدحمة لتحدي الجميع، ويقع الحظر على الوكيل، ومعه على كل زائر. اضبط هذا قبل أن تضع البرمجية الوسيطة أمام حركة مرور حقيقية:

- **خلف حافة** (Cloudflare أو Amazon CloudFront أو موازن أحمال Google أو Azure Front Door)، ابنِ الزوار لها:

  ```ts
  import { TrustedEdge, VisitorFactory } from 'shieldon';

  const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare); // or Aws, Google, Azure
  ```

  يقرأ Shieldon حينئذ عنوان العميل من ترويسة الحافة، وفقط عندما يأتي الاتصال من النطاقات المنشورة للحافة. راجع [عنوان IP الحقيقي للعميل خلف الحافة](edge-firewalls.md#the-real-client-ip-behind-an-edge).

- **خلف موازن أحمال أو وكيل عكسي خاص بك**، اذكر عناوينه: `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`. يقرأ Shieldon ترويسة `X-Forwarded-For` من اليمين متخطيًا هذه العناوين. وإذا كانت أمامه حافة أيضًا، فراجع [التشغيل على عدة خوادم](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

مرّر المصنع (factory) إلى البرمجية الوسيطة باسم `visitors`. يقرأ Shieldon عنوان IP للعميل بنفسه: فلا يقرأ الإعداد `trust proxy` في Express ولا إعدادات أطر العمل المشابهة.

## جدولة التنظيف {#schedule-the-clean-up}

شغّل ما يلي من cron أو من مُجدوِل، على خادم واحد، ولا تشغّله أبدًا مع الطلبات:

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Expired rules, and logs older than 30 days.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
// Expired counters.
await counters.prune();
```

## فحص الإعداد {#check-the-setup}

أرسل طلبًا مصطنعًا واحدًا عبر جدار الحماية من سكربت، بالإعدادات نفسها التي يستخدمها الخادم، لترى أن المخازن تستجيب وما الذي يقرره خط الأنابيب:

```ts
import { VisitorFactory } from 'shieldon';

const visitor = new VisitorFactory().fromRequest({
  remoteAddress: '198.51.100.20',
  method: 'GET',
  url: '/',
  headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' },
});

const verdict = await firewall.inspect(visitor);
console.log(verdict.action, verdict.reason); // allow null
```

تشغيله يحتسب طلبًا واحدًا لذلك العنوان، كما يفعل أي طلب حقيقي.

## بعد تحديث Shieldon {#after-updating-shieldon}

بعد `npm update shieldon`:

1. شغّل `new SqlSchema(db).create()` (مع كل عملية نشر، كما سبق) من أجل الجداول والأعمدة الجديدة.
2. اقرأ [CHANGELOG.md](../../../CHANGELOG.md) لمعرفة ما تغيّر.

## انظر أيضًا {#see-also}

- [آلية العمل](how-it-works.md): ما يفعله جدار الحماية مع كل طلب.
- [البرمجية الوسيطة](middleware.md): كل خيارات البرمجية الوسيطة.
- [الإعدادات](configuration.md): خيارات كل مرحلة.
