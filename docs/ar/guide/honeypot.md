# مصيدة Honeypot

[جميع الوثائق](README.md)

تستخرج أدوات الفحص نقاط نهاية API من سكربتات الموقع وتجرّبها. وتمنحها مصيدة Honeypot بعضًا منها لتعثر عليه: روابط طُعم تبدو كنقاط نهاية للدفع والطلبات والحسابات، مخفية في ملفات JavaScript المبنية لديك، ولا يطلبها أي إنسان أبدًا. تغطي هذه الصفحة ما يحدث عند طلب أحدها، والطلبات التي تُرفض دون حظر، وكيفية إعداد الفخاخ، وكيفية إبقائها عاملة.

![مصيدة Honeypot: يكتب TrapGenerator مسارات الطُعم في shieldon-honeypot.json؛ ويضع نظام البناء لديك كود طُعم يسمّيها داخل JavaScript المبني؛ أداة الفحص التي تطلب مسار طُعم تُرفض وتُحظر، بينما يُرفض طلب المتصفح العابر للمواقع ولا يُحظر افتراضيًا.](../../images/honeypot.svg)

## ما يفعله الفخ {#what-a-trap-does}

الطلب الموجَّه إلى فخ، بأي طريقة (method) كانت، يُرفض ويُحظر العنوان لمدة `banSeconds` (‏86,400، أي يوم واحد؛ والقيمة `null` تعني حظرًا دائمًا، مما يدفعه أيضًا إلى [جدران الحماية الطرفية](edge-firewalls.md)؛ أما الحظر الذي ينتهي فيبقى داخل التطبيق). وسبب الحكم هو `honeypot`، ويصدر عن الحظر [تنبيه](alerts.md) باسم `honeypot_ban`.

لا تفعل المرحلة سوى طلب الحظر: أعطِ `Firewall` كائن `RequestedBans` ليخزّنه. ومن دونه، يُرفض كل طلب إلى فخ دون أي شيء آخر.

## الطلبات التي لا تسبب الحظر {#hits-that-do-not-ban}

تُرفض بعض الطلبات دون حظر، حتى لا يتمكن أحد من تسليط المصيدة على زوارك أنفسهم:

- طلب المتصفح الذي ليس جلبًا يجريه سكربت الموقع نفسه: لا يُحظر إلا الطلب الذي يحمل `Sec-Fetch-Site` بقيمة `same-origin` (أو `none`)، و`Sec-Fetch-Dest` بقيمة `empty`، و`Sec-Fetch-Mode` بقيمة `cors` (أو `same-origin`)، ودون `Sec-Purpose`. فوسم `<img>` في موقع آخر يشير إلى فخ، أو رابط إليه، أو `<a ping>` أو `<link rel=prefetch>` في HTML ينشره مستخدموك، كل ذلك لا يحظر أحدًا. أما الطلب الخالي من كل هذه الترويسات (أدوات الفحص، والسكربتات، وعملاء سطر الأوامر) فيُحظر، ما لم يرسل `Sec-Purpose` (جلب مسبق أو تصيير مسبق).

  الترويسات مجرد ادعاء من العميل: فأداة الفحص التي ترسل `Sec-Fetch-Site: cross-site` مع كل طلب تفلت من الحظر. يظل كل طلب من طلباتها إلى الفخ مرفوضًا، لكن عنوانها لا يُحظر عن بقية الموقع. ولحظرها على أي حال، مرّر `banCrossSite: true`: وعندها يؤدي الطلب الذي يقول `Sec-Fetch-Site: cross-site` أو `same-site` إلى الحظر أيًا كانت ترويساته الأخرى. والثمن هو الهجوم الذي يمنعه الوضع الافتراضي: إذ يمكن لأي صفحة يفتحها زوارك حينها وضع فخ داخل وسم `<img>` والتسبب في حظرهم. الفخ مخفي داخل سكربتاتك، لذا لا بد للصفحة من قراءة حزمتك للعثور على واحد؛ راجع [الحظر عبر المواقع](cross-site-bans.md).

