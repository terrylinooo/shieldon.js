# الحظر باستخدام fail2ban

[جميع الوثائق](README.md)

لا يغيّر Shieldon جدار الحماية الخاص بالخادم نفسه (iptables، nftables). توضح هذه الصفحة كيف يمكن لخادم واحد يصل إليه الزوار مباشرةً أن يُسقط العناوين المحظورة قبل وصولها إلى Node.js: يكتب مستمع من إعدادك كل حظر دائم في سجل، ويقرؤه [fail2ban](https://github.com/fail2ban/fail2ban).

## متى يُستخدم {#when-to-use-it}

يتطلب تعديل جدار حماية الخادم صلاحيات root، التي يجب ألا يمتلكها Node.js أبدًا؛ وخلف شبكة CDN أو موازن أحمال أو وكيل عكسي، لا يرى الخادم سوى عنوان الوكيل، لذا فإن أي حظر هناك سيحجب الوكيل، ومعه كل زائر. خلف الحافة، استخدم [جدران الحماية الطرفية](edge-firewalls.md) بدلًا من ذلك.

يعمل fail2ban بصلاحيات root بمفرده ويقرأ ملف سجل. اكتب سطرًا واحدًا لكل حظر دائم في سجل خاص به. وتُستثنى حالات الحظر المؤقت عن قصد: لأن اجتياز اختبار CAPTCHA يرفعها، وهو ما لا يمكن أبدًا لاتصال مُسقَط أن يفعله.

## كتابة حالات الحظر في سجل {#write-the-bans-to-a-log}

استمع إلى أحداث الحظر على `EventDispatcher` الذي تمرره إلى `Firewall` وإلى الإجراءات:

```ts
import { appendFile } from 'node:fs/promises';
import { BanEscalated, DesiredBlocklist, EventDispatcher, IpBanned, listen } from 'shieldon';

const LOG = '/var/log/myapp/fail2ban.log';

// "[2026-12-12 08:30:00] Shieldon ban 203.0.113.7", in UTC.
const logBan = async (ip: string): Promise<void> => {
  const time = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await appendFile(LOG, `[${time}] Shieldon ban ${ip}\n`);
};

const events = new EventDispatcher([
  listen(IpBanned, async (event) => {
    if (DesiredBlocklist.pushes(event.rule)) {
      await logBan(event.rule.ip);
    }
  }),
  listen(BanEscalated, async (event) => {
    await logBan(event.visitor.ip);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
```

`DesiredBlocklist.pushes()` هو الاختبار نفسه الذي تستخدمه [المزامنة الطرفية](edge-firewalls.md#what-is-pushed): فهو يمرّر حالات الحظر اليدوي وحالات الحظر التي طلبتها مرحلة دون مدة انتهاء، ويستثني حالات الحظر المؤقت وحالات الحظر التي تطلبها مرحلة وتنتهي صلاحيتها من تلقاء نفسها، مثل حظر اليوم الواحد الذي تفرضه [مصيدة Honeypot](honeypot.md) و[مسابر الفحص](scanner-probes.md). فلولا ذلك لاستمرت هذه الحالات طوال مدة `bantime` في fail2ban (أسبوع في المثال أدناه) بدلًا من يوم. ويصل الحظر المُصعَّد على شكل `BanEscalated`. مرّر `events` نفسها إلى `BanIp`، حتى تُكتب حالات الحظر اليدوي أيضًا.

## إعداد fail2ban {#configure-fail2ban}

على الخادم، الملف `/etc/fail2ban/filter.d/shieldon.conf`:

```ini
[Definition]
failregex = ^\s*Shieldon ban <HOST>\s*$
datepattern = ^\[%%Y-%%m-%%d %%H:%%M:%%S\]
```

والملف `/etc/fail2ban/jail.d/shieldon.local`:

```ini
[shieldon]
enabled     = true
filter      = shieldon
logpath     = /var/log/myapp/fail2ban.log
backend     = auto
logtimezone = UTC
maxretry    = 1
bantime     = 1w
port        = http,https
banaction   = nftables-multiport
ignoreip    = 127.0.0.1/8 ::1
```

- يقتطع fail2ban الوقت الذي وجده عبر `datepattern` من السطر قبل أن يجرّب `failregex`، لذا يبدأ التعبير النمطي بعده.
- يطابق `logtimezone = UTC` الأوقات التي يكتبها المستمع (`toISOString()` بتوقيت UTC).
- يقرأ `backend = auto` الملف؛ وفي التوزيعات التي يكون فيها الخيار الافتراضي `systemd`، لن يرى السجنُ (jail) السجلَّ أبدًا بدونه.
- `maxretry = 1`: سطر واحد يعني حظرًا واحدًا. أما `bantime` فخاص بـ fail2ban: لا تُنقل مدة الانتهاء المحددة في Shieldon، ورفع الحظر في Shieldon لا يرفعه في fail2ban. ارفعه هناك أيضًا:
  `sudo fail2ban-client set shieldon unbanip 203.0.113.7`.
- ضع عناوينك وعناوين أنظمة المراقبة لديك في `ignoreip`.
- تحقق من المرشّح عبر
  `fail2ban-regex /var/log/myapp/fail2ban.log shieldon` ومن الإعداد عبر `sudo fail2ban-client --test`.
- دوّر السجل باستخدام logrotate كأي سجل آخر؛ إذ يتابع fail2ban الملف.

## انظر أيضًا {#see-also}

- [جدران الحماية الطرفية](edge-firewalls.md): حالات الحظر نفسها تُدفع إلى شبكة CDN أو جدار حماية سحابي (WAF).
- [الأحداث](how-it-works.md#events): الأحداث التي يُطلقها Shieldon.
