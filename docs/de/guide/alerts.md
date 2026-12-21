# Benachrichtigungen

[Gesamte Dokumentation](README.md)

Shieldon informiert Sie, wenn eine Adresse gesperrt wird: in Slack, auf
Discord oder über Telegram, über das globale `fetch` und ohne zusätzliches
Paket. Diese Seite behandelt das Anbinden der Kanäle an die Events der
Firewall, das Testen, die Auswahl der Sperrarten, den Flood-Schutz, das
Versenden von Benachrichtigungen nach der Antwort sowie andere Kanäle.

## Kanäle einrichten {#setting-up-the-channels}

Erstellen Sie die Kanäle aus Ihrer Konfiguration und übergeben Sie ihre
Listener an den `EventDispatcher`, den die `Firewall` und die Aktionen
verwenden:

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

- Bewahren Sie die Webhook-URLs und das Bot-Token in Ihrer Konfiguration
  auf: Es sind Geheimnisse. Die Sender halten sie in einem `Secret`, sodass
  sie weder in dem auftauchen, was die Sender werfen oder melden, noch in
  einem `console.log()` der Sender, noch in `JSON.stringify()`, das sie
  verweigert.
- `AlertChannels.fromSettings()` lässt einen Kanal mit fehlerhaften
  Einstellungen weg und meldet ihn (auf die Standardfehlerausgabe oder an
  sein drittes Argument, einen `report`-Callback); die anderen Kanäle und
  die Anfrage laufen weiter. `AlertComposer`, `AlertThrottle` und
  `SendBanAlerts` werfen bei einer fehlerhaften Option absichtlich einen
  `InvalidAlertSettingError`, damit ein Tippfehler nie stillschweigend
  ersetzt wird: Übergeben Sie Konstanten.

## Kanäle testen {#testing-the-channels}

Senden Sie eine Testnachricht an jeden Kanal:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Das Ergebnis liefert für jeden Kanal den Fehler oder `null`, wenn die
Nachricht zugestellt wurde: was der Dienst geantwortet hat („Telegram
answered with HTTP 400: Bad Request: chat not found“) oder welche
Einstellung fehlerhaft ist.

## Sperrarten {#kinds}

`kinds` listet als `AlertKind`-Werte die Arten von Sperren auf, die eine
Benachrichtigung auslösen:

| Art             | Wann                                                                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Eine temporäre Sperre wurde dauerhaft ([Eskalation](how-it-works.md#bans)).                                                                           |
| `temporary_ban` | Ein herausgeforderter Besucher wurde eine Zeit lang gesperrt; auf einer stark besuchten Website häufig.                                               |
| `manual_ban`    | Ein Administrator hat eine Adresse gesperrt (`BanIp`).                                                                                                |
| `honeypot_ban`  | Ein Client hat eine [Köder-URL](honeypot.md) aufgerufen und wurde gesperrt.                                                                           |
| `probe_ban`     | Ein Client hat wiederholt [Pfade abgetastet, die Scanner ausprobieren](scanner-probes.md), und wurde gesperrt; auf jeder öffentlichen Website häufig. |
| `stage_ban`     | Eine [eigene Stufe](extending.md#asking-for-a-ban) hat einen Besucher abgewiesen und eine Sperre angefordert.                                         |

Standardmäßig nur `ban_escalated`: dauerhafte Sperren, wie in Shieldon 2.x.

## Wie Benachrichtigungen gesendet werden {#how-alerts-are-sent}

- **Während der Anfrage, sofern Sie sie nicht aufschieben.** Die
  Benachrichtigungen einer Sperre sendet der Listener, während die
  Anfrage, die die Sperre ausgelöst hat, wartet. Mit dem Throttle sendet
  eine Sperre höchstens zwei Nachrichten pro Kanal (die Zusammenfassung
  früherer Zeitfenster, dann ihre eigene Benachrichtigung), sodass diese
  Anfrage im ungünstigsten Fall etwa 2 × Kanäle × Timeout wartet. Senden
  Sie die Benachrichtigungen stattdessen nach der Antwort
  ([siehe unten](#sending-alerts-after-the-response)), damit Besucher gar
  nicht warten müssen.
- **Flood-Schutz.** Eine Benachrichtigung pro Art und Zeitfenster,
  standardmäßig 10 Minuten. Die nachfolgenden Sperren werden gezählt, und
  sobald das Zeitfenster vorbei ist, meldet eine Zusammenfassung, wie
  viele es waren („example.com: 37 more temporary bans during this
  period“). Die Zusammenfassung geht mit der ersten Benachrichtigung eines
  späteren Zeitfensters hinaus und entfällt, wenn innerhalb von
  `lookback` (sechs Zeitfenster, standardmäßig eine Stunde) keine kommt.
  Um sie auch dann zu senden, wenn keine Sperre folgt, rufen Sie
  `alerts.flush()` mindestens einmal pro Zeitfenster aus einem geplanten
  Job auf, aufgebaut wie bei den Anfragen (derselbe Store, `window`,
  `scope` und `kinds`). Der Zähler liegt im `CounterStore`, sodass jeder
  Prozess, der ihn teilt, auch das Limit teilt. Die Zeitfenster richten
  sich nach der Uhr (10:00, 10:10, ...), nicht nach der ersten Sperre.
  `SendBanAlerts.unthrottled()` sendet jede Benachrichtigung.
- **Es wird nichts wiederholt**, und nichts wird in die Anfrage geworfen:
  Ein fehlschlagender Kanal wird gemeldet, die anderen laufen weiter.
- **Formulierung.** Die Nachrichten sind reiner Text, auf Englisch, sofern
  Sie `AlertComposer` keine eigenen `messages` übergeben (nach Schlüssel,
  siehe `AlertComposer.MESSAGES`; fehlende Schlüssel bleiben Englisch),
  mit einer `plural`-Regel für die Zusammenfassungen. `timezone` ist die
  Zeitzone, in der die Zeiten angegeben werden (standardmäßig UTC).

## Benachrichtigungen nach der Antwort senden {#sending-alerts-after-the-response}

Halten Sie die Sperr-Events mit `DeferredAlerts` zurück und senden Sie
deren Benachrichtigungen, sobald die Antwort draußen ist:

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

Erstellen Sie mit @BotFather einen Bot, fügen Sie ihn der Gruppe oder dem
Kanal hinzu (oder starten Sie einen Chat mit ihm) und verwenden Sie die
numerische ID des Chats (`-100...` für Gruppen und Kanäle) oder den
`@name` eines öffentlichen Kanals. `telegram_api_base` verweist auf Ihren
eigenen Bot-API-Server. Telegram kann nicht verhindern, dass eine
Nachricht jemanden anpingt, sodass ein `@username` im Namen Ihrer Website
dieses Mitglied benachrichtigt; Discord pingt niemanden an.

## Andere Kanäle {#other-channels}

Ein `AlertSender` besteht aus einer Methode, `send(alert)`, die erfüllt
wird, wenn die Benachrichtigung zugestellt ist, und abgelehnt wird, wenn
nicht. Übergeben Sie Ihren eigenen Sender unter einem Namen an
`AlertChannels`, mit oder ohne die eingebauten:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Für alles Weitere löst jede Sperre ein Event aus, auf das Sie hören
können; siehe [Events](how-it-works.md#events) und das
[fail2ban](fail2ban.md)-Beispiel.

## Siehe auch {#see-also}

- [Betrieb auf mehreren Servern](several-servers.md): der gemeinsam
  genutzte Zähler-Store.
- [Konfiguration](configuration.md#run-time-settings): die Sperrarten der
  Benachrichtigungen als Laufzeiteinstellung.
