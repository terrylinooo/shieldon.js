# جدران الحماية الطرفية

[جميع الوثائق](README.md)

يحدد Shieldon من يُحظر؛ ويمكن لجدار حماية طرفي (Cloudflare، أو AWS WAF، أو
Google Cloud Armor، أو Azure WAF) إسقاط أولئك العملاء قبل أن يصلوا إلى
الخادم. تغطي هذه الصفحة ما يتم دفعه وما لا يُدفع أبدًا، وإعداد المزامنة،
وإعداد كل مزود وحدوده، وقراءة العنوان الحقيقي للعميل خلف الحافة.

- [ما يتم دفعه](#what-is-pushed)
- [ما لا يُدفع أبدًا](#what-is-never-pushed)
- [آلية عمل المزامنة](#how-the-sync-works)
- [الإعداد](#setting-it-up)
- [المزودون](#providers)
- [عنوان IP الحقيقي للعميل خلف الحافة](#the-real-client-ip-behind-an-edge)

## ما يتم دفعه {#what-is-pushed}

- **الحظر الدائم والحظر اليدوي**: كل حظر يدوي (بمدة انتهاء أو بدونها)،
  وحالات الحظر المؤقت التي صُعِّدت إلى حظر دائم، وحالات الحظر الدائم التي
  طلبتها مرحلة ما (حالات [مصيدة Honeypot](honeypot.md) و
  [مسابر الفحص](scanner-probes.md)). أما الحظر الذي تطلبه مرحلة ما بمدة
  انتهاء فلا يُدفع: إذ سيسبب تقلبًا مستمرًا في القائمة الطرفية وقد يدفع
  حالات الحظر اليدوي إلى ما بعد الحد الأقصى.
- **يبقى الحظر المؤقت في التطبيق.** يتحدى جدار الحماية أولئك الزوار، وحلّ
  اختبار CAPTCHA يرفع الحظر، وهو أمر لا يستطيعه أبدًا عميل أُسقِط عند
  الحافة.
- **الحظر اليدوي أولًا، ثم الأحدث، حتى حد أقصى** (`maxEntries`،
  1,000)، حتى لا يأخذ الحظر التلقائي مكان حظر يدوي أبدًا. تبقى
  حالات الحظر الأقدم التي تتجاوز الحد لدى جدار الحماية، الذي يواصل رفض أصحابها.
  أبقِ الحد الأقصى ضمن حدود المزود (راجع كل [مزود](#providers)).

يُجري `DesiredBlocklist.pushes(rule)` هذا الفحص على قاعدة مخزنة واحدة.

## ما لا يُدفع أبدًا {#what-is-never-pushed}

لا يُدفع أي إدخال أبدًا عندما يتشارك أي عنوان مع:

- نطاق ذي غرض خاص: النطاقات الخاصة، وحلقة الاسترجاع (loopback)، والارتباط
  المحلي (link-local)، وCGNAT، والتوثيق، والقياس المرجعي (benchmarking)،
  والبث المتعدد (multicast)، والنطاقات المحجوزة؛
- `neverBlock`: العناوين والنطاقات التي تدرجها، مثل عناوين الخادم نفسه،
  وموازنات التحميل الخاصة به، والمكتب؛
- `allowed`: قائمة السماح لعناوين IP التي يستخدمها `IpRule` لديك؛
- زاحف تحقق منه `TrustedBotRule`، عندما تمرّر `isTrustedBot`.

## آلية عمل المزامنة {#how-the-sync-works}

تقرأ كل عملية تشغيل قائمة المزود، وتقارنها بحالات الحظر التي يجب أن تكون
هناك، وتطبّق الفرق؛ وبذلك تغادر القائمة حالات الحظر المرفوعة والمنتهية
الصلاحية، ويتم تصحيح أي تشغيل فاشل أو انقطاع لدى المزود أو تعديل يدوي في
التشغيل التالي. يزيل Shieldon أي شيء لم يضعه هناك بنفسه، لذا **امنح Shieldon
قائمة خاصة به**، محجوبة بقاعدة WAF واحدة. لا يبطئ المزود المتعطل أي طلب
أبدًا: لا شيء هنا يعمل ضمن مسار الطلب. ولا حاجة لأي حزمة SDK سحابية: تستدعي
المحركات واجهات REST الخاصة بالمزودين عبر `fetch` العام.

## الإعداد {#setting-it-up}

شغّل المزامنة من cron، كل خمس دقائق مثلًا، بالإعدادات ومخزن القواعد نفسيهما
اللذين يستخدمهما خادمك:

<!-- test/plain-node-edge.test.ts runs this example. -->

```ts
import { DesiredBlocklist, EdgeProviders, EdgeSafety, EdgeSync, FetchEdgeHttp } from 'shieldon';

const http = new FetchEdgeHttp({ timeout: 10_000 });

const sync = new EdgeSync(
  new DesiredBlocklist(rules, {
    // Never pushed: your own servers and load balancers, and the list IpRule allows.
    safety: new EdgeSafety({ neverBlock: ['198.51.100.10', '2001:db8::10'], allowed: config.ipAllow }),
    maxEntries: 5000, // the most recent bans first; keep it within your plan's list limit
  }),
  await EdgeProviders.fromSettings(http, {
    cloudflare_api_token: process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] ?? null,
    cloudflare_account_id: process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] ?? null,
    cloudflare_list_id: process.env['SHIELDON_CLOUDFLARE_LIST_ID'] ?? null,
  }),
);

// node shieldon-edge.js --dry-run shows the difference and changes nothing.
for (const result of (await sync.run(process.argv.includes('--dry-run'))).values()) {
  console.log(result.summary());
}
```

- تتبع مفاتيح إعدادات المزودين الآخرين النمط نفسه، `aws_*` و`google_*`
  و`azure_*`، وهي مدرجة تحت [المزودون](#providers). يُستبعد المزود الذي
  تكون كل إعداداته فارغة بصمت؛ أما المزود المضبوط لكن بإعدادات غير صحيحة
  الصيغة أو ناقصة فيُستبعد ويُبلَّغ عنه (إلى الخرج القياسي للأخطاء، أو إلى
  المعامل الثالث لـ `fromSettings()`، وهو دالة `report`) مع ذكر الإعداد
  المسبب للمشكلة، ويواصل المزودون الآخرون المزامنة.
- شغّلها أولًا مع `--dry-run`: فهو يثبت صحة بيانات الاعتماد والصلاحيات،
  ويعرض ما ستغيّره المزامنة، دون تغيير أي شيء.
- لا يُرفَض الـ Promise الذي يُرجعه `run()` أبدًا: تذكر نتيجة كل مزود ما الذي تغيّر، وعند الفشل
  السبب، مع حجب بيانات الاعتماد.
- شغّل مزامنة واحدة في كل مرة لكل قائمة: من خادم واحد، أو تحت قفل خاص بك.
- يشغّل `SyncEdge` المزامنة ويحفظ ما فعلته كل عملية تشغيل في
  `EdgeStateRepository` ‏(`SqlEdgeStateRepository`)، من أجل لوحة متابعة
  خاصة بك. يضيف `KeepOffEdge` عناوين إلى إعداد وقت التشغيل
  `edge.never_block`، فتزيلها المزامنة التالية.
- مرّر `isTrustedBot: (ip) => trustedBotRule.isVerified(ip)` إلى
  `EdgeSafety` لإبقاء الزواحف التي تحقق منها `TrustedBotRule` خارج القائمة
  أيضًا.

## المزودون {#providers}

أسماء المزودين هي `cloudflare` و`aws` و`google` و`azure`. يقدّم كل قسم
الإعداد بأقل الصلاحيات، والإعدادات، والحدود التي يجب إبقاء `maxEntries`
ضمنها.

### Cloudflare {#cloudflare}

**قائمة IP** واحدة على مستوى الحساب، تستخدمها **قاعدة WAF مخصصة** واحدة على
كل منطقة (zone) يجب أن تُسقط العملاء.

1. أنشئ قائمة مخصصة من نوع IP في الحساب (Manage Account >
   Configurations > Lists)، مثلًا `shieldon_bans`. لا تستخدمها لأي شيء آخر:
   فالمزامنة تزيل أي شيء لم تضعه هناك.
2. أضف قاعدة WAF مخصصة إلى المنطقة، بالتعبير `ip.src in $shieldon_bans`،
   والإجراء Block
   ([استخدام القوائم في التعبيرات](https://developers.cloudflare.com/waf/tools/lists/use-in-expressions/)).
3. أنشئ رمز API بصلاحية واحدة فقط هي **Account Filter Lists
   Edit** لذلك الحساب
   ([صلاحيات نقاط نهاية العناصر](https://developers.cloudflare.com/api/resources/rules/subresources/lists/subresources/items/methods/list/)).
4. اضبط `cloudflare_api_token` و`cloudflare_account_id` و
   `cloudflare_list_id` (32 حرفًا سداسيًا عشريًا لكل من المعرّفين؛ ومعرّف
   القائمة موجود في عنوان URL الخاص بالقائمة في لوحة التحكم، أو يمكن الحصول
   عليه من `GET /accounts/{account_id}/rules/lists`).

الحدود ([القوائم المخصصة](https://developers.cloudflare.com/waf/tools/lists/custom-lists/)،
[التوفر](https://developers.cloudflare.com/waf/tools/lists/#availability)،
[Lists API](https://developers.cloudflare.com/waf/tools/lists/lists-api/)):

- تقبل قائمة IP عناوين IPv4 ونطاقاتها من /8 إلى /32، وعناوين IPv6 ونطاقاتها
  من /12 إلى /128؛ وتُرفض النطاقات الأوسع.
- عناصر القوائم عبر كل القوائم المخصصة: 10,000 في خطط Free وPro وBusiness،
  و500,000 في Enterprise؛ وقائمة مخصصة واحدة في Free. اضبط `maxEntries` تحت
  حد خطتك مطروحًا منه ما تحتويه القوائم الأخرى.
- 1,000,000 تغيير في العناصر كحد أقصى، و30,000 طلب API يغيّر العناصر كحد
  أقصى، خلال 12 ساعة. كل دفعة (batch) طلب واحد، لذا أبقِ حجم الدفعة كبيرًا:
  مع القيمة الافتراضية 1000 وتشغيل كل خمس دقائق لا يقترب أي من الحدين.
- لا توثّق Cloudflare حدًا أقصى لعدد العناصر في كل طلب؛ وحجم الدفعة
  (`batchSize` في `CloudflareIpList`، 1000 افتراضيًا، و10,000 كحد أقصى) هو
  اختيار المحرك نفسه.

### AWS WAF {#aws-waf}

**مجموعتا IP** ‏(IP sets)، واحدة `IPV4` وأخرى `IPV6` (تحتوي مجموعة IP على
إصدار عناوين واحد)، تشير إلى كل منهما عبارة مرجع مجموعة IP في قاعدة Block
ضمن الـ web ACL. يدير محرك واحد كلتيهما؛ وإذا أعطيته مجموعة واحدة فقط فإن
حظر الإصدار الآخر يُستبعد باعتباره غير مدعوم.

1. أنشئ مجموعات IP في منطقة (Region) الـ web ACL (بالنسبة لـ CloudFront،
   النطاق `CLOUDFRONT` في `us-east-1`)، مثلًا `shieldon-v4` (IPv4) و
   `shieldon-v6` (IPv6)، فارغة. لا تستخدمها لأي شيء آخر.
2. أضف قاعدة إلى الـ web ACL: مطابقة "IP set" على كل مجموعة، والإجراء Block
   (أو قاعدة واحدة بعبارة OR تشمل الاثنتين).
3. أنشئ هوية IAM للمزامنة بهذه السياسة فقط (يوجد معرّفا ARN في صفحة كل
   مجموعة IP):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["wafv2:GetIPSet", "wafv2:UpdateIPSet"],
         "Resource": [
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v4/a1b2c3d4-...",
           "arn:aws:wafv2:us-east-1:123456789012:regional/ipset/shieldon-v6/a1b2c3d4-..."
         ]
       }
     ]
   }
   ```

   مع `aws_scope` بقيمة `CLOUDFRONT` تكون المجموعات عامة (global)، فتصبح
   معرّفات ARN الخاصة بها
   `arn:aws:wafv2:us-east-1:123456789012:global/ipset/shieldon-v4/...`
   ([الإجراءات والموارد ومفاتيح الشروط لـ AWS WAF V2](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awswafv2.html)).

4. اضبط `aws_access_key_id` و`aws_secret_access_key` و`aws_region`،
   و`aws_ipv4_set_name` مع `aws_ipv4_set_id`، و`aws_ipv6_set_name` مع
   `aws_ipv6_set_id`، و`aws_scope` (`REGIONAL`، وهو الافتراضي، أو
   `CLOUDFRONT`). مع بيانات الاعتماد المؤقتة، اضبط أيضًا `aws_session_token`؛
   فهي تنتهي صلاحيتها، لذا يجب على ما يشغّل المزامنة تحديثها.

المناطق التجارية ومناطق GovCloud ‏(`us-gov-*`) مدعومة
([نقاط نهاية AWS WAF](https://docs.aws.amazon.com/general/latest/gr/waf.html))؛
أما مناطق الصين (`cn-*`) والمناطق المعزولة (`*-iso*-*`) فتُرفض كخطأ في إعداد
`aws_region`. تُرسل العناوين بصيغة CIDR
(`192.0.2.44/32`).

الحدود ([حصص AWS WAF](https://docs.aws.amazon.com/waf/latest/developerguide/limits.html)):
10,000 عنوان بصيغة CIDR لكل مجموعة IP (ثابت؛ ويرفض المحرك كتابة المزيد،
لذا أبقِ `maxEntries` ضمن 10,000 لكل إصدار)؛ و100 مجموعة IP لكل حساب ومنطقة
افتراضيًا؛ واستدعاء واحد في الثانية لإجراء Update وخمسة في الثانية لإجراء
Get، لكل حساب ومنطقة، وحجم الدفعة 10,000 (الافتراضي والحد الأقصى) يُبقي
التشغيل ضمنها بفارق كبير.

### Google Cloud Armor {#google-cloud-armor}

لا تحتوي قاعدة سياسة أمان Cloud Armor إلا على عشرة نطاقات
([الحصص](https://docs.cloud.google.com/armor/quotas))، لذا تذهب حالات الحظر
إلى **مجموعات عناوين** (address groups) في Network Security تشير إليها قاعدة
رفض واحدة. تكون المجموعة IPv4 أو IPv6، ويُحدد ذلك عند إنشائها، وكذلك سعتها
([نظرة عامة](https://docs.cloud.google.com/armor/docs/address-groups-overview))،
لذا يدير المحرك مجموعتين، واحدة لكل إصدار (ويمكن الاستغناء عن أي منهما).
تحتاج مجموعات العناوين إلى **Cloud Armor Enterprise** ولا تعمل إلا مع سياسات
أمان الخلفية العامة (global backend security policies). يسجّل المحرك
الدخول بمفتاح حساب الخدمة عبر `node:crypto`.

الإعداد ([إعداد مجموعات العناوين](https://docs.cloud.google.com/armor/docs/address-groups-using)):

1. فعّل Network Security API ‏(`networksecurity.googleapis.com`).
2. أنشئ المجموعات، مثلًا:

   ```sh
   gcloud network-security address-groups create shieldon-v4 \
       --location global --type IPv4 --capacity 10000 --purpose CLOUD_ARMOR
   gcloud network-security address-groups create shieldon-v6 \
       --location global --type IPv6 --capacity 10000 --purpose CLOUD_ARMOR
   ```

3. أضف قاعدة رفض إلى سياسة أمان الخلفية، بالتعبير
   `evaluateAddressGroup('shieldon-v4', origin.ip) || evaluateAddressGroup('shieldon-v6', origin.ip)`.
4. أنشئ حساب خدمة ومفتاح JSON له، وامنحه، على مستوى المشروع، دورًا مخصصًا
   لا يحتوي إلا على `networksecurity.addressGroups.get`
   و`networksecurity.addressGroups.update`
   و`networksecurity.operations.get` (الصلاحيات التي تذكرها مراجع
   [get](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/get)
   و[addItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/addItems)
   و[removeItems](https://docs.cloud.google.com/firewall/docs/reference/network-security/rest/v1/projects.locations.addressGroups/removeItems)،
   وقراءة العمليات التي تبدأها). يعمل الدور المُعرَّف مسبقًا Compute Network
   Admin أيضًا، لكنه يمنح صلاحيات أكثر بكثير.
5. اضبط `google_credentials` (مفتاح JSON نفسه، أو مسار الملف الذي يحتويه،
   على ألا يقرأه إلا عملية المزامنة)، و`google_ipv4_group` و/أو
   `google_ipv6_group`، واختياريًا `google_project_id` (قيمة `project_id`
   في المفتاح افتراضيًا) و`google_location` (`global`).

الحدود ([الحصص](https://docs.cloud.google.com/armor/quotas)): تحتوي المجموعة
على ما يصل إلى السعة المحددة عند إنشائها، و150,000 نطاق IPv4 أو 50,000 نطاق
IPv6 كحد أقصى؛ ويغيّر الاستدعاء الواحد 50,000 نطاق IPv4 أو 20,000 نطاق IPv6
كحد أقصى، لذا يكون حجم الدفعة (1000 افتراضيًا) 20,000 كحد أقصى. تُحتسب سعة
كل المجموعات على مستوى المشروع أيضًا ضمن حصة لكل مشروع ولكل مؤسسة، ويُحتسب
نطاق IPv6 ثلاث مرات. أبقِ `maxEntries` ضمن سعة المجموعات؛ فبعد تجاوزها ترفض
Google التغيير وتذكر النتيجة ذلك.

### Azure WAF {#azure-waf}

قواعد مخصصة بشرط `IPMatch` في سياسة WAF الخاصة بـ **Front Door** أو
**Application Gateway**. يمتلك المحرك القواعد المسماة `{prefix}1`،
`{prefix}2`، ... (`ShieldonBans1`، ... افتراضيًا) بالأولويات بدءًا من
`azure_first_priority` صعودًا (من 90 إلى 99 افتراضيًا)، ويترك كل قاعدة
وإعداد آخرين في السياسة كما يقرؤهما. تحتوي القاعدة الواحدة على 600 نطاق
كحد أقصى، لذا تُوزَّع حالات الحظر على أكبر عدد تحتاجه من القواعد، حتى
`azure_max_rules` (10 افتراضيًا).

1. أنشئ (أو اختر) سياسة WAF المرتبطة بنقطة نهاية Front Door أو بـ
   Application Gateway. أبقِ الأولويات من
   `azure_first_priority` إلى `azure_first_priority + azure_max_rules - 1`
   شاغرة: فالمزامنة ترفض العمل ما دامت قاعدة أخرى تشغل إحداها.
2. سجّل تطبيقًا في Entra ID، وأنشئ له سرًا للعميل (client secret)، وامنح
   كيان الخدمة (service principal) الخاص به، على السياسة فقط، دورًا مخصصًا
   يحتوي على:
   - Front Door: `Microsoft.Network/frontDoorWebApplicationFirewallPolicies/read`
     و`/write`؛
   - Application Gateway: `Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/read`
     و`/write`
     ([صلاحيات الشبكات](https://learn.microsoft.com/en-us/azure/role-based-access-control/permissions/networking)).
3. اضبط `azure_tenant_id` و`azure_client_id` و`azure_client_secret`
   و`azure_subscription_id` و`azure_resource_group` و`azure_policy_name`
   و`azure_policy_type` (`front_door`، وهو الافتراضي، أو
   `application_gateway`)، واختياريًا `azure_rule_prefix`
   و`azure_first_priority` و`azure_max_rules` و`azure_values_per_rule`
   و`azure_match_variable` و`azure_ipv6` (أدناه).

العنوان الذي تقارنه القاعدة:

- لدى Front Door المتغير `SocketAddr`، وهو العنوان الذي اتصل بـ Front Door،
  و`RemoteAddr`، وهو عنوان العميل الأصلي، المأخوذ عادةً من
  `X-Forwarded-For` الذي يستطيع العميل كتابته
  ([قواعد تقييد IP](https://learn.microsoft.com/en-us/azure/web-application-firewall/afds/waf-front-door-configure-ip-restriction)).
  يستخدم المحرك `SocketAddr` افتراضيًا، وهو عنوان لا يستطيع العميل المحظور
  تغييره. يجب أن يتوافق `azure_match_variable` مع الترويسة التي يقرأ منها
  Shieldon عنوان IP للعميل: مع `SocketAddr`، اقرأ `X-Azure-SocketIP`، وليس
  `X-Azure-ClientIP` أبدًا، وإلا فسيحظر Shieldon عنوانًا كتبه العميل بينما
  تقارن القاعدة الطرفية عنوانًا آخر. يقرأ `TrustedEdge.Azure`
  `X-Azure-SocketIP`. لا تضبط `RemoteAddr` إلا عندما يقف وكيل موثوق أمام
  Front Door ويقرأ Shieldon العنوان الذي يمرّره.
- تقارن قواعد Application Gateway المتغير `RemoteAddr`، وهو عنوان الاتصال،
  ولا يقبل `IPMatch` فيها إلا IPv4
  ([القواعد المخصصة](https://learn.microsoft.com/en-us/azure/web-application-firewall/ag/custom-waf-rules-overview))؛
  وتُستبعد عمليات حظر IPv6 باعتبارها غير مدعومة.
- لا توضح مراجع Front Door ما إذا كان `IPMatch` يقبل IPv6، لذا تُستبعد
  عمليات حظر IPv6 هناك أيضًا ما لم يُضبط `azure_ipv6`؛ جرّبه على سياستك قبل
  ضبطه، لأن رفض الكتابة يوقف عمليات حظر IPv4 أيضًا.

الحدود ([Front Door](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-front-door-standard-and-premium-service-limits)،
[Application Gateway](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits#azure-application-gateway-limits)):
100 قاعدة مخصصة لكل سياسة في كليهما، مشتركة مع قواعدك الخاصة؛ و600 نطاق IP
لكل قاعدة مخصصة (Front Door classic) أو لكل شرط مطابقة (Front Door Standard
وPremium)؛ و540 نطاق IP لكل شرط مطابقة في Application Gateway، و600 مع
CRS 3.2 أو DRS. قيمة `azure_values_per_rule` هي 600 في Front Door و540 في
Application Gateway افتراضيًا (600 كحد أقصى)، وتتراوح أولويات Application
Gateway من 1 إلى 100. يرفض المحرك كتابة أكثر من
`azure_max_rules × azure_values_per_rule` إدخال (6,000 أو 5,400 افتراضيًا)؛
أبقِ `maxEntries` ضمن ذلك.

## عنوان IP الحقيقي للعميل خلف الحافة {#the-real-client-ip-behind-an-edge}

خلف الحافة، يأتي الاتصال من الحافة نفسها: فيقع كل حظر على عنوان الحافة. ابنِ
الزوار باستخدام `VisitorFactory.forEdge(edge, { proxies: [...] })` ومرّره
إلى البرمجية الوسيطة باسم `visitors`:

```ts
import { TrustedEdge, VisitorFactory, shieldonMiddleware } from 'shieldon';

const middleware = shieldonMiddleware({
  firewall,
  // The edge, and the load balancer between it and your servers.
  visitors: VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] }),
});
```

يقرأ Shieldon حينها عنوان العميل من ترويسة الحافة، فقط عندما يأتي الاتصال من
النطاقات المنشورة للحافة (أو من `proxies` التي تدرجها)، متتبعًا
`X-Forwarded-For` من اليمين. حافة واحدة في كل مرة: فلكل حافة ترويسات
مختلفة.

| الحافة                   | الترويسة                                               | النطاقات الموثوقة                                            | المصادر                                                                                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrustedEdge.Cloudflare` | `CF-Connecting-IP`                                     | نطاقات IP الخاصة بـ Cloudflare                               | [ترويسات HTTP](https://developers.cloudflare.com/fundamentals/reference/http-headers/)، [IP list API](https://developers.cloudflare.com/api/resources/ips/methods/list/)                                                                                                  |
| `TrustedEdge.Aws`        | `X-Forwarded-For`                                      | خوادم CloudFront المواجهة للأصل (`CLOUDFRONT_ORIGIN_FACING`) | [سلوك الأصل المخصص](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html)، [صيغة ip-ranges.json](https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html)                                           |
| `TrustedEdge.Google`     | `X-Forwarded-For`، مطروحًا منه عنوان موازن الأحمال نفسه | `130.211.0.0/22`، `35.191.0.0/16`، `2600:2d00:1:1::/64`      | [External Application Load Balancer](https://docs.cloud.google.com/load-balancing/docs/https)                                                                                                                                                                             |
| `TrustedEdge.Azure`      | `X-Azure-SocketIP`                                     | وسم الخدمة `AzureFrontDoor.Backend`                          | [ترويسات Front Door](https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol)، [أمان الأصل](https://learn.microsoft.com/en-us/azure/frontdoor/origin-security)، [تنزيل وسوم الخدمات](https://www.microsoft.com/download/details.aspx?id=56519) |

- يُلحق موازن الأحمال لدى Google القيمة `client, load-balancer` بـ
  `X-Forwarded-For`، لذا تتخطى الأداة المصنِّعة (factory) إدخالًا واحدًا بعد
  كل قفزة من نطاقات Google، وفي هذه الحالة فقط؛ أما الوكيل العكسي (reverse
  proxy) الخاص بك أمام Node.js فلا يُزيح موضع العميل.
- `X-Azure-SocketIP` هو العنوان الذي تقارنه قواعد `SocketAddr` في Front
  Door؛ أما `X-Azure-ClientIP` الذي يستطيع العميل كتابته فلا يُقرأ أبدًا.
- ليس لموازن أحمال التطبيقات (Application Load Balancer) في AWS نطاقات
  منشورة: أضف شبكاته الفرعية إلى `proxies`. خلف CloudFront وALB، تثق الأداة
  المصنِّعة بكليهما.
- تأتي النطاقات مع Shieldon، مع تاريخ نشرها. توثّق Google نطاقاتها في نص
  نثري فقط، لذا تتغير مع إصدار جديد من Shieldon؛ أما نطاقات Cloudflare
  وAWS فيمكن تحديثها (أدناه).

لاستخدام نطاقات أحدث من تلك المرفقة، اجلب قائمة المزود من مهمة مجدولة،
أسبوعيًا، على كل خادم (أو إلى مجلد تتشاركه الخوادم)، وحمّلها عند بدء
تشغيل الخادم:

```ts
import { EdgeRanges, TrustedEdge, VisitorFactory } from 'shieldon';

const directory = '/var/lib/myapp/edge-ranges';

// Weekly, from a scheduled job:
const source = EdgeRanges.SOURCES[TrustedEdge.Cloudflare] ?? '';
const ranges = EdgeRanges.parse(TrustedEdge.Cloudflare, await (await fetch(source)).text());
await EdgeRanges.write(TrustedEdge.Cloudflare, ranges, new Date().toISOString().slice(0, 10), source, directory);

// At start-up: the refreshed file when it can be read, the shipped ranges otherwise.
const visitors = VisitorFactory.forEdge(TrustedEdge.Cloudflare, {
  ranges: await EdgeRanges.load(TrustedEdge.Cloudflare, directory),
});
```

يتغير موقع ملف Azure كل أسبوع، لذا نزّله يدويًا من
`EdgeRanges.AZURE_DOWNLOAD` ومرّر محتواه إلى `parse()`. يحفظ
`EdgeRanges.toArray()` و`fromArray()` النطاقات في مخزن خاص بك بدلًا من
الملفات.

يغطي هذا `Visitor` الخاص بـ Shieldon فقط: فلا يُمس `trust proxy` و`req.ip`
في Express، لذا اضبطهما أيضًا لبقية التطبيق. مع وجود موازن أحمال بين الحافة
وNode.js، راجع
[التشغيل على عدة خوادم](several-servers.md#trusted-proxies-behind-a-load-balancer-and-an-edge).

## انظر أيضًا {#see-also}

- [fail2ban](fail2ban.md): الحظر على خادم واحد يُوصَل إليه مباشرة، دون حافة.
- [الإعدادات](configuration.md#run-time-settings): إعداد الحافة كإعدادات وقت
  التشغيل، مع تشفير بيانات اعتماده.
