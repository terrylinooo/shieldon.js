# التوسيع

[جميع الوثائق](README.md)

تقف أجزاء Shieldon خلف عقود (contracts) صغيرة، لذا يمكنك إضافة ما يخصك منها: المراحل، ومحركات CAPTCHA، والإعدادات، والمخازن، وقنوات التنبيه، والمُحلِّلات. تتناول هذه الصفحة كلًّا منها، مع ما يتوقعه جدار الحماية منها.

## مرحلتك الخاصة {#your-own-stage}

نفّذ `Stage`: تُرجِع `inspect(visitor)` حكمًا `Verdict` لتحسم الأمر، أو `null` لتترك القرار للمرحلة التالية، بشكل متزامن أو على هيئة Promise. أعطِ أحكامها `Reason.CustomRule` واذكر القاعدة التي تطابقت في التفاصيل. وأضف الدالة `reset(visitor)` إذا كانت المرحلة تعدّ لكل زائر (`Resettable`)، بحيث يعيد حلُّ اختبار CAPTCHA عدَّها من البداية.

```ts
import { Reason, Verdict, type Stage, type Visitor } from 'shieldon';

export class BlockWpLoginProbes implements Stage {
  inspect(visitor: Visitor): Verdict | null {
    return visitor.path.startsWith('/wp-login.php')
      ? Verdict.deny(Reason.CustomRule, { detail: 'probe for WordPress' })
      : null;
  }
}
```

عندما لا تحسم أي مرحلة، يكون حكم خط الأنابيب هو `Verdict.undecided()`، الذي إجراؤه `Action.Allow`: اختبر الحكم عبر `isAllowed()` أو `action` الخاص به، ولا تقارنه أبدًا بـ `Verdict.allow()`.

### وصف مرحلتك {#describing-your-stage}

دالة ساكنة `describe()` تُرجِع `StageDescription` تمنح المرحلة معرّفًا واسمًا ووصفًا لما تحسمه وما تكلّفه، ويمكن قراءتها دون بناء المرحلة؛ ويحكم `OrderJudge` على الترتيب بناءً عليها:

```ts
import { Action, StageCost, StageDescription, StageKind } from 'shieldon';

export class BlockCountries {
  static describe(): StageDescription {
    return new StageDescription({
      id: 'app.countries',
      name: 'Countries',
      description: 'Denies requests from the blocked countries. One GeoIP lookup in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
    });
  }

  // inspect(visitor) { ... }
}
```

### طلب الحظر {#asking-for-a-ban}

يمكن للمرحلة أن تطلب من جدار الحماية حظر الزائر، كما تفعل مصيدة Honeypot ومسابر الفحص: أرجِع `Verdict.deny(reason, { ban: BanRequest.for(3600) })`
(أو `BanRequest.forGood()`)، وصِفها بـ `bans: true`. أعطِ `Firewall` كائن `RequestedBans` لتخزينها؛ ولا يُحظر العنوان الداخلي أبدًا. ينتظر `BanRequest.for(3600).waitingFor(3, 600)` الطلبَ الثالث من هذا النوع من العنوان نفسه خلال 600 ثانية؛ ويعدّها `RequestedBans` في مخزن العدّادات الذي تمرره إليه (`{ counters }`)، ويحظر من أول طلب إذا لم يكن لديه مخزن. ويُرسَل [تنبيه](alerts.md) بالحظر من نوع `stage_ban`.

## CAPTCHA الخاص بك {#your-own-captcha}

نفّذ `CaptchaInterface`؛ راجع [محركات CAPTCHA](captcha.md#your-own-driver).

## إعداداتك الخاصة {#your-own-settings}

أضف إعداداتك الخاصة إلى المخطط، بحيث يتحقق منها `UpdateSettings` ويخزّنها مثل إعدادات Shieldon، ويحدّد `Settings.resolve()` أنواعها:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

لكل إعداد نوع (`Bool`، `Int`، `NullableInt`، `String`، `NullableString`، `Strings`، `IpRanges`، `Names`، `Secret`)، ويمكن أن يحمل نطاقًا (`min`، `max`)، أو نمطًا `pattern` يجب أن تطابقه كل سلسلة نصية، أو الخيارات الوحيدة المسموح بها `choices`. مرّر المخطط نفسه إلى `UpdateSettings` وإلى `Settings.resolve()`؛ راجع
[الإعدادات](configuration.md#run-time-settings).

## مخازنك الخاصة {#your-own-stores}

نفّذ العقود (`RuleRepository`، `CounterStore`، `LogRepository`، `SettingsRepository`، `EdgeStateRepository`، `Cache`، `HostnameResolver`، `Clock`): كل دالة تُجري عمليات إدخال/إخراج تُرجِع Promise. توضح اختبارات العقود في `test/contracts/` ما يجب أن يفعله كلٌّ منها.

- يمنح `Cache` فوق Redis أو Memcached كلًّا من `CacheCounterStore` و`CachedResolver` مخزنًا تتشاركه كل العمليات؛ راجع
  [التشغيل على عدة خوادم](several-servers.md).
- `AlertSender` هو قناة تنبيه خاصة بك؛ راجع
  [التنبيهات](alerts.md#other-channels).
- `EdgeBlocklist` هو جدار حماية طرفي خاص بك: مرّره إلى `EdgeSync` باسمه، إلى جانب الجدران المدمجة.
- `AppRoutes` يخبر مسابر الفحص بالمسارات التي يخدمها الموجّه (router) لديك؛ راجع [مسابر الفحص](scanner-probes.md#a-route-of-your-app-always-wins).

## انظر أيضًا {#see-also}

- [آلية العمل](how-it-works.md): خط الأنابيب الذي تنضم إليه مرحلتك.
- [مكوّنات القواعد](rule-components.md): فحص الترتيب الذي يغذّيه وصف مرحلتك، والمراحل المبنية من البيانات.
