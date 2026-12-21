<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/npm/v/shieldon.svg" alt="Latest Version"></a>
  <a href="https://www.npmjs.com/package/shieldon"><img src="https://img.shields.io/node/v/shieldon.svg" alt="Node.js Version"></a>
  <a href="https://github.com/terrylinooo/shieldon.js/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/shieldon.svg" alt="MIT License"></a>
</p>

<p>
  <a href="../README.md">English</a> ·
  <a href="README.zh-tw.md">繁體中文</a> ·
  <a href="README.zh-cn.md">简体中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.vi.md">Tiếng Việt</a> ·
  <a href="README.id.md">Bahasa Indonesia</a> ·
  <strong>العربية</strong>
</p>

جدار حماية تطبيقات الويب لـ JavaScript / TypeScript (Node.js): نسخة منقولة من
[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core.

يفحص Shieldon كل طلب قبل وصوله إلى تطبيقك. فهو يرفض العناوين وبرامج الزحف غير المرغوب فيها، ويتحقق من محركات البحث عبر DNS، ويراقب سرعة ونمط تصفّح كل عميل، ويعرض اختبار CAPTCHA للعملاء الذين يبدون كأنهم سكربتات آلية. الزائر الذي يجتاز الاختبار يواصل التصفح؛ أما السكربت الذي يستمر في الضغط فيمكن حظره نهائيًا، ويمكن دفع حالات الحظر الدائم إلى جدار الحماية الطرفي لديك.

يعمل في Node.js الخالص: مستمع طلبات لـ `node:http` وبرمجية وسيطة (Middleware) لـ connect / Express، مع وصفات جاهزة لـ Fastify وKoa وHono وNestJS وNext.js. لا يعتمد على أي حزم أثناء التشغيل (يستخدم وحدات `node:` المدمجة فقط)، ومكتوب بلغة TypeScript الصارمة مع تضمين ملفات التعريفات، ويحافظ على آليات الكشف والإعدادات الافتراضية وتنسيقات البيانات ومخطط قاعدة البيانات الخاصة بحزمة PHP، بحيث يمكن لتطبيق PHP وتطبيق Node.js أن يتشاركا قاعدة بيانات واحدة.

## آلية الدفاع

![طبقات Shieldon: تمر الطلبات عبر قائمة الحظر الطرفية (Cloudflare وAWS WAF وGoogle Cloud Armor وAzure WAF) التي تُسقط العملاء المحظورين، ثم عبر طبقة خادم اختيارية تشغّل fail2ban، ثم إلى البرمجية الوسيطة لجدار الحماية وخط أنابيب الفحص في تطبيق JavaScript / TypeScript (Node.js) الخاص بك، الذي يُرجع السماح أو الرفض 403 أو تحدي CAPTCHA أو الطابور 503؛ تبقى حالات الحظر التي تنتهي صلاحيتها داخل التطبيق، بينما تُدفع حالات الحظر الدائم (عبر التصعيد، وهو معطّل افتراضيًا) والحظر اليدوي إلى الحافة وتُكتب في سجل من أجل fail2ban.](../docs/images/layers.svg)

يمر كل طلب عبر خط أنابيب من المراحل داخل تطبيقك. تقرر القواعد بناءً على شكل الطلب، والمرشّحات بناءً على سلوك العميل. يحصل العميل المشبوه على اختبار CAPTCHA وحظر مؤقت؛ أما الذي يستمر فيمكن حظره نهائيًا، ويمكن دفع حالات الحظر الدائم إلى جدار الحماية الطرفي لديك، بحيث يُسقَط العميل قبل أن يصل إلى الخادم. وعلى خادم واحد لا تقف أمامه حافة، يمكن لـ
[fail2ban](https://terrylinooo.github.io/shieldon.js/ar/guide/fail2ban.html)
إسقاطهم عند جدار الحماية الخاص بالخادم نفسه بدلًا من ذلك. راجع
[آلية العمل](https://terrylinooo.github.io/shieldon.js/ar/guide/how-it-works.html).

## الميزات

- **[القواعد](https://terrylinooo.github.io/shieldon.js/ar/guide/how-it-works.html#rules)**:
  قوائم السماح والرفض لعناوين IP، وحالات الحظر المخزّنة، ووكلاء المستخدم، والترويسات، وDNS العكسي.
- **[برامج الزحف الموثوقة](https://terrylinooo.github.io/shieldon.js/ar/guide/how-it-works.html#rules)**:
  Google وBing وغيرهما يُتحقَّق منها عبر DNS؛ ويُرفض المنتحلون.
- **[مرشّحات السلوك](https://terrylinooo.github.io/shieldon.js/ar/guide/how-it-works.html#filters)**:
  معدلات الطلبات، وملف تعريف ارتباط JavaScript، والمُحيل (Referer)، والجلسات لكل عميل، والزوار المتصلون.
- **[CAPTCHA](https://terrylinooo.github.io/shieldon.js/ar/guide/captcha.html)**:
  صورة، أو إثبات عمل (Proof of Work)، أو لغز منزلق دون أي طرف ثالث، أو reCAPTCHA وTurnstile.
- **[مصيدة Honeypot](https://terrylinooo.github.io/shieldon.js/ar/guide/honeypot.html)**:
  روابط طُعم مخفية في كود JavaScript الخاص بك تحظر أدوات الفحص التي تطلبها.
- **[مسابر الفحص](https://terrylinooo.github.io/shieldon.js/ar/guide/scanner-probes.html)**:
  يُرفض `/.env` و`/wp-login.php` وغيرها من المسارات التي تجرّبها أدوات الفحص، وتُحظر أداة الفحص التي تواصل المحاولة.
- **[مكوّنات القواعد](https://terrylinooo.github.io/shieldon.js/ar/guide/rule-components.html)**:
  فحص الترتيب لخط أنابيب الفحص لديك، ومراحل مبنية من البيانات دون كتابة كود.
- **[جدران الحماية الطرفية](https://terrylinooo.github.io/shieldon.js/ar/guide/edge-firewalls.html)**:
  دفع حالات الحظر الدائم إلى Cloudflare أو AWS WAF أو Google Cloud Armor أو Azure WAF.
- **[التنبيهات](https://terrylinooo.github.io/shieldon.js/ar/guide/alerts.html)**:
  Slack وDiscord وTelegram، مع حماية من الإغراق.
- **[إعدادات وقت التشغيل والإجراءات](https://terrylinooo.github.io/shieldon.js/ar/guide/configuration.html#run-time-settings)**:
  حظر العناوين والسماح بها ورفع الحظر عنها، وتغيير الحدود دون إعادة نشر.
- **[التخزين](https://terrylinooo.github.io/shieldon.js/ar/guide/storage.html)**:
  SQLite مدمج، وMySQL وPostgreSQL عبر بضعة أسطر فوق مشغّل قاعدة البيانات لديك، أو أي ذاكرة تخزين مؤقت للعدّادات.
- **[عدة خوادم](https://terrylinooo.github.io/shieldon.js/ar/guide/several-servers.html)**:
  مخازن مشتركة، ومزامنة مجدولة واحدة، ولا حالة خاصة بكل عملية.

## المتطلبات

- Node.js 22.13 أو أحدث (ESM فقط).
- لا اعتماديات أثناء التشغيل.
- مخزن للقواعد: SQLite عبر `node:sqlite`، أو MySQL أو MariaDB أو PostgreSQL عبر مشغّل قاعدة البيانات لديك؛ ومخزن عدّادات تتشاركه كل العمليات.

يتضمن دليل [التثبيت](https://terrylinooo.github.io/shieldon.js/ar/guide/installation.html#requirements)
التفاصيل.

## البدء السريع

ثبّت الحزمة:

```sh
npm install shieldon
```

ضع جدار الحماية أمام خادم `node:http`. المخازن هنا هي SQLite عبر `node:sqlite`؛ راجع
[التخزين](https://terrylinooo.github.io/shieldon.js/ar/guide/storage.html)
لـ MySQL وPostgreSQL وذاكرات التخزين المؤقت.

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
  shieldonHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // idempotent: run it on each deploy

const clock = new SystemClock();
const rules = new SqlRuleRepository(db, clock);
const counters = new SqlCounterStore(db, clock);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: ['127.0.0.1'] }),
  new RuleListRule(rules, clock),
  new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
  new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
]);

const firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

const server = createServer(
  shieldonHandler(
    {
      firewall,
      // A random secret of at least 16 bytes, kept out of the code.
      captcha: new ImageCaptcha(process.env['SHIELDON_CAPTCHA_SECRET'] ?? '', counters, clock),
      resolve: new ResolveChallenge(rules, pipeline),
      // Where the challenge form's rate limit is counted, shared by every process.
      counters,
    },
    (req, res) => {
      res.end('Hello');
    },
  ),
);

server.listen(3000);
```

الطلب الذي يسمح به جدار الحماية يصل إلى المستمع الخاص بك. أما الطلب المحجوب فيتلقى صفحة 403 (مع اختبار CAPTCHA عندما يخضع للتحدي) أو صفحة طابور 503، أو JSON عندما يطلب العميل JSON. والزائر الذي يجتاز اختبار CAPTCHA يعود إلى الصفحة التي طلبها.

مع Express أو connect، استخدم البرمجية الوسيطة بدلًا من ذلك، قبل المسارات:

```js
app.use(shieldonMiddleware({ firewall, captcha, resolve, counters }));
```

خلف شبكة CDN أو موازن أحمال، أخبر جدار الحماية بذلك أولًا
(`visitors: new VisitorFactory({ trustedProxies: [...] })`، أو
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`)، وإلا فسيبدو كل زائر وكأنه عنوان الوكيل، وسيُحظر الوكيل نفسه؛ راجع
[التثبيت](https://terrylinooo.github.io/shieldon.js/ar/guide/installation.html#behind-a-cdn-or-a-load-balancer).
وجدوِل عملية التنظيف (`PruneExpired`، `counters.prune()`) على خادم واحد.

يشرح دليل [التثبيت](https://terrylinooo.github.io/shieldon.js/ar/guide/installation.html)
كل خطوة بالتفصيل، ويعرض دليل
[أطر العمل](https://terrylinooo.github.io/shieldon.js/ar/guide/frameworks.html)
Express وFastify وKoa وHono وNestJS وNext.js.

## التوثيق

يصف [فهرس التوثيق](https://terrylinooo.github.io/shieldon.js/ar/guide/)
كل مستند.

- **البدء:** [التثبيت](https://terrylinooo.github.io/shieldon.js/ar/guide/installation.html)،
  [آلية العمل](https://terrylinooo.github.io/shieldon.js/ar/guide/how-it-works.html)،
  [الإعدادات](https://terrylinooo.github.io/shieldon.js/ar/guide/configuration.html)،
  [البرمجية الوسيطة](https://terrylinooo.github.io/shieldon.js/ar/guide/middleware.html)،
  [أطر العمل](https://terrylinooo.github.io/shieldon.js/ar/guide/frameworks.html).
- **الحماية:** [مكوّنات القواعد](https://terrylinooo.github.io/shieldon.js/ar/guide/rule-components.html)،
  [مصيدة Honeypot](https://terrylinooo.github.io/shieldon.js/ar/guide/honeypot.html)،
  [مسابر الفحص](https://terrylinooo.github.io/shieldon.js/ar/guide/scanner-probes.html)،
  [الحظر عبر المواقع](https://terrylinooo.github.io/shieldon.js/ar/guide/cross-site-bans.html)،
  [ملف تعريف ارتباط JavaScript](https://terrylinooo.github.io/shieldon.js/ar/guide/javascript-cookie.html)،
  [محركات CAPTCHA](https://terrylinooo.github.io/shieldon.js/ar/guide/captcha.html).
- **العمليات:** [التخزين](https://terrylinooo.github.io/shieldon.js/ar/guide/storage.html)،
  [التنبيهات](https://terrylinooo.github.io/shieldon.js/ar/guide/alerts.html)،
  [جدران الحماية الطرفية](https://terrylinooo.github.io/shieldon.js/ar/guide/edge-firewalls.html)،
  [الحظر باستخدام fail2ban](https://terrylinooo.github.io/shieldon.js/ar/guide/fail2ban.html)،
  [التشغيل على عدة خوادم](https://terrylinooo.github.io/shieldon.js/ar/guide/several-servers.html)،
  [القيود المعروفة](https://terrylinooo.github.io/shieldon.js/ar/guide/known-limitations.html).
- **ما بعد المراحل المدمجة:** [التوسيع](https://terrylinooo.github.io/shieldon.js/ar/guide/extending.html).

يربط [PORTING.md](../PORTING.md) كل ملف PHP بنظيره في TypeScript ويسرد كل اختلاف مقصود عن PHP.
ويسرد [CHANGELOG.md](../CHANGELOG.md) التغييرات في كل إصدار.

## متوفر أيضًا لـ

- [PHP](https://github.com/terrylinooo/shieldon)، النسخة الأصلية، مع تكامل من الدرجة الأولى مع Laravel ولوحة تحكم
  ([التوثيق](https://terrylinooo.github.io/shieldon/)).
- [Python](https://github.com/terrylinooo/shieldon.py).
- [Go](https://github.com/terrylinooo/shieldon.go).

## التطوير

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

يوجد موقع التوثيق في `docs/`: يشغّله الأمر `npm run docs:dev` هناك، ويتحقق الأمر `npm run docs:check -- <code>` من الترجمة.

## المؤلف

من تطوير **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (العربية)](https://terryl.in/ar/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## الترخيص

MIT، راجع [LICENSE](../LICENSE).
