# مكوّنات القواعد

[جميع الوثائق](README.md)

في حزمة PHP، ترتّب صفحة مكوّنات القواعد (Rule components) في لوحة التحكم مراحلَ الفحص، وتفعّلها أو تعطّلها، وتقيّم كل ترتيب قبل حفظه، وتبني مكوّنات جديدة دون كتابة كود، وتجرّب طلبًا على خط أنابيب الفحص. لم تُنقل اللوحة، لكن كل جزء يقف خلفها نُقل. تغطي هذه الصفحة معرّفات المراحل، وفحص الترتيب، والمكوّنات المبنية من البيانات، وتجربة طلب، وتخزين الترتيب ضمن إعدادات وقت التشغيل. ولمعرفة المراحل نفسها، راجع [آلية العمل](how-it-works.md).

## معرّفات المراحل {#stage-ids}

لكل مرحلة تصف نفسها (`static describe()`، راجع [التوسيع](extending.md#describing-your-stage)) معرّف، ونوع (قاعدة أو مرشّح أو مخصّص)، والأحكام التي يمكنها إصدارها، وتكلفتها على الطلب (فحص في الذاكرة، أو استعلام واحد من المخزن، أو كتابة عدادات، أو استعلامات DNS). والمعرّفات المدمجة هي `ip` و`rule_list` و`trusted_bots` و`honeypot` و`probes` و`user_agent` و`header` و`rdns` و`frequency` و`cookie` و`referer` و`multi_session` و`session_limit`؛ أما معرّف المكوّن فهو `component:<id>`.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## فحص الترتيب {#the-order-check}

يقيّم `OrderJudge` الترتيب ويسرد ما يجده، وكل نتيجة منها `OrderFinding` تحمل `problem`، و`stage` المسببة للمشكلة، و`other` أي المرحلة الأخرى المعنية؛ وتخبرك `isError()` بما إذا كانت خطأً أم تحذيرًا. قيّم ترتيب خط الأنابيب لديك في اختبار أو عند بدء التشغيل. ويحمل `PipelineLayout` المراحل بالترتيب، وكل منها مفعّلة أو معطّلة:

```ts
import {
  BuiltinStages,
  FrequencyFilter,
  IpRule,
  OrderJudge,
  PipelineEntry,
  PipelineLayout,
  RuleListRule,
  StageSource,
  UserAgentRule,
} from 'shieldon';

type BuiltinStage = (typeof BuiltinStages.CLASSES)[number];

const entry = (stage: BuiltinStage): PipelineEntry =>
  new PipelineEntry(stage.describe(), StageSource.Builtin, true, { stageClass: stage });

// The stages your pipeline runs, in order; every other built-in stage is listed, switched off.
const layout = PipelineLayout.arrange(
  [FrequencyFilter, IpRule, RuleListRule, UserAgentRule].map(entry),
  BuiltinStages.CLASSES.map(entry),
  [],
);

// true: temporary bans are on (the Firewall has TemporaryBans).
for (const finding of new OrderJudge().judge(layout, true)) {
  console.log(finding.isError() ? 'error' : 'warning', finding.problem, finding.stage, finding.other);
}
// error allow_after_filter ip frequency
// error allow_after_filter rule_list frequency
// warning deny_after_filter user_agent frequency
```

بعض القواعد تنطبق على أي مرحلة، بناءً على ما تقول إنها تفعله:

| النتيجة                                                           | النوع                                                        | السبب                                                                                                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| مرحلة يمكنها السماح تعمل بعد مرشّح                                 | خطأ لمراحل Shieldon نفسها، وتحذير لمكوّن أو لمرحلة من التطبيق | الزائر الذي تسمح بمروره يُحسب أولًا، وقد يُتحدّى أولًا. وقد يقصد المكوّن ذلك (عدّ الجميع، ثم السماح لواجهة API بتجاوز فحص ملف تعريف الارتباط). |
| مرحلة ترفض أو تتحدى (ليست مرشّحًا، ولا يمكنها السماح) تعمل بعد مرشّح | تحذير                                                        | يُحسب الطلب أولًا، وقد يتحداه المرشّح أو يحظره بدلًا منها.                                                                                  |
| استعلام DNS لا يمكنه السماح يعمل قبل مرحلة أرخص ترفض              | تحذير                                                        | الطلب الذي كانت المرحلة الرخيصة سترفضه يكلّف استعلامًا.                                                                                   |
| كل المراحل معطّلة                                                  | تحذير                                                        | يُسمح بمرور كل طلب.                                                                                                                      |

وتحرس قواعد أخرى ما يتوقعه المسؤول من مراحل Shieldon نفسها، بحسب معرّفاتها:

| النتيجة                                                                                                                          | النوع                                                        | السبب                                                                |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| القواعد المخزّنة (`rule_list`) تعمل بعد مرحلة تحجب (ليست مرشّحًا)، غير قاعدة IP ومرحلة يمكنها السماح (الصف التالي)                  | خطأ                                                          | العنوان المسموح به عبر `AllowIp` يمكن أن يظل محجوبًا.                 |
| مرحلة يمكنها السماح، غير قاعدة IP، تعمل قبل القواعد المخزّنة                                                                      | خطأ لزواحف البحث الموثوقة، وتحذير لمكوّن أو لمرحلة من التطبيق | من تسمح بدخوله يتخطى الحظر اليدوي والمؤقت.                           |
| قاعدة IP (`ip`) تعمل بعد مرحلة تحجب، غير القواعد المخزّنة                                                                         | خطأ                                                          | لم تعد قائمة السماح الخاصة بها هي الغالبة.                           |
| القواعد المخزّنة تعمل قبل قاعدة IP                                                                                                | تحذير                                                        | الحظر يغلب قائمة السماح لعناوين IP.                                  |
| مكوّن أو مرحلة من التطبيق يمكنها السماح تعمل قبل قاعدة IP                                                                         | تحذير                                                        | من تسمح بدخوله يتخطى قائمة الرفض لعناوين IP.                         |
| مرحلة تحجب (ليست مرشّحًا) ولا يمكنها السماح، غير قاعدة IP والقواعد المخزّنة والمرحلة التي تطلب الحظر، تعمل قبل زواحف البحث الموثوقة | تحذير                                                        | محرك البحث الحقيقي الذي تطابقه يُحجب قبل التحقق منه.                  |
| مرحلة تطلب الحظر (مصيدة Honeypot، مسابر الفحص) تعمل قبل مرحلة يمكنها السماح، غير قاعدة IP والقواعد المخزّنة                       | تحذير                                                        | من كانت تلك المرحلة ستسمح بدخوله، كزاحف بحث موثوق، يُحظر بدلًا من ذلك. |
| حد المتصلين يعمل دون أن يسبقه مرشّح التكرار                                                                                       | تحذير                                                        | البوت الذي يتخلص من ملف تعريف الارتباط يحجز مقعدًا مع كل طلب.         |
| القواعد المخزّنة معطّلة بينما الحظر المؤقت مفعّل                                                                                    | تحذير                                                        | يُخزَّن الحظر ولا شيء يعمل بموجبه.                                      |

لذا أبقِ [مصيدة Honeypot](honeypot.md#where-it-sits-in-the-order) و[مسابر الفحص](scanner-probes.md#hits-that-do-not-ban) بعد قاعدة IP والقواعد المخزّنة وزواحف البحث الموثوقة، كما في الترتيب الذي يأتي به Shieldon. وتسمّي `orderProblemNeedsConfirmation(problem)` النتائج التي تُرخي جدار الحماية (تعطيل كل المراحل، أو تعطيل القواعد المخزّنة بينما الحظر المؤقت مفعّل، أو وضع مكوّن أو مرحلة من التطبيق يمكنها السماح قبل القواعد المخزّنة أو قاعدة IP)، لكي تطلب شاشة إدارة خاصة بك كلمة المرور من جديد قبل حفظ مثل هذا الترتيب.

## المكوّنات المبنية من البيانات {#components-built-from-data}

المكوّن مرحلة مبنية من البيانات لا من الكود: اسم، والغرض منه، وشرط واحد إلى 20 شرطًا، وما إذا كان على الطلب استيفاؤها كلها أو أيٍّ منها، ثم السماح به أو رفضه أو تحدّيه. يقرأ الشرط المسار، أو الطريقة (method)، أو ترويسة (مُرسَلة، أو تساوي، أو تحتوي)، أو وكيل المستخدم (يحتوي، أو يساوي)، أو العنوان (ضمن نطاق IPv4 أو IPv6)، ويمكن نفيه. احفظ المكوّنات في مخزن خاص بك (شكلها هو شكل جدول `shieldon_components` في حزمة PHP) وشغّل كلًا منها كـ `ComponentStage`:

```ts
import { Component, ComponentStage } from 'shieldon';

const blockAdmin = Component.fromArray(
  {
    name: 'Block the old admin',
    description: 'Nobody uses /old-admin any more.',
    match: 'all',
    action: 'deny',
    conditions: [
      { field: 'path', operator: 'prefix', value: '/old-admin' },
      { field: 'ip', operator: 'in_range', value: '10.0.0.0/8', negate: true },
    ],
  },
  1, // its id once stored: the stage id is "component:1"
);

const pipeline = new InspectionPipeline([
  new IpRule({ allow: config.ipAllow }),
  new RuleListRule(rules, clock),
  new ComponentStage(blockAdmin),
  // ...
]);
```

ترمي `Component.fromArray()` الخطأ `InvalidComponentError` مسمّيةً الحقل المسبب للمشكلة (`conditions.2.value`) عندما لا تكون البيانات صالحة، لذا فالصف المعدَّل يدويًا لا يتحول بصمت إلى قاعدة أضعف. والطلب الذي يحجبه مكوّن يحمل السبب `custom_rule`، مع اسم المكوّن كتفصيل.

### كيف يُطابَق المسار {#how-a-path-is-matched}

- يُقرأ مسار الطلب بطريقتين، كلتاهما بعد فك الترميز مرة واحدة: كما يطابقه الموجّه (`visitor.routerPath`: تُزال `/` من النهاية، وتُبقى `//` في البداية و`.` و`..` و`/` المرمَّزة)، وبعد الحلّ (`visitor.normalizedPath`، حيث تُدمج كلها). لذا فإن `/%61dmin` و`/admin/` كلاهما `/admin` في الحالتين، بينما `/x/../admin` و`//admin` و`/admin%2F` مسارات مختلفة بالنسبة للموجّه وهي `/admin` بعد الحلّ. ولا يعدّ "يبدأ بـ" المقطعَ الفارغ واقعًا تحت المسار أبدًا، لذا فإن `/webhooks//x` ليس تحت `/webhooks`.
- المكوّن الذي يرفض أو يتحدى يطابق عندما تتحقق شروطه في أي من القراءتين، لذا يظل `/x/../admin` محجوبًا برفض على `/admin`؛ أما المكوّن الذي يسمح فلا يطابق إلا عندما تتحقق الشروط في القراءتين معًا، لذا لا يستطيع `/x/../webhooks` ولا `/webhooks/../admin` استعارة سماح مكتوب لـ `/webhooks`. ويتبع شرط المسار المنفي القاعدة نفسها: فالرفض على "POST وليس `/api`" يحجب `POST /login/../api`.
- يُكتب مسار الشرط بصيغته المحلولة (تُرفض رموز الهروب `%` و`//` و`.` و`..` و`/` في النهاية).
- يقارن "يساوي" المسار كاملًا؛ ويتوقف "يبدأ بـ" عند حدود المقطع، لذا فإن `/webhooks` يطابق `/webhooks` و`/webhooks/github` لكنه لا يطابق `/webhooksevil`؛ وتمثّل `*` في النمط أي سلسلة من الأحرف، بما فيها `/`.
- الطريقة `GET` تطابق `HEAD` أيضًا.

لا توجد تعبيرات نمطية (regular expressions)، لذا لا يمكن جعل أي شرط بطيئًا؛ ويحتوي النمط على 8 من `*` على الأكثر. ولا تستطيع المكوّنات قراءة سلسلة الاستعلام ولا جسم الطلب (فكائن `Visitor` لا يحمل أيًا منهما). ولكل ما لا يستطيع الشرط التعبير عنه، اكتب [مرحلة خاصة بك](extending.md#your-own-stage).

## تجربة طلب {#try-a-request}

يمرّر `PipelineTrial` طلبًا تجريبيًا عبر ترتيب، ويخبرك بالمرحلة التي ستحسمه وبالسبب. ولا تعمل إلا المراحل التي تفحص في الذاكرة (قواعد IP ووكيل المستخدم والترويسات، والمكوّنات، ومرحلة التطبيق التي تصرّح بذلك): فالقواعد المخزّنة، وزواحف البحث الموثوقة، وقاعدة DNS العكسي، ومصيدة Honeypot، ومسابر الفحص، والمرشّحات كلها تُتخطى، لذا فالتجربة لا تعدّ شيئًا ولا تخزّن شيئًا ولا تستعلم عن شيء. وأنت تعطيه دالة تبني مرحلة كل مُدخل:

```ts
import {
  ComponentStage,
  IpRule,
  PipelineTrial,
  UserAgentRule,
  VisitorFactory,
  type PipelineEntry,
  type Stage,
} from 'shieldon';

const ipRule = new IpRule({ allow: config.ipAllow });
const userAgentRule = new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] });

const trial = new PipelineTrial((entry: PipelineEntry): Stage => {
  if (entry.component !== null) {
    return new ComponentStage(entry.component);
  }

  return entry.id() === 'ip' ? ipRule : userAgentRule;
});

const result = await trial.run(
  layout,
  new VisitorFactory().fromRequest({
    remoteAddress: '198.51.100.20',
    url: '/',
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; AhrefsBot/7.0)' },
  }),
);

console.log(result.stage, result.verdict.action, result.skipped); // user_agent deny [ 'frequency', 'rule_list' ]
```

يسرد `result.steps` كل مرحلة مع نتيجتها: `passed` أو `decided` أو `skipped` أو `off` أو `not_reached`.

## تخزين الترتيب {#storing-an-order}

لتمكين المسؤول من تغيير الترتيب دون عملية نشر، خزّنه كإعدادات وقت التشغيل فوق الترتيب المضبوط لديك. يقيّم `ArrangePipeline` الترتيب الجديد ويرفض الترتيب الذي يحتوي على خطأ (`PipelineRefusedError`، مع النتائج)؛ وإلا فإنه لا يخزّن إلا ما يختلف عن الإعداد (`pipeline.order` و`pipeline.enabled` و`pipeline.disabled`) عبر `UpdateSettings`:

```ts
import { ArrangePipeline, InMemorySettingsRepository, SettingsSchema, UpdateSettings } from 'shieldon';

const arrange = new ArrangePipeline(
  new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), { events }),
);

const on = ['ip', 'rule_list', 'user_agent', 'frequency'];
const off = layout.ids().filter((id) => !on.includes(id));

// Every stage id once, in the new order; the ids to switch off; whether temporary bans are on.
const [next, warnings] = await arrange.run(layout, [...on, ...off], off, true);

console.log(
  next.enabled().map((stage) => stage.id()),
  warnings.length,
); // [ 'ip', 'rule_list', 'user_agent', 'frequency' ] 0
```

على كل خادم، ابنِ الترتيب مع الإعدادات المخزّنة كمعامل رابع (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) وابنِ خط الأنابيب من `layout.enabled()`، ثم أعد ذلك كلما أخبرك `SettingsUpdated` بأنها تغيّرت. المرحلة المعطّلة لا تُبنى أصلًا، لذا لا يكلّف مُنشئها شيئًا.

## انظر أيضًا {#see-also}

- [آلية العمل](how-it-works.md): المراحل وأحكامها.
- [التوسيع](extending.md): مراحلك الخاصة، التي تصف نفسها لفحص الترتيب.
- [الإعدادات](configuration.md#run-time-settings): الإعدادات التي يُخزَّن فيها الترتيب.
