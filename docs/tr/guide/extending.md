# Genişletme

[Tüm dokümantasyon](README.md)

Shieldon'un parçaları küçük sözleşmelerin (contract) arkasında durur,
böylece kendinizinkileri ekleyebilirsiniz: aşamalar, CAPTCHA sürücüleri,
ayarlar, depolar, uyarı kanalları ve çözümleyiciler. Bu sayfa her birini,
güvenlik duvarının onlardan ne beklediğiyle birlikte ele alır.

## Kendi aşamanız {#your-own-stage}

`Stage` arayüzünü uygulayın: `inspect(visitor)`, karar vermek için bir
`Verdict` ya da kararı sonraki aşamaya bırakmak için `null` döndürür;
bunu eşzamanlı olarak veya bir Promise olarak yapabilir. Kararlarına
`Reason.CustomRule` verin ve hangi kuralın eşleştiğini ayrıntıda (detail)
belirtin. Ziyaretçi başına sayım yapıyorsa (`Resettable`) bir
`reset(visitor)` yöntemi ekleyin, böylece çözülen bir CAPTCHA sayımını
sıfırdan başlatır.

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

Hiçbir aşama karar vermediğinde hattın kararı `Verdict.undecided()`
olur ve eylemi `Action.Allow`'dur: bir kararı `isAllowed()` ile veya
`action` değeriyle test edin, asla `Verdict.allow()` ile
karşılaştırarak değil.

### Aşamanızı tanımlama {#describing-your-stage}

Bir `StageDescription` döndüren statik bir `describe()` yöntemi aşamaya
bir kimlik, bir ad, neye karar verdiğini ve maliyetini kazandırır; bunlar
aşama oluşturulmadan okunur. `OrderJudge` bir sıralamayı buna göre
değerlendirir:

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

### Yasaklama isteme {#asking-for-a-ban}

Bir aşama, honeypot ve tarayıcı yoklamalarının yaptığı gibi güvenlik
duvarından ziyaretçiyi yasaklamasını isteyebilir:
`Verdict.deny(reason, { ban: BanRequest.for(3600) })` (veya
`BanRequest.forGood()`) döndürün ve aşamayı `bans: true` ile tanımlayın.
Bunları saklaması için `Firewall`'a bir `RequestedBans` verin; dahili bir
adres asla yasaklanmaz. `BanRequest.for(3600).waitingFor(3, 600)`, aynı
adresten 600 saniye içinde gelen üçüncü böyle isteği bekler;
`RequestedBans` bunları kendisine verdiğiniz sayaç deposunda
(`{ counters }`) sayar; `waitingFor` olmadan ise ilk istekte yasaklar.
Yasaklama `stage_ban` olarak [uyarı](alerts.md) gönderir.

## Kendi CAPTCHA'nız {#your-own-captcha}

`CaptchaInterface` arayüzünü uygulayın; bkz. [CAPTCHA sürücüleri](captcha.md#your-own-driver).

## Kendi ayarlarınız {#your-own-settings}

Kendi ayarlarınızı şemaya ekleyin; böylece `UpdateSettings` bunları
Shieldon'unkiler gibi denetleyip saklar ve `Settings.resolve()` türlerini
belirler:

```ts
import { Setting, SettingType, SettingsSchema } from 'shieldon';

const schema = SettingsSchema.defaults().with(
  new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }),
  new Setting('app.theme', SettingType.String, { choices: ['light', 'dark'] }),
);
```

Bir ayarın bir türü vardır (`Bool`, `Int`, `NullableInt`, `String`,
`NullableString`, `Strings`, `IpRanges`, `Names`, `Secret`) ve bir
aralık (`min`, `max`), her dizenin eşleşmesi gereken bir `pattern` ya da
izin verilen tek değerler olan `choices` içerebilir. Aynı şemayı
`UpdateSettings`'e ve `Settings.resolve()`'a verin; bkz.
[Yapılandırma](configuration.md#run-time-settings).

## Kendi depolarınız {#your-own-stores}

Sözleşmeleri (`RuleRepository`, `CounterStore`, `LogRepository`,
`SettingsRepository`, `EdgeStateRepository`, `Cache`,
`HostnameResolver`, `Clock`) uygulayın: G/Ç yapan her yöntem bir Promise
döndürür. `test/contracts/` altındaki sözleşme testleri her birinin ne
yapması gerektiğini gösterir.

- Redis veya Memcached üzerinde bir `Cache`, `CacheCounterStore` ve
  `CachedResolver`'a her sürecin paylaştığı bir depo sağlar; bkz.
  [Birden fazla sunucuda çalıştırma](several-servers.md).
- Bir `AlertSender` kendi uyarı kanalınızdır; bkz.
  [Uyarılar](alerts.md#other-channels).
- Bir `EdgeBlocklist` kendi uç güvenlik duvarınızdır: onu yerleşik
  olanların yanında, adıyla `EdgeSync`'e verin.
- Bir `AppRoutes`, tarayıcı yoklamalarına yönlendiricinizin hangi yolları
  sunduğunu söyler; bkz.
  [Tarayıcı yoklamaları](scanner-probes.md#a-route-of-your-app-always-wins).

## Ayrıca bkz. {#see-also}

- [Nasıl çalışır](how-it-works.md): aşamanızın katıldığı hat.
- [Kural bileşenleri](rule-components.md): aşamanızın tanımının
  beslediği sıralama denetimi ve veriden oluşturulan aşamalar.
