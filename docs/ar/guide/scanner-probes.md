# مسابر الفحص

[جميع الوثائق](README.md)

تجرّب أدوات فحص الثغرات المسارات نفسها على كل موقع: `/.env`، و`/.git/config`، و`/wp-login.php`، و`/phpmyadmin/`، و`/backup.sql`، و`/vendor/phpunit/.../eval-stdin.php`، أو اسم صدفة ويب (web shell). وترفض المرحلة `ProbeRule` تلك الطلبات وتحظر العميل الذي يواصل المحاولة. تغطي هذه الصفحة الحظر، وفهرس المسارات، وكيفية اختيار المجموعات وكتابة الأنماط، ولماذا تغلب مساراتك دائمًا، وكيف ترى المرحلة الطلبات التي لا يجيب عليها أي مسار.

## ما تفعله المرحلة {#what-it-does}

ترفض `ProbeRule` أي طلب لمسار مسبار، بأي طريقة (method) كانت، بالسبب `scan_probe`، وتحظر العميل بمجرد إرساله `banAfter` من هذه الطلبات خلال `banWindow` ثانية (3 خلال 10 دقائق افتراضيًا) لمدة `banSeconds` (يوم واحد؛ و`null` لحظر دائم، مما يدفعه أيضًا إلى [جدران الحماية الطرفية](edge-firewalls.md)). ويُرفض كل مسبار في الحالتين: فالعدّ لا يستثني إلا شخصًا تبع رابطًا قديمًا واحدًا، بينما تجرّب أداة الفحص العشرات.

```ts
import { DefaultCatalogue, ProbeCatalogue, ProbeRule, RequestedBans, StaticAppRoutes } from 'shieldon';

const probes = new ProbeCatalogue(
  // The groups in the order they are tried, your own patterns first.
  { custom: ['/old-admin/'], ...DefaultCatalogue.groups([DefaultCatalogue.PHP_FILES, 'devices']) },
  // Exceptions: paths that are never probes.
  ['/blog/wp-content/'],
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  // A ban of a day at the third probe within 10 minutes; banCrossSite: true
  // also bans what a browser requested for another site.
  new ProbeRule(probes, {
    banSeconds: 86400,
    banAfter: 3,
    banWindow: 600,
    routes: new StaticAppRoutes(['/info.php', '/admin/']),
  }),
  // ...
]);

const firewall = new Firewall(pipeline, {
  // The counter store counts the probes before the ban.
  requestedBans: new RequestedBans(rules, clock, { counters }),
  clock,
});
```

- تطلب المرحلة الحظر؛ ويخزّنه `RequestedBans` الخاص بـ `Firewall`، ويعدّ المسابر في مخزن العدادات الذي تعطيه إياه. ومن دون `counters` يُحظر العميل عند أول مسبار؛ ومن دون `requestedBans` لا يُحظر أحد.
- يُحفظ العدّ في مخزن العدادات، لذا تتشاركه عملياتك وخوادمك عندما يكون المخزن مشتركًا.
- تحسب المرحلة عميل IPv6 بشبكته (`ipv6Prefix` في `RequestedBans`، و‎/64 افتراضيًا)، كما يفعل مرشّح التكرار؛ ويُحظر كل عنوان يلتقطه العدّ.
- يُرسل بالحظر [تنبيه](alerts.md) كـ `probe_ban`، وهو ليس من الأنواع الافتراضية للتنبيهات، لأن المسابر جزء من الضجيج المعتاد لأي موقع عام.

## الفهرس {#the-catalogue}

تأتي المسارات في مجموعات محفوظة في `DefaultCatalogue.GROUPS` وتُحدَّث مع الحزمة:

