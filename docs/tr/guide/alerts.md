# Uyarılar

[Tüm dokümantasyon](README.md)

Shieldon bir adresi yasakladığında size Slack, Discord veya Telegram
üzerinden, global `fetch` aracılığıyla ve ek bir paket gerektirmeden haber
verir. Bu sayfada kanalların güvenlik duvarının olaylarına bağlanması,
test edilmesi, yasaklama türlerinin seçilmesi, taşma koruması,
uyarıların yanıttan sonra gönderilmesi ve diğer kanallar ele alınmaktadır.

## Kanalları ayarlama {#setting-up-the-channels}

Kanalları yapılandırmanızdan oluşturun ve dinleyicilerini `Firewall` ile
eylemlerin kullandığı `EventDispatcher` nesnesine verin:

<!-- test/plain-node-alerts.test.ts runs this wiring. -->

```ts
import {
  AlertChannels,
  AlertComposer,
  AlertKind,
  AlertThrottle,
  BanIp,
  EventDispatcher,
  FetchWebhookPoster,
  SendBanAlerts,
  VisitorBlocked,
  listen,
} from 'shieldon';

// A short timeout: the request that caused the ban waits for the channels.
const poster = new FetchWebhookPoster({ timeout: 3000 });

// Only the channels you configured: an empty or missing setting leaves its
// channel out. A malformed one (a token with a typo) costs its own channel,
// reported, not the request. Telegram needs both its token and the chat id.
const channels = AlertChannels.fromSettings(poster, {
  slack_webhook_url: process.env['SHIELDON_SLACK_WEBHOOK_URL'] ?? null,
  discord_webhook_url: process.env['SHIELDON_DISCORD_WEBHOOK_URL'] ?? null,
  telegram_bot_token: process.env['SHIELDON_TELEGRAM_BOT_TOKEN'] ?? null,
  telegram_chat_id: process.env['SHIELDON_TELEGRAM_CHAT_ID'] ?? null,
});

const alerts = SendBanAlerts.throttled(
  channels,
  // One alert per kind every 10 minutes, then "N more bans during this period".
  new AlertThrottle(counters, clock, { window: 600 }),
  {
    writer: new AlertComposer({ site: 'example.com', timezone: 'Asia/Taipei' }),
    kinds: [AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan],
  },
);

// The alerts' listeners and your own, such as a log of blocked visitors.
const events = new EventDispatcher(alerts.listeners(), [
  listen(VisitorBlocked, (event) => {
    console.log(`Shieldon blocked ${event.visitor.ip}`);
  }),
]);

const firewall = new Firewall(pipeline, { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock });
const ban = new BanIp(rules, clock, events); // manual bans alert too
```

- Webhook URL'lerini ve bot belirtecini yapılandırmanızda tutun: bunlar
  gizli bilgilerdir. Göndericiler bunları bir `Secret` içinde saklar; böylece
  göndericilerin fırlattığı veya bildirdiği hiçbir şeyde, onların
  `console.log()` çıktısında ve onları reddeden `JSON.stringify()` içinde
  asla görünmezler.
- `AlertChannels.fromSettings()`, ayarları hatalı biçimlendirilmiş bir
  kanalı dışarıda bırakır ve bunu bildirir (standart hataya ya da üçüncü
  argümanı olan bir `report` geri çağrısına); diğer kanallar ve istek
  devam eder. `AlertComposer`, `AlertThrottle` ve `SendBanAlerts` ise hatalı
  biçimlendirilmiş bir seçenek için bilerek `InvalidAlertSettingError`
  fırlatır; böylece bir yazım hatası hiçbir zaman sessizce başka bir değerle
  değiştirilmez: sabit değerler verin.

## Kanalları test etme {#testing-the-channels}