- العنوان الداخلي (loopback، أو خاص، أو CGNAT). خلف وكيل لا يثق به `VisitorFactory`، يبدو كل عميل كأنه الوكيل؛ وحظره سيحظر الجميع. ثِق بوكلائك أولًا (راجع [التثبيت](installation.md#behind-a-cdn-or-a-load-balancer)).

## الإعداد {#setting-it-up}

1. أنشئ ملف الفخاخ مرة واحدة، واحتفظ به مع التطبيق (التزمه في المستودع، أو اكتبه على الخادم واحتفظ به عبر عمليات النشر):

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   يكتب هذا مسارات مثل `/api/v2/orders/8507519/refund` أو `/api/internal/invoices/9447806/pdf`، بالصيغة نفسها لملف `shieldon-honeypot.json` في حزمة PHP. مرّر `allowed: (path) => boolean` إلى `generate()` لرفض المسارات التي يجيب عليها مسار من تطبيقك.

2. ضع `HoneypotRule` في خط الأنابيب، بعد قاعدة IP والقواعد المخزّنة، وأعطِ `Firewall` كائن `RequestedBans`:

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. ضع الفخاخ في سكربتاتك المبنية، حيث تبحث أدوات الفحص عن نقاط النهاية. تسرد `(await traps.load())?.traps` الفخاخ (وتعيد `null` عندما يكون الملف مفقودًا أو غير صالح للاستخدام)؛ ولكل `Trap` قيمة `path`، وقيمة `name` تبدو كاسم نقطة نهاية (`ordersRefund`). اكتبها في وحدة تستوردها واجهتك الأمامية من أجل آثارها الجانبية، لكي تبقيها أداة الحزم:

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   لا يُستدعى هذا الكود أبدًا: فلا يشغّل شيئًا ولا يطلب شيئًا.

4. انشر التطبيق، ومرّر كل طلب عبر جدار الحماية، بأي طريقة كانت: فالفخ لا يطابق أي مسار لديك، لذا يجب أن تعمل البرمجية الوسيطة قبل استجابة 404 في الموجّه لديك.

## إدارة الفخاخ {#managing-the-traps}

تخبرك `await traps.problem()` بسبب تعذّر استخدام ملف الفخاخ، أو تعيد `null`؛ وتخبرك `await traps.exists()` بما إذا كان موجودًا. ولتدوير الفخاخ، اكتب ملفًا جديدًا، وأعد بناء الواجهة الأمامية، وانشرهما معًا. تقرأ المرحلة ملف الفخاخ الجديد أو المعدَّل عند الطلب التالي (استدعاء `stat()` واحد لكل طلب، وتحليل عندما يتغير الملف). ومن دون ملف فخاخ، تسمح المرحلة بمرور الجميع.

الملف بصيغة JSON خالصة، لذا يمكنك تعديل المسارات يدويًا أيضًا؛ ويجب أن يتكون المسار من مقطعين إلى اثني عشر مقطعًا من الحروف والأرقام و`.` و`_` و`~` و`-`. وتُطابَق الطلبات بالأحرف الصغيرة، لذا فإن `/API/V2/...` هو الفخ `/api/v2/...`.

## موضعها في الترتيب {#where-it-sits-in-the-order}

أبقِ `HoneypotRule` بعد قاعدة IP والقواعد المخزّنة والزواحف الموثوقة (وإلا حذّر [فحص الترتيب](rule-components.md#the-order-check)): فالعنوان المسموح به والزاحف الموثوق، الذي يصيّر السكربتات وقد يتبع عنوان URL يعثر عليه، يتخطيانها.

العميل الذي يدّعي وكيل مستخدم لزاحف لم تستطع مرحلة الزواحف الموثوقة التحقق منه (لنفاد ميزانية الاستعلامات، أو لإخفاق DNS) يُحظر لمدة 10 دقائق على الأكثر عندما تمرّر `crawlers`؛ ومن دونها، أو من دون مرحلة زواحف موثوقة قبلها ترفض المنتحلين، لا شيء يتحقق من الادعاء، فيُحظر مثل أي عميل آخر. والزائر الخاضع أصلًا لحظر مؤقت يتلقى صفحة التحدي عند طلب فخ، كما في أي صفحة: فالحظر يأتي بعد الحظر المؤقت. اسمح بأدوات المراقبة وأدوات الفحص الأمني الخاصة بك قبل أن توجّهها إلى الموقع.

## انظر أيضًا {#see-also}

- [مسابر الفحص](scanner-probes.md): المرحلة الأخرى التي تحظر بسبب عنوان URL لا يطلبه أي زائر.
- [الحظر عبر المواقع](cross-site-bans.md).