| المجموعة       | أمثلة                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `dotfiles`     | `.env`، `.env.*`، `.git/`، `.svn/`، `.aws/`، `.ssh/`، `.htpasswd`، `.DS_Store`، `.idea/`، على أي عمق                              |
| `wordpress`    | `wp-login.php`، `xmlrpc.php`، `wp-config.php*`، `wp-admin/`، `wp-includes/`، `wp-content/plugins/` (لا تشمل `wp-content/uploads`) |
| `db_admin`     | `phpmyadmin*/`، `adminer*.php` على أي عمق؛ `/pma/` و`/adminer/` من الجذر                                                          |
| `server_info`  | `phpinfo.php`، `info.php`، `server-status`                                                                                        |
| `cms`          | مسارات Drupal وJoomla وMagento وTYPO3 وأنظمة إدارة محتوى أخرى                                                                     |
| `frameworks`   | `_ignition/`، `telescope/`، `horizon/`، `_debugbar/`، `vendor/phpunit/`؛ `/actuator/` من الجذر                                    |
| `config_files` | `config.json`، `config.php.bak`، `web.config`، `docker-compose.yml`، `composer.json`                                              |
| `backups`      | `*.sql` وملفاتها المؤرشفة، `backup.zip`، `site.tar.gz`، `*.php.bak` ونسخ المحررات الأخرى؛ `/backup/` و`/backups/` من الجذر        |
| `webshells`    | `shell*.php`، `c99.php`، `wso*.php`، `alfa*.php`                                                                                  |
| `devices`      | مسارات أجهزة التوجيه، وبوابات VPN، وExchange، وTomcat، وWebLogic، وSolr                                                           |
| `php_files`    | أي عنوان URL بامتداد `.php` أو `.asp` أو `.aspx` أو `.jsp`؛ معطّلة افتراضيًا، وهي للتطبيق الذي لا يقدّم أيًا منها                     |

النمط الذي يكون كلمة عادية (`backups`، `adminer`، `actuator`) لا يطابق إلا من الجذر، لذا يبقى `/settings/backups` ملكًا لك.

## اختيار المجموعات والأنماط {#choosing-groups-and-patterns}

- تعيد `DefaultCatalogue.groups()` كل المجموعات عدا تلك الموجودة في `DefaultCatalogue.OFF` (`php_files`). مرّر بدلًا من ذلك أسماء المجموعات المراد استبعادها، كما في المثال أعلاه. ابنِ عليها بدلًا من نسخ القوائم، لكي يجلب كل تحديث المسارات التي بدأت أدوات الفحص تجرّبها منذ ذلك الحين.
- تطبيق Node.js لا يقدّم ملفات `.php`، لذا يستحق تفعيل `php_files` في الغالب: إذ تُبقي `DefaultCatalogue.groups([])` كل المجموعات.
- أضف مجموعاتك الخاصة إلى الكائن، قبل مجموعات الفهرس أو بعدها: فهي تُجرَّب بالترتيب، والتطابق يسمّي مجموعته.
- يسرد المعامل الثاني لـ `ProbeCatalogue` الاستثناءات: مسارات لا تُعد مسابر أبدًا، مثل تلك التي يقدّمها موقعك من دون التطبيق، أو كان يقدّمها (فالموقع الذي انتقل من WordPress يحتفظ بروابط قديمة إلى `/wp-content/...`).

ولمعرفة ما يقوله الفهرس عن مسار ما، اسأله:

```ts
const match = probes.find('/.env');

console.log(match?.group, match?.pattern, match?.isProbe()); // dotfiles **/.env true
```

## كتابة النمط {#writing-a-pattern}

يُكتب النمط بالطريقة نفسها التي كُتبت بها أنماط الفهرس، دون تعبيرات نمطية (regular expressions):

| النمط           | ما يطابقه                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------- |
| `/wp-login.php` | ذلك المسار، من الجذر.                                                                       |
| `/wp-admin/`    | `/` في النهاية: المسار وكل ما تحته.                                                         |
| `/*.sql`        | تمثّل `*` أي أحرف ضمن مقطع واحد.                                                             |
| `**/.env`       | المقطع الأول `**` يطابق على أي عمق: `/.env` و`/api/.env` و`/laravel/core/.env` على حد سواء. |

لا يُعتد بحالة الأحرف. ويحتاج النمط إلى 3 أحرف على الأقل بخلاف `*` و`/`، وإلى 8 نجوم على الأكثر، حتى لا يستطيع أي نمط أخذ كل المسارات. ولا يمكن أن ينتهي مقطع في النمط بنقطة، إذ لا يحتفظ أي مسار مقارَن بها. والنمط غير الصالح يرمي `InvalidProbePatternError` عند بناء الفهرس.

تُقارَن المسارات بعد فك ترميزها وحلّها، مع قراءة `\` على أنها `/`، وقطع كل مقطع عند بايت NUL وإزالة النقاط والمسافات من نهايته، لذا فإن `/%2eenv` و`//.env` و`/x/../.env` و`/.ENV` و`/.env.` كلها `/.env`.