Her kanala bir test mesajı gönderin:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Sonuç, her kanal için hatayı ya da mesaj teslim edildiyse `null` değerini
verir: hata, servisin verdiği yanıttır ("Telegram answered with HTTP 400:
Bad Request: chat not found") veya hangi ayarın hatalı biçimlendirildiğidir.

## Türler {#kinds}

`kinds`, uyarı gönderen yasaklama türlerini `AlertKind` değerleri olarak
listeler:

| Tür             | Ne zaman                                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Geçici bir yasaklama kalıcı hâle geldi ([yükseltme](how-it-works.md#bans)).                                                              |
| `temporary_ban` | Doğrulamaya tabi tutulan bir ziyaretçi bir süreliğine yasaklandı; yoğun bir sitede sık görülür.                                          |
| `manual_ban`    | Bir yönetici bir adresi yasakladı (`BanIp`).                                                                                             |
| `honeypot_ban`  | Bir istemci bir [tuzak URL'sini](honeypot.md) istedi ve yasaklandı.                                                                      |
| `probe_ban`     | Bir istemci [tarayıcıların denediği yolları](scanner-probes.md) yoklamaya devam etti ve yasaklandı; herkese açık her sitede sık görülür. |
| `stage_ban`     | [Kendi yazdığınız bir aşama](extending.md#asking-for-a-ban) bir ziyaretçiyi reddetti ve yasaklama istedi.                                |

Varsayılan yalnızca `ban_escalated` değeridir: Shieldon 2.x'te olduğu gibi
kalıcı yasaklamalar.

## Uyarılar nasıl gönderilir {#how-alerts-are-sent}

- **Ertelemediğiniz sürece istek sırasında.** Bir yasaklamanın uyarıları,
  yasaklamaya neden olan istek beklerken dinleyici tarafından gönderilir.
  Sınırlayıcı (throttle) ile bir yasaklama kanal başına en fazla iki mesaj
  gönderir (önceki pencerelerin özeti, ardından kendi uyarısı); bu yüzden
  o istek en kötü durumda yaklaşık 2 x kanal sayısı x zaman aşımı kadar
  bekler. Ziyaretçilerin hiç beklememesi için uyarıları bunun yerine
  yanıttan sonra gönderin ([aşağıda](#sending-alerts-after-the-response)).
- **Taşma koruması.** Her pencerede her türden tek bir uyarı;
  pencere varsayılan olarak 10 dakikadır. Ondan sonraki yasaklamalar
  sayılır ve pencere sona erdiğinde tek bir özet kaç tane olduğunu söyler
  ("example.com: 37 more temporary bans during this period"). Özet, sonraki
  bir pencerenin ilk uyarısıyla birlikte gider ve `lookback` süresi (altı
  pencere, varsayılan olarak bir saat) içinde hiçbir uyarı gelmezse atılır.
  Ardından hiçbir yasaklama gelmese bile göndermek için, zamanlanmış bir
  görevden pencere başına en az bir kez `alerts.flush()` çağırın; bu görev,
  isteklerin kurduğu şekilde kurulmalıdır (aynı depo, `window`, `scope` ve
  `kinds`). Sayım `CounterStore` içinde tutulur; bu nedenle onu paylaşan
  her süreç sınırı da paylaşır. Pencereler ilk yasaklamayı değil saati
  izler (10:00, 10:10, ...). `SendBanAlerts.unthrottled()` her uyarıyı
  gönderir.
- **Hiçbir şey yeniden denenmez** ve isteğe hiçbir hata fırlatılmaz:
  başarısız olan bir kanal bildirilir ve diğerleri devam eder.
- **İfadeler.** Mesajlar düz metindir; `AlertComposer` nesnesine kendi
  `messages` değerlerinizi (anahtara göre, bkz. `AlertComposer.MESSAGES`;
  eksik anahtarlar İngilizce kalır) ve özetler için bir `plural` kuralı
  vermediğiniz sürece İngilizcedir. `timezone`, saatlerin yazıldığı saat
  dilimidir (varsayılan olarak UTC).

## Uyarıları yanıttan sonra gönderme {#sending-alerts-after-the-response}

Yasaklama olaylarını `DeferredAlerts` ile bekletin ve uyarılarını yanıt
gönderildikten sonra iletin:

```ts
import { DeferredAlerts } from 'shieldon';

const deferred = new DeferredAlerts(alerts);
const events = new EventDispatcher(deferred.listeners());

// In your listener, or in a middleware of your own:
res.on('finish', () => {
  void deferred.send();
});
```

## Telegram {#telegram}

@BotFather ile bir bot oluşturun, onu gruba veya kanala ekleyin (ya da
onunla bir sohbet başlatın) ve sohbetin sayısal kimliğini (gruplar ve
kanallar için `-100...`) veya herkese açık bir kanalın `@name` adını
kullanın. `telegram_api_base`, kendi Bot API sunucunuzu gösterir. Telegram
bir mesajın bildirim göndermesini engelleyemez; bu yüzden sitenizin
adındaki bir `@username` o üyeye bildirim gönderir; Discord ise kimseye
bildirim göndermez.

## Diğer kanallar {#other-channels}

Bir `AlertSender` tek bir yöntemden, `send(alert)` yönteminden oluşur;
uyarı teslim edildiğinde resolve, edilmediğinde reject olur. Kendi
göndericinizi, yerleşik olanlarla birlikte ya da onlar olmadan, bir adla
`AlertChannels` nesnesine verin:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Başka her şey için, her yasaklama dinleyebileceğiniz bir olay yayar;
[Olaylar](how-it-works.md#events) bölümüne ve [fail2ban](fail2ban.md)
örneğine bakın.

## Ayrıca bkz. {#see-also}

- [Birden fazla sunucuda çalıştırma](several-servers.md): paylaşılan sayaç
  deposu.
- [Yapılandırma](configuration.md#run-time-settings): çalışma zamanı ayarı
  olarak uyarı türleri.
