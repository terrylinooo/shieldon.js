<h1><img src="../docs/images/logo.svg" alt="Shieldon" width="314" height="75"></h1>

<p>
  <a href="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml"><img src="https://github.com/terrylinooo/shieldon.js/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=alert_status" alt="Quality Gate Status"></a>
  <a href="https://sonarcloud.io/summary/new_code?id=terrylinooo_shieldon.js"><img src="https://sonarcloud.io/api/project_badges/measure?project=terrylinooo_shieldon.js&metric=security_rating" alt="Security Rating"></a>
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
`VisitorFactory.forEdge(TrustedEdge.Cloudflare)`؛ ومع `Shieldon.create()`، المفتاح `trustedProxies` في «اختيار التخزين»)، وإلا فسيبدو كل زائر وكأنه عنوان الوكيل، وسيُحظر الوكيل نفسه؛ راجع
[التثبيت](https://terrylinooo.github.io/shieldon.js/ar/guide/installation.html#behind-a-cdn-or-a-load-balancer).
وجدوِل عملية التنظيف (`PruneExpired`، `counters.prune()`) على خادم واحد.

يشرح دليل [التثبيت](https://terrylinooo.github.io/shieldon.js/ar/guide/installation.html)
كل خطوة بالتفصيل، ويعرض دليل
[أطر العمل](https://terrylinooo.github.io/shieldon.js/ar/guide/frameworks.html)
Express وFastify وKoa وHono وNestJS وNext.js.

## اختيار التخزين

مكان حفظ كل شيء خيارٌ تحدده الإعدادات، كما في ملف `config/shieldon.php` لحزمة PHP: قاعدة بيانات واحدة `database` لكل الجداول (القواعد والسجلات والإعدادات وحالة الحافة، إضافةً إلى حسابات لوحة التحكم وسياسة المصادقة الثنائية وجلساتها)، و`counters` لعدّادات المرشّحات وحدود المعدّل، و`panel.sessions` لعمليات تسجيل الدخول إلى لوحة التحكم. يبني `Shieldon.create()` كل المخازن انطلاقًا منها ويعيدها مع أجزاء Firewall والبرمجية الوسيطة التي تحتاج إليها؛ لا شيء عام (global)، والتطبيق يركّب ما يحصل عليه. ويبقى بناء كل مخزن عبر المُنشئ (constructor) الخاص به، كما تفعل الأمثلة أعلاه، هو الطريقة لكل ما لا تغطيه الإعدادات.

ملف SQLite تفتحه الحزمة باستخدام `node:sqlite`:

```ts
import { createServer } from 'node:http';
import { ImageCaptcha, Shieldon, shieldonHandler, shieldonPanelHandler } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
  // The firewall's stages by id, in their default order: `true` is
  // Shieldon's own stage, built from `settings` and the stored settings.
  stages: { ip: true, rule_list: true, trusted_bots: true, user_agent: true, frequency: true },
  // The static settings, as the PHP package's config/shieldon.php has them.
  settings: { rules: { ip: { allow: ['127.0.0.1'] } }, filters: { frequency: { per_second: 5, per_minute: 60 } } },
});
await shieldon.migrate(); // every table the stores need, the panel's included; idempotent

// The firewall (temporary bans in the configured rules), the CAPTCHA and
// its check, and the challenge form's counters.
const captcha = new ImageCaptcha(
  process.env['SHIELDON_CAPTCHA_SECRET'] ?? '',
  shieldon.stores.counters,
  shieldon.clock,
);
const site = shieldonHandler(shieldon.middleware({ captcha }), (req, res) => {
  res.end('Hello');
});

createServer(shieldonPanelHandler(shieldon.panelOptions(), site)).listen(3000);
```

يشغّل جدار الحماية `shieldon.pipeline`، وهو `ArrangedPipeline`: المراحل المهيّأة في `stages`، ومراحل Shieldon الخاصة التي تغفلها (وتكون معطّلة)، والمكوّنات المبنية في لوحة التحكم، بالترتيب ومع المفاتيح التي تخزّنها صفحة Rule components في اللوحة. يقرأ كل طلب الإعدادات المخزّنة (وجدول المكوّنات أيضًا ما دام أحد المكوّنات مفعّلًا)، ولا تُبنى المراحل من جديد إلا عندما تتغير هي أو المكوّنات المفعّلة، لذا فإن أي تغيير يُجرى في اللوحة، من هذه العملية أو من أي عملية أخرى على قاعدة البيانات نفسها، يسري من الطلب التالي دون إعادة تشغيل. تُحفظ المكوّنات في قاعدة البيانات أيضًا (جدول `components` الذي ينشئه `migrate()`، و`SqlComponentRepository`)؛ ومع `driver: 'memory'` يكون كل شيء، بما في ذلك المكوّنات، خاصًا بهذه العملية وحدها. المرحلة المعطّلة لا تُبنى أبدًا. ومدة الحظر المؤقت هي أيضًا القيمة المخزّنة `bans.temporary_seconds` (صفحة Settings؛ ويتجاوزها `firewall({ banSeconds })`). وبدون `stages` تشغّل الإعدادات القائمة الافتراضية لحزمة PHP (`StageRegistry.DEFAULT`: `ip`، `rule_list`، `trusted_bots`، `honeypot`، `probes`، `user_agent`، `header`، `frequency`).

توضع المرحلة الخاصة بالتطبيق في `stages` تحت معرّفها: إما نسخة (instance)، وإما دالة مصنع (factory) لا تُستدعى إلا ما دامت المرحلة مفعّلة. وصنف المرحلة الذي يملك دالة ساكنة `describe()` يخبر لوحة التحكم باسمه وأحكامه (verdicts) وتكلفته دون أن يُبنى:

```ts
import {
  Action,
  Reason,
  Shieldon,
  StageCost,
  StageDescription,
  StageKind,
  Verdict,
  type Stage,
  type Visitor,
} from 'shieldon';

class AdminPathRule implements Stage {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'admin_paths',
      name: 'Admin paths',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  constructor(private readonly prefix: string) {}

  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith(this.prefix) ? Verdict.deny(Reason.CustomRule, { detail: 'admin path' }) : null;
  }
}

const shieldon = await Shieldon.create({
  database: { driver: 'memory' },
  stages: {
    ip: true,
    rule_list: true,
    // Built only while it is switched on, again when the settings change.
    admin_paths: { describe: AdminPathRule, create: () => new AdminPathRule('/wp-admin') },
    frequency: true,
  },
});
```

لا يزال بالإمكان بناء الكائنات نفسها يدويًا: `InspectionPipeline` من مراحل تنشئها بنفسك، داخل `Firewall` خاص بك. عندها تكتفي لوحة التحكم بوصف خط الأنابيب هذا (`panelOptions({ pipeline })`): لا يصل إليه الترتيب ولا المفاتيح في صفحة Rule components، وتنبّه صفحة System إلى ذلك. ويعطي `panelOptions({ pipeline })` اللوحة القيم المهيّأة `components` و`traps` و`routes` لتعرضها وتجري عليها تشغيلًا تجريبيًا (dry run).

يتلقى مصنع التطبيق الإعدادات والتخطيط اللذين يُبنى من أجلهما؛ ويعيد التشغيل التجريبي في اللوحة استخدام المراحل التي بناها جدار الحماية بدلًا من استدعاء المصنع مجددًا. والمصنع أو النسخة الموضوعة تحت معرّف إحدى مراحل Shieldon الخاصة (`ip`، `header`...) تستبدل طريقة بناء تلك المرحلة، وتظل اللوحة تعرضها على أنها مرحلة Shieldon ذات ذلك المعرّف.

تعمل MySQL وMariaDB وPostgreSQL على اتصال التطبيق نفسه: محوّل `SqlConnection` الموضّح في [التخزين](https://terrylinooo.github.io/shieldon.js/ar/guide/storage.html#sql-stores) فوق `mysql2` أو `pg` (`driver: 'pgsql'` لـ PostgreSQL):

```ts
import { Shieldon } from 'shieldon';
import { connection } from './shieldon-connection.js'; // the adapter, over the app's pool

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection, prefix: 'shieldon_' },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '' },
});
```

يمكن وضع العدّادات وجلسات لوحة التحكم في ذاكرة تخزين مؤقت تتشاركها كل العمليات، مثل Redis، بينما تبقى القواعد في قاعدة البيانات (فقد تحذفها ذاكرة التخزين المؤقت). أي `Cache` يفي بالغرض: بضعة أسطر فوق العميل الذي يستخدمه التطبيق.

```ts
import { createClient } from 'redis';
import { Shieldon, type Cache } from 'shieldon';
import { connection } from './shieldon-connection.js';

const redis = await createClient({ url: process.env['REDIS_URL'] }).connect();
const cache: Cache = {
  get: async (key) => {
    const value = await redis.get(key);
    return value === null ? undefined : JSON.parse(value);
  },
  set: async (key, value, ttl) => {
    await redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { EX: ttl });
  },
  delete: async (key) => {
    await redis.del(key);
  },
};

const shieldon = await Shieldon.create({
  database: { driver: 'mysql', connection },
  counters: { driver: 'cache', cache },
  panel: { secretKey: process.env['SHIELDON_PANEL_SECRET_KEY'] ?? '', sessions: { driver: 'cache', cache } },
});
```

خلف شبكة طرفية أو موازن أحمال، يصرّح `trustedProxies` بذلك مرة واحدة لجدار الحماية ولوحة التحكم معًا (ما يقابل `shieldon.trusted_proxies` في حزمة PHP): يثق `shieldon.visitors`، وهو `VisitorFactory` الذي يعطيه كلٌّ من `middleware()` و`panelOptions()`، بالنطاقات المنشورة للإعداد المسبق (`VisitorFactory.forEdge()`، أو النطاقات المحدَّثة من `rangesDirectory` عندما يحتوي عليها) وبـ `proxies`، ويقرأ عنوان العميل من ترويسة الحافة. وتعرض صفحات Edge وصفحة System في اللوحة هذا الإعداد المسبق، فلا تختلف أبدًا مع جدار الحماية:

```ts
import { Shieldon } from 'shieldon';

const shieldon = await Shieldon.create({
  database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' },
  // Or SHIELDON_TRUSTED_PROXY_PRESET=cloudflare; proxies: what sits between the edge and the server.
  trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
});
```

جدران الحماية الطرفية التي تُضبط في صفحة Edge firewalls في اللوحة (`edge.*` في الإعدادات الثابتة أو المخزّنة من اللوحة) يدفعها `shieldon.runEdgeSync()`: شغّله من مهمة مجدولة. فهو يبني `SyncEdge` (`shieldon.syncEdge()`) فوق المشغّلات التي تسردها `edge.drivers`، ويحتفظ بما فعله كل تشغيل من أجل صفحات Edge، ويلتزم بمفتاح "Dry run" (`edge.dry_run`)، ويُبقي برامج الزحف التي تحققت منها مرحلة برامج الزحف الموثوقة خارج الحافة ما دام `edge.skip_trusted_bots` مفعّلًا، كما تعرض صفحة Edge blocklist. ولخيار "Sync soon after each ban or unban" (`edge.sync_on_change`)، مرّر مستمعي `shieldon.edgeSyncOnChange()` إلى `EventDispatcher` الذي يرسل إليه جدار الحماية والإجراءات (`BanIp`، `UnbanIp`، ...) أحداثها: فهو يشغّل مزامنة واحدة بعد بضع ثوانٍ من دفعة تغييرات، داخل هذه العملية، ما دام المفتاح مفعّلًا.

```ts
import { createServer } from 'node:http';
import { EventDispatcher, Shieldon, shieldonHandler } from 'shieldon';

const shieldon = await Shieldon.create({ database: { driver: 'sqlite', path: '/var/lib/myapp/shieldon.sqlite' } });
const onChange = shieldon.edgeSyncOnChange();
const events = new EventDispatcher(onChange.listeners());

createServer(
  shieldonHandler(shieldon.middleware({ events }), (req, res) => {
    res.end('Hello');
  }),
).listen(3000);
setInterval(() => void shieldon.runEdgeSync(), 15 * 60 * 1000).unref(); // or the app's scheduler
```

يحفظ `database.driver: 'memory'` كل شيء في هذه العملية، فيضيع عند إعادة التشغيل ولا يُشارَك بين العمليات: للاختبارات والعروض التجريبية فقط.

خادم واحد أم عدة خوادم:

- `sqlite` مضيف واحد: ملف واحد على قرصه المحلي، لعمليات ذلك المضيف فقط (لا على مجلد مشترك عبر الشبكة).
- `mysql` و`pgsql` يتشاركهما كل خادم يتصل بهما: القواعد وحالات الحظر والسجلات والحسابات، وافتراضيًا العدّادات والجلسات أيضًا. وتعدّ عدّاداتهما (`SqlCounterStore`) بشكل ذرّي، فلا تضيع أي عدّة بسبب طلبات متسابقة على عدة خوادم.
- عدّادات وجلسات `cache` تتشاركها كل العمليات على تلك الذاكرة المؤقتة، لكن `CacheCounterStore` ليس ذرّيًا: قد يُعدّ طلبان في اللحظة نفسها مرة واحدة. وعلى قاعدة بيانات MySQL أو PostgreSQL مشتركة تكون عدّادات `database` مشتركة ودقيقة أصلًا؛ وذاكرة التخزين المؤقت إنما هي لتخفيف الحمل عن قاعدة البيانات.
- عدّادات أو جلسات `memory` خاصة بكل عملية حتى لو كانت قاعدة البيانات مشتركة: كل عملية تعدّ وحدها، وتسجيل الدخول لا يدوم إلا في العملية التي أنشأته.

تبدأ مفاتيح ذاكرة التخزين المؤقت بـ `shieldon.`: يحتاج تطبيقان على Redis واحد إلى قاعدة بيانات لكل منهما (`SELECT`) أو إلى `CacheCounterStore` و`CacheSessionStore` خاصين بكل منهما مع `prefix`، يُبنيان يدويًا. ينشئ `migrate()` كل الجداول، بما فيها جدولا `counters` و`panel_sessions` عندما تكون تلك المخازن على ذاكرة مؤقتة (ويبقيان فارغين). ولا يبني `firewall()` قيمة `requestedBans` الخاصة بمصيدة Honeypot: مرّرها في خياراتها فوق `shieldon.stores.rules`.

| المفتاح                                                                                        | القيم                                                      | الافتراضي                                            |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------- |
| `database.driver`                                                                              | `memory`، `sqlite`، `mysql`، `pgsql`                       | مشغّل الاتصال، أو `sqlite` مع `path`؛ وإلا فهو مطلوب  |
| `database.path`                                                                                | ملف SQLite                                                 | مطلوب لـ `sqlite` (أو `connection`)                  |
| `database.connection`                                                                          | `SqlConnection` الخاص بالتطبيق                             | مطلوب لـ `mysql` و`pgsql`                            |
| `database.prefix`                                                                              | بادئة الجداول                                              | `shieldon_`                                          |
| `counters.driver`                                                                              | `database`، `cache`، `memory`                              | `database` (و`memory` مع قاعدة بيانات في الذاكرة)    |
| `counters.cache`                                                                               | `Cache` الخاص بالتطبيق                                     | مطلوب لـ `cache`                                     |
| `panel.secretKey`، `path`، `sessionMinutes`، `secureCookie`، `cookieName`، `appName`، `locale` | خيارات لوحة التحكم                                         | كما في `PanelOptions`؛ لا لوحة تحكم بدون `secretKey` |
| `panel.sessions.driver`                                                                        | `database`، `cache`، `memory`                              | كما في `counters.driver`                             |
| `panel.sessions.cache`                                                                         | `Cache` الخاص بالتطبيق                                     | مطلوب لـ `cache`                                     |
| `trustedProxies.preset`                                                                        | `cloudflare`، `aws`، `google` (أو `gcp`)، `azure`          | لا شيء: عنوان الاتصال هو عنوان العميل                |
| `trustedProxies.proxies`                                                                       | عناوين ونطاقات CIDR                                        | لا شيء                                               |
| `trustedProxies.rangesDirectory`                                                               | المكان الذي يحفظ فيه `EdgeRanges.write()` النطاقات المحدَّثة | النطاقات المرفقة مع Shieldon                         |

يمكن أيضًا أن تأتي المشغّلات التي لا تحتاج إلى أي كائن من التطبيق من متغيرات البيئة: `SHIELDON_DB_DRIVER` و`SHIELDON_DB_PATH` و`SHIELDON_DB_PREFIX` و`SHIELDON_COUNTERS_DRIVER` و`SHIELDON_PANEL_SESSIONS_DRIVER` و`SHIELDON_PANEL_PATH` و`SHIELDON_PANEL_SECRET_KEY` و`SHIELDON_PANEL_SESSION_MINUTES` و`SHIELDON_TRUSTED_PROXY_PRESET`. والمفتاح الذي تحدده الإعدادات يتقدّم على متغيّره، والمتغيّر يتقدّم على القيمة الافتراضية: الكود يذكر ما يلزم، وبيئة النشر تملأ الباقي. ويُعدّ مكان قاعدة البيانات مفتاحًا واحدًا: عندما تسمّي الإعدادات مشغّلًا أو مسارًا أو اتصالًا، لا يُقرأ `SHIELDON_DB_DRIVER`، ولا يعطي `SHIELDON_DB_PATH` إلا ملف مشغّل `sqlite` تسمّيه الإعدادات دون ملف. المتغيّر الفارغ، أو `panel.secretKey` الفارغ، يُعدّ غير مضبوط. والإعدادات المرفوضة تسمّي مفتاحها، والمتغيّر أيضًا عندما يكون هو سبب الخطأ (`database.connection is required for driver mysql: ...`)؛ ولا تعرض أبدًا قيمة قد تحمل سرًّا. ولا يعرض `console.log(shieldon)` أي مفتاح سري: الإعدادات المُتحقَّق منها خاصة، ويخبر `shieldon.drivers` بالمشغّلات التي وقع عليها الاختيار.

يقرأ سطر الأوامر الإعدادات نفسها: ملف JSON بالمفاتيح نفسها (`--config shieldon.json`)، أو المتغيرات وحدها. ولا يقرأ إلا قاعدة البيانات و`panel.sessions` (مع متغيرات `SHIELDON_DB_*` و`SHIELDON_PANEL_SESSIONS_DRIVER`): فالمفتاح السري للوحة التحكم والعدّادات تخص الخادم، ولذلك يعمل ملف `shieldon.json` مشترك في صدفة (shell) لا تملكها. وتُستبعد الجلسات الموجودة على ذاكرة مؤقتة لا يُعطاها الأمر؛ ومع ذلك تنهيها كلمة المرور الجديدة، لأن كل جلسة تحتفظ ببصمة لكلمة المرور التي سُجّل الدخول بها.

```sh
npx shieldon migrate --config shieldon.json              # creates every table; idempotent
npx shieldon admin create ada --config shieldon.json     # the first Owner
SHIELDON_DB_DRIVER=sqlite SHIELDON_DB_PATH=/var/lib/myapp/shieldon.sqlite npx shieldon admin list
```

لا يمكن لملف JSON أن يحمل اتصالًا، لذا يشغّل التطبيق الأمر في حالة MySQL وPostgreSQL من سكربت خاص به يعطيه الاتصال:

```js
// scripts/shieldon.mjs: node scripts/shieldon.mjs migrate, node scripts/shieldon.mjs admin create ada
import { shieldonCli } from 'shieldon';
import { connection, pool } from '../shieldon-connection.js';

process.exitCode = await shieldonCli(process.argv.slice(2), {
  config: { database: { driver: 'mysql', connection } },
});
await pool.end();
```

## لوحة التحكم (معاينة)

تحمل الحزمة لوحة التحكم الخاصة بـ Shieldon 3.x: واجهة React الأمامية نفسها الموجودة في حزمة PHP، مبنيّة ومشحونة داخل الحزمة (دون أي أدوات Node يلزم تشغيلها من أجلها)، وتقدّمها هذه الحزمة تحت مسار من موقعك، وهو `/shieldon` افتراضيًا. تقدّم هذه المعاينة صفحة تسجيل الدخول، وصفحات اللوحة وملفاتها المبنية، وتسجيل الدخول (كلمة مرور، ثم رمز من تطبيق مصادقة أو رمز استرداد)، وصفحة Account (كلمة المرور، والمصادقة الثنائية، ورموز الاسترداد)، والصفحات المخصّصة للقراءة فقط: صفحات Dashboard وRules وLogs وAudit log وUsers وSettings وSystem، وصفحات Edge firewalls (إعداد كل مزوّد، واختبار الاتصال، والعناوين التي يحتفظ بها أو ينتظرها، ونطاقات الشبكات الطرفية)، وصفحة Rule components (خط الأنابيب مع ما هو خاطئ في ترتيبه، وتشغيل تجريبي لطلب، ومسابر الفحص مع أداة لاختبار المسارات). فحوص السلامة في صفحة System هي فحوص `shieldon:doctor` في حزمة PHP التي تنطبق هنا: كل مخزن يستجيب لعملية قراءة (الحسابات، والجلسات، وسياسة المصادقة الثنائية، والقواعد، والسجلات، وسجل التدقيق، وحالة مزامنة الحافة)، ومخزن العدّادات يعدّ، وبيانات الاعتماد المخزّنة تُفتح بالمفتاح السري، وخط أنابيب جدار الحماية يُبنى ويجتاز ترتيبه فحص الترتيب، إضافةً إلى تحذيرات عندما لا يوجد Owner بعد (شغّل `npx shieldon admin create`)، وعندما تكون العدّادات في ذاكرة عملية واحدة أو في ملف SQLite واحد، وعندما يكون `edge.dry_run` مفعّلًا، وعندما يوجد جدار حماية طرفي مدرج لم يُزامَن بعد. أما تغيير القواعد والإعدادات والحسابات والمكوّنات والحافة من اللوحة فيأتي في الإصدارات القادمة.

```ts
import { createServer } from 'node:http';
import {
  Database,
  NodeSqliteConnection,
  PanelSqlSchema,
  SqlAccountStore,
  SqlAuditStore,
  SqlCounterStore,
  SqlEdgeStateRepository,
  SqlLogRepository,
  SqlRuleRepository,
  SqlSchema,
  SqlSessionStore,
  SqlSettingsRepository,
  SqlTwoFactorPolicyStore,
  shieldonPanelHandler,
} from 'shieldon';

const db = new Database(await NodeSqliteConnection.open('/var/lib/myapp/shieldon.sqlite'));
await new SqlSchema(db).create(); // the firewall's tables, `counters` included; idempotent
await new PanelSqlSchema(db).create(); // the panel's tables beside them; idempotent

const panel = {
  // At least 32 random characters, kept out of the code: openssl rand -base64 32
  secretKey: process.env['SHIELDON_PANEL_SECRET'] ?? '',
  accounts: new SqlAccountStore(db),
  sessions: new SqlSessionStore(db),
  // The roles that must use two-factor authentication (none by default):
  twoFactorPolicy: new SqlTwoFactorPolicyStore(db),
  // The sign-in throttle's counters, shared by every process of the app
  // (the firewall's `counters` table); this process's memory by default.
  counters: new SqlCounterStore(db),
  // The audit log: sign-ins and changes (this process's memory by default).
  audit: new SqlAuditStore(db),
  // The firewall's stores, for the read-only pages (each this process's
  // memory by default): give the ones the firewall uses.
  rules: new SqlRuleRepository(db),
  logs: new SqlLogRepository(db),
  settings: new SqlSettingsRepository(db),
  edgeState: new SqlEdgeStateRepository(db),
  // Behind a proxy that ends TLS: secureCookie: true.
};

createServer(
  shieldonPanelHandler(panel, (req, res) => {
    res.end('Hello'); // every request outside /shieldon
  }),
).listen(3000);
```

مع Express أو connect: `app.use(shieldonPanelMiddleware(panel))`، الذي يمرّر كل طلب خارج مسار اللوحة إلى ما بعده. أعطِ اللوحة `visitors` الخاص بجدار الحماية (`VisitorFactory` مع الوكلاء الموثوقين لديك) كي يرى كلاهما عنوان العميل نفسه؛ وتعرض صفحة Edge الإعداد المسبق لمصنع بناه `VisitorFactory.forEdge()` (ويعطي `Shieldon.panelOptions()` المصنع المهيّأ).

تعرض صفحة Rule components خط أنابيب جدار الحماية نفسه وترتّبه: أعطِ اللوحة `ArrangedPipeline` الذي يشغّله جدار الحماية بوصفه `pipeline` (وهذا ما يفعله `Shieldon.panelOptions()`)، فيسري الترتيب والمفاتيح التي تخزّنها من الطلب التالي. ومراحله ومكوّناته (`ComponentRepository`: `SqlComponentRepository` على قاعدة بيانات، و`InMemoryComponentRepository` في الذاكرة) و`traps` و`routes` الخاصة بمصيدة Honeypot كلها تخص خط الأنابيب، ويستخدمها أيضًا تشغيله التجريبي وأداة اختبار المسابر؛ عندها تقرأ اللوحة إعدادات خط الأنابيب، فلا تعطها `settings` و`staticSettings`. أما `InspectionPipeline` المبني يدويًا فيُوصف هناك فقط: لا يصل إليه الترتيب ولا المفاتيح، وتنبّه صفحة System إلى ذلك؛ أعطِ اللوحة `components` و`traps` و`routes` الخاصة بخط الأنابيب ذاك كي تعرضها ويشغّلها التشغيل التجريبي.

للوحة التحكم حساباتها الخاصة. لا يُنشأ أول Owner إلا من سطر الأوامر، وليس عبر الويب أبدًا:

```sh
npx shieldon admin create ada --sqlite /var/lib/myapp/shieldon.sqlite
npx shieldon admin password ada --sqlite /var/lib/myapp/shieldon.sqlite   # a new password; older sign-ins end
npx shieldon admin list --sqlite /var/lib/myapp/shieldon.sqlite
```

تُطلب كلمة المرور مرتين دون إظهارها (ويقرؤها `--password-stdin` من الإدخال القياسي بدلًا من ذلك، للسكربتات). ويقرأ الأمر أيضًا إعدادات «اختيار التخزين» (`--config shieldon.json`، أو متغيرات `SHIELDON_DB_*`، أو سكربت التطبيق الخاص مع `shieldonCli()` لـ MySQL وPostgreSQL)، أو وحدة يكون تصديرها الافتراضي خيارات اللوحة، أو دالة تُرجع هذه الخيارات: عندها يستخدم الأمر `accounts` الخاصة بها (و`sessions` و`hasher`). يسرد `npx shieldon admin --help` كل المهام والخيارات. تُجزَّأ كلمات المرور بـ PBKDF2-HMAC-SHA256 مع 600 000 تكرار. وتُنهي كلمة المرور الجديدة كل جلسة سُجّل الدخول فيها بالقديمة، في أي مخزن يحفظ فيه الخادم جلساته (بما في ذلك ذاكرته الخاصة): تحتفظ كل جلسة ببصمة لتجزئة كلمة المرور التي سُجّل الدخول بها، وتتحقق منها اللوحة مع كل طلب.

يتبع تسجيل الدخول عقد لوحة التحكم: تُقيَّد كلمات المرور الخاطئة لكل اسم مستخدم وعنوان (5 في الدقيقة) ولكل عنوان (20)، والرموز الخاطئة لكل حساب (5 في الدقيقة من عنوان واحد، و15 في 15 دقيقة من كل العناوين)؛ وتتطلب كلمة المرور الجديدة كلمة المرور الحالية في الطلب نفسه؛ ويتطلب تفعيل المصادقة الثنائية أو تعطيلها وإنشاء رموز استرداد جديدة كلمة المرور (أو رمزًا) أُدخلت خلال آخر 15 دقيقة. كل تسجيل دخول وكل حدث يخص الحسابات يذهب إلى سجل التدقيق الذي تسرده صفحة Audit log، وكذلك كل تغيير يجريه `shieldon admin` (create وpassword وreset-2fa)، بوصفه تغييرًا من سطر الأوامر: يحفظه `SqlAuditStore` في جدول `panel_audit` (الذي ينشئه `PanelSqlSchema`)، ويحفظه `InMemoryAuditStore` في ذاكرة هذه العملية، بحد أقصى أحدث 10 000 إدخال. الخيار `audit` وأنواعه تجريبية إلى أن يكتمل سجل التدقيق في اللوحة: قد تتغير في إصدار فرعي (minor). ومع `Shieldon.create()` يعطي `panelOptions()` كل هذه المخازن من الإعدادات، إلى جانب `ArrangedPipeline` الخاص بجدار الحماية و`visitors` الخاص به، فتعرض صفحة Edge الإعداد المسبق لـ `trustedProxies`. تتحدث الصفحات عن هذه الحزمة بجميع اللغات الخمس عشرة (الإعدادات الثابتة للتطبيق وخط أنابيبه، وأوامر `npx shieldon`، وNode.js)، لا عن `config/shieldon.php` أو `.env` أو `php artisan` الخاصة بحزمة PHP، باستثناء ثلاثة مواضع تكتبها الواجهة الأمامية في مكوّناتها لا في رسائلها، وسيحسمها العقد في مرحلة لاحقة: إلى أن يوجد أول Owner، يقول تلميح الإعداد في صفحة تسجيل الدخول `php artisan shieldon:admin create` (شغّل بدلًا منه `npx shieldon admin create` الوارد أعلاه)؛ كما يذكر مسار الإعدادات الاحتياطي في صفحة System وأمر تثبيت MCP في صفحة API keys (وهي صفحات أو حالات لا تقدّمها هذه النسخة المنقولة بعد) `config/shieldon.php` و`composer require laravel/mcp`. يسردها [PANEL.md](../PANEL.md). ويشرح [PANEL.md](../PANEL.md) كيف تُنسخ الواجهة الأمامية من مستودع PHP وتُبنى، وأين يختلف هذا الخادم عن خادم PHP.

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
sh scripts/panel-check.sh   # the admin panel's frontend: its own gates, and the build committed as it is
```

يوجد موقع التوثيق في `docs/`: يشغّله الأمر `npm run docs:dev` هناك، ويتحقق الأمر `npm run docs:check -- <code>` من الترجمة.

## المؤلف

من تطوير **Terry Lin** — [terryl.in](https://terryl.in) · [Blog (العربية)](https://terryl.in/ar/blog) · [X (@terrylinooo)](https://x.com/terrylinooo) · [PCDIY](https://pcdiy.com)

## الترخيص

MIT، راجع [LICENSE](../LICENSE).