## مسار تطبيقك يغلب دائمًا {#a-route-of-your-app-always-wins}

المسار الذي يقدّمه تطبيقك لا يُعد مسبارًا أبدًا، مهما قالت الأنماط: فالتطبيق الذي يقدّم `/info.php` يحتفظ به. أخبر المرحلة بالمسارات التي تخصك عبر `routes`، وهو كائن `AppRoutes`: له دالة واحدة، `answering(visitor)`، تسمّي الجزء من التطبيق الذي يجيب على مسار الزائر، أو تعيد `null`.

- يأخذ `StaticAppRoutes` قائمة المسارات التي يقدّمها تطبيقك، مكتوبة كأنماط (`'/info.php'`، `'/admin/'`، `'**/status.json'`).
- فوق موجّه خاص بك، نفّذ `answering()` اعتمادًا على مطابقة الموجّه. ويجب أن تجيب فورًا (فالمرحلة تقرر في الذاكرة) وألا ترمي استثناءً أبدًا: فالمسار الذي لا تستطيع تحديد موضعه لا يخص التطبيق.
- المسار الشامل (catch-all، كالمسار الاحتياطي لتطبيق الصفحة الواحدة، `app.get('*')`) يجيب على كل مسار، لذا يجب ألا يُحتسب: أعد `null` له، وإلا سمح المسار الشامل بمرور كل المسابر.

## الوصول إلى المسابر التي لا يجيب عليها أي مسار {#reaching-the-probes-no-route-answers}

![كيف يصل مسبار الفحص إلى جدار الحماية: تعمل البرمجية الوسيطة قبل الموجّه لديك في كل طلب، لذا فالمسار الذي لا يجيب عليه أي مسار توجيه، والمسار الذي يلتقطه مسار شامل، والمسار الذي يقدّمه أحد مسارات التوجيه لديك، كلها تصل إلى مرحلة مسابر الفحص؛ يُرفض المسبار بـ 403 ويُسجَّل كـ scan_probe ويُحظر العميل عند ثالث مسبار خلال 10 دقائق، بينما يذهب المسار الذي يقدّمه تطبيقك (AppRoutes) إلى المعالج الخاص بك.](../../images/probes.svg)

معظم المسابر لا تطابق أي مسار في تطبيقك. وتعمل البرمجية الوسيطة في Shieldon قبل الموجّه لديك، في كل طلب، لذا تراها على أي حال: ضعها أولًا، قبل المسارات والملفات الثابتة ومعالج 404. والطلب الذي لا يراه جدار الحماية أبدًا لا يمكن رفضه: فالصفحة المخزّنة مؤقتًا أمام التطبيق (شبكة CDN، أو ملف ثابت يقدّمه خادم الويب) لا تصل أبدًا إلى Node.js، وكذلك المسبار الذي يجيب عليه خادم الويب بنفسه.

## الطلبات التي لا تسبب الحظر {#hits-that-do-not-ban}

يعمل الباقي كما في [مصيدة Honeypot](honeypot.md#hits-that-do-not-ban):

- العنوان الداخلي يُرفض لكنه لا يُحظر أبدًا.
- الحظر اليدوي يبقى كما هو.
- العميل الذي يدّعي وكيل مستخدم لزاحف بحث موثوق دون أن يُتحقق منه يُحظر لمدة 10 دقائق على الأكثر، عندما تمرّر `crawlers`.
- طلب المتصفح المرسل لصالح موقع آخر (وسم `<img>` في صفحة شخص ما يشير إلى `/.env`) يُرفض لكنه لا يُحظر ما لم تمرّر `banCrossSite: true`؛ راجع [الحظر عبر المواقع](cross-site-bans.md) لمعرفة ما يلتقطه المفتاح وما لا يلتقطه.

أبقِ المرحلة بعد قاعدة IP والقواعد المخزّنة وزواحف البحث الموثوقة؛ واسمح لأدوات فحص الأمان الخاصة بك قبل أن توجّهها إلى الموقع.

## انظر أيضًا {#see-also}

- [مصيدة Honeypot](honeypot.md).
- [الحظر عبر المواقع](cross-site-bans.md).
- [مكوّنات القواعد](rule-components.md): فحص الترتيب.
