# Kural bileşenleri

[Tüm dokümantasyon](README.md)

PHP paketinde yönetim panelinin Kural bileşenleri sayfası denetim
aşamalarını sıralar, açıp kapatır, her sırayı kaydedilmeden önce
değerlendirir, kod yazmadan yeni bileşenler oluşturur ve bir isteği denetim
hattında dener. Panel uyarlanmadı, ancak arkasındaki her parça uyarlandı. Bu
sayfa aşama kimliklerini, sıralama denetimini, veriden oluşturulan
bileşenleri, bir isteği denemeyi ve bir sırayı çalışma zamanı ayarı olarak
saklamayı kapsar. Aşamaların kendileri için bkz.
[Nasıl çalışır](how-it-works.md).

## Aşama kimlikleri {#stage-ids}

Kendini tanımlayan her aşamanın (`static describe()`, bkz.
[Genişletme](extending.md#describing-your-stage)) bir kimliği (id), bir
türü (kural, filtre veya özel), verebileceği kararlar ve bir istekteki
maliyeti (bellekte denetim, bir depo araması, sayaç yazma işlemleri veya
DNS sorguları) vardır. Yerleşik kimlikler `ip`, `rule_list`,
`trusted_bots`, `honeypot`, `probes`, `user_agent`, `header`, `rdns`,
`frequency`, `cookie`, `referer`, `multi_session` ve `session_limit`'tir;
bir bileşenin kimliği `component:<id>` biçimindedir.

```ts
import { IpRule, describeStage } from 'shieldon';

const description = IpRule.describe(); // or describeStage(stage) for a stage you built
console.log(description.id, description.kind, description.verdicts, description.cost); // ip rule [ 'allow', 'deny' ] memory
```

## Sıralama denetimi {#the-order-check}

`OrderJudge` bir sırayı değerlendirir ve bulduklarını listeler; her biri
bir `problem`, sorunlu `stage` ve ilgili `other` aşamasını içeren bir
`OrderFinding` nesnesidir; `isError()` bunun bir hata mı yoksa uyarı mı
olduğunu söyler. Denetim hattınızın sırasını bir testte veya başlangıçta
değerlendirin. Bir `PipelineLayout`, aşamaları her biri açık veya kapalı
olacak şekilde sırasıyla tutar:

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

Bazı kurallar, ne yaptığını söylemesine göre her aşamaya uygulanır:

| Bulgu                                                                                                      | Tür                                                                                 | Nedeni                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| İzin verebilen bir aşama bir filtrenin altında çalışıyor                                                   | Shieldon'un kendi aşamaları için hata, bir bileşen veya uygulama aşaması için uyarı | İçeri aldığı ziyaretçi önce sayılır ve doğrulamaya (challenge) düşebilir. Bir bileşen bunu kasten yapıyor olabilir (herkesi say, sonra bir API'yi çerez denetiminden geçir). |
| Reddeden veya doğrulama sunan (filtre olmayan ve izin veremeyen) bir aşama bir filtrenin altında çalışıyor | uyarı                                                                               | İstek önce sayılır ve filtre bunun yerine ona doğrulama sunabilir veya yasaklayabilir.                                                                                       |
| İzin veremeyen bir DNS sorgusu, reddeden daha ucuz bir aşamadan önce çalışıyor                             | uyarı                                                                               | Ucuz aşamanın reddedeceği istek bir DNS sorgusu maliyetine yol açar.                                                                                                         |
| Tüm aşamalar kapalı                                                                                        | uyarı                                                                               | Her istek içeri geçirilir.                                                                                                                                                   |

Diğerleri ise bir yöneticinin Shieldon'un kendi aşamalarından beklediklerini
kimliklerine göre korur:

| Bulgu                                                                                                                                                                | Tür                                                                           | Nedeni                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Kayıtlı kurallar (`rule_list`), IP kuralı ve izin verebilen bir aşama (bir sonraki satır) dışında engelleyen (filtre olmayan) bir aşamanın altında çalışıyor         | hata                                                                          | `AllowIp` ile izin verilen bir adres yine de engellenebilir.                            |
| IP kuralı dışında izin verebilen bir aşama kayıtlı kuralların üstünde çalışıyor                                                                                      | güvenilir tarayıcılar için hata, bir bileşen veya uygulama aşaması için uyarı | İçeri aldığı kişi manuel ve geçici yasaklamaları atlar.                                 |
| IP kuralı (`ip`), kayıtlı kurallar dışında engelleyen bir aşamanın altında çalışıyor                                                                                 | hata                                                                          | İzin listesi artık önceliği kazanamaz.                                                  |
| Kayıtlı kurallar IP kuralının üstünde çalışıyor                                                                                                                      | uyarı                                                                         | Bir yasaklama IP izin listesine üstün gelir.                                            |
| İzin verebilen bir bileşen veya uygulama aşaması IP kuralının üstünde çalışıyor                                                                                      | uyarı                                                                         | İçeri aldığı kişi IP red listesini atlar.                                               |
| IP kuralı, kayıtlı kurallar ve yasaklama isteyen bir aşama dışında engelleyen (filtre olmayan) ve izin veremeyen bir aşama güvenilir tarayıcıların üstünde çalışıyor | uyarı                                                                         | Eşleştiği gerçek bir arama motoru doğrulanmadan önce engellenir.                        |
| Yasaklama isteyen bir aşama (honeypot, tarayıcı yoklamaları), IP kuralı ve kayıtlı kurallar dışında izin verebilen bir aşamanın üstünde çalışıyor                    | uyarı                                                                         | O aşamanın içeri alacağı biri (örneğin güvenilir bir tarayıcı) bunun yerine yasaklanır. |
| Çevrimiçi sınırı üstünde sıklık filtresi olmadan çalışıyor                                                                                                           | uyarı                                                                         | Çerezini bırakan bir bot her istekte yeni bir yer kapar.                                |
| Geçici yasaklamalar açıkken kayıtlı kurallar kapalı                                                                                                                  | uyarı                                                                         | Yasaklamalar saklanır ancak hiçbiri uygulanmaz.                                         |

Bu nedenle [honeypot'u](honeypot.md#where-it-sits-in-the-order) ve
[tarayıcı yoklamalarını](scanner-probes.md#hits-that-do-not-ban),
Shieldon'un varsayılan sırasında olduğu gibi IP kuralının, kayıtlı
kuralların ve güvenilir tarayıcıların altında tutun.
`orderProblemNeedsConfirmation(problem)`, güvenlik duvarını gevşeten
bulguları adlandırır (tüm aşamaların kapalı olması, geçici yasaklamalar
açıkken kayıtlı kuralların kapalı olması, izin verebilen bir bileşenin
veya uygulama aşamasının kayıtlı kuralların ya da IP kuralının üstüne
konması); böylece kendi yönetim ekranınız böyle bir sırayı kaydetmeden önce
parolayı yeniden isteyebilir.

## Veriden oluşturulan bileşenler {#components-built-from-data}

Bileşen, kod yerine veriden oluşturulan bir aşamadır: bir ad, ne için
olduğu, 1 ile 20 arasında koşul ve bir isteğin bunların tümünü mü yoksa
herhangi birini mi karşılaması gerektiği; ardından isteğe izin verir, onu
reddeder veya doğrulama sunar. Bir koşul yolu (path), yöntemi (method), bir
başlığı (gönderilmiş mi, eşit mi, içeriyor mu), user agent'ı (içeriyor mu,
eşit mi) veya adresi (bir IPv4 veya IPv6 aralığında mı) okur ve tersine
çevrilebilir (negated). Bileşenleri kendi deponuzda tutun (yapı, PHP
paketinin `shieldon_components` tablosununkiyle aynıdır) ve her birini bir
`ComponentStage` olarak çalıştırın:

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

Veri uymadığında `Component.fromArray()`, sorunlu alanı adlandıran
(`conditions.2.value`) bir `InvalidComponentError` fırlatır; böylece elle
düzenlenmiş bir satır hiçbir zaman sessizce daha zayıf bir kurala
dönüşmez. Bir bileşenin engellediği istek, ayrıntı olarak bileşenin adıyla
birlikte `custom_rule` nedenini alır.

### Bir yol nasıl eşleştirilir {#how-a-path-is-matched}

- Bir isteğin yolu iki şekilde okunur, her ikisi de bir kez çözülerek
  (decode): bir yönlendiricinin eşleştirdiği gibi (`visitor.routerPath`:
  sondaki `/` kırpılır; baştaki `//`, `.`, `..` ve kodlanmış `/` korunur)
  ve çözümlenmiş (resolved) haliyle (`visitor.normalizedPath`, bunlar
  daraltılarak). Yani `/%61dmin` ve `/admin/` her iki şekilde de `/admin`
  olurken, `/x/../admin`, `//admin` ve `/admin%2F` bir yönlendirici için
  başka rotalardır ve çözümlenmiş halde `/admin` olur. "Starts with"
  hiçbir zaman boş bir segmenti yolun altında saymaz, bu nedenle
  `/webhooks//x`, `/webhooks` altında değildir.
- Reddeden veya doğrulama sunan bir bileşen, koşulları iki okumadan
  herhangi birinde sağlandığında eşleşir; dolayısıyla `/x/../admin`,
  `/admin` üzerindeki bir red ile yine engellenir. İzin veren bir bileşen
  ise yalnızca koşullar her iki okumada da sağlandığında eşleşir; bu
  nedenle `/x/../webhooks` veya `/webhooks/../admin`, `/webhooks` için
  yazılmış bir izni ödünç alamaz. Tersine çevrilmiş bir yol koşulu da aynı
  kuralı izler: "POST ve `/api` değil" üzerindeki bir red,
  `POST /login/../api` isteğini engeller.
- Bir koşulun yolu çözümlenmiş olarak yazılır (`%` kaçışları, `//`, `.`,
  `..` ve sondaki `/` reddedilir).
- "Is" tüm yolu karşılaştırır; "starts with" bir segment sınırında durur,
  yani `/webhooks` hem `/webhooks` hem `/webhooks/github` ile eşleşir ama
  `/webhooksevil` ile eşleşmez; bir kalıptaki `*`, `/` dahil herhangi bir
  karakter dizisinin yerine geçer.
- `GET` yöntemi `HEAD` ile de eşleşir.

Düzenli ifadeler (regex) yoktur, bu nedenle bir koşul yavaşlatılamaz; bir
kalıp en fazla 8 `*` içerir. Bileşenler sorgu dizesini (query string) veya
gövdeyi (body) okuyamaz (bir `Visitor` ikisini de tutmaz). Bir koşulun
ifade edemediği her şey için
[kendi aşamanızı](extending.md#your-own-stage) yazın.

## Bir isteği deneyin {#try-a-request}

`PipelineTrial`, örnek bir isteği bir düzen (layout) üzerinden çalıştırır
ve hangi aşamanın buna karar vereceğini ve nedenini söyler. Yalnızca
bellekte denetlenen aşamalar çalışır (IP, user agent ve başlık kuralları,
bileşenler ve bunu belirten bir uygulama aşaması): kayıtlı kurallar,
güvenilir tarayıcılar, ters DNS kuralı, honeypot, yoklamalar ve filtreler
atlanır; böylece bir deneme hiçbir şey saymaz, saklamaz ve sorgulamaz. Ona
bir girdinin aşamasını oluşturan bir fonksiyon verirsiniz:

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

`result.steps` her aşamayı sonucuyla birlikte listeler: `passed`,
`decided`, `skipped`, `off` veya `not_reached`.

## Bir sırayı saklama {#storing-an-order}

Bir yöneticinin sırayı dağıtım (deploy) yapmadan değiştirebilmesi için onu
yapılandırılmış sıranızın üzerine çalışma zamanı ayarları olarak saklayın.
`ArrangePipeline` yeni sırayı değerlendirir ve hata içeren bir sırayı
reddeder (bulgularla birlikte `PipelineRefusedError`); aksi halde
`UpdateSettings` aracılığıyla yalnızca yapılandırmadan farklı olanı
(`pipeline.order`, `pipeline.enabled`, `pipeline.disabled`) saklar:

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

Her sunucuda düzeni, saklanan ayarları dördüncü argüman olarak vererek
oluşturun (`PipelineLayout.arrange(configured, builtins, components,
{ order, enabled, disabled })`) ve denetim hattını `layout.enabled()`
üzerinden kurun; `SettingsUpdated` ayarların değiştiğini bildirdiğinde de
bunu yeniden yapın. Kapalı bir aşama hiç oluşturulmaz, bu yüzden
yapıcısının (constructor) hiçbir maliyeti yoktur.

## Ayrıca bkz. {#see-also}

- [Nasıl çalışır](how-it-works.md): aşamalar ve kararları.
- [Genişletme](extending.md): sıralama denetimine kendini tanımlayan kendi
  aşamalarınız.
- [Yapılandırma](configuration.md#run-time-settings): sıranın saklandığı
  ayarlar.
