# Avvisi

[Tutta la documentazione](README.md)

Shieldon ti avvisa quando banna un indirizzo: su Slack, su Discord o su
Telegram, tramite il `fetch` globale, senza pacchetti aggiuntivi. Questa
pagina copre il collegamento dei canali agli eventi del firewall, il loro
test, la scelta dei tipi di ban, la protezione dal flood, l'invio degli
avvisi dopo la risposta e gli altri canali.

## Configurazione dei canali {#setting-up-the-channels}

Costruisci i canali dalla tua configurazione e passa i loro listener
all'`EventDispatcher` usato dal `Firewall` e dalle azioni:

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

- Conserva gli URL dei webhook e il token del bot nella tua
  configurazione: sono segreti. I mittenti li custodiscono in un
  `Secret`, quindi non compaiono mai in ciò che i mittenti lanciano o
  segnalano, né nel loro `console.log()`, né in `JSON.stringify()`, che
  li rifiuta.
- `AlertChannels.fromSettings()` esclude un canale le cui impostazioni
  sono malformate e lo segnala (sullo standard error, oppure al suo terzo
  argomento, una callback `report`); gli altri canali e la richiesta
  proseguono. `AlertComposer`, `AlertThrottle` e `SendBanAlerts` lanciano
  `InvalidAlertSettingError` per un'opzione malformata, di proposito,
  così un errore di battitura non viene mai sostituito in silenzio: passa
  delle costanti.

## Testare i canali {#testing-the-channels}

Invia un messaggio di prova a ogni canale:

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

Restituisce il fallimento di ciascun canale, oppure `null` quando il
messaggio è stato consegnato: ciò che il servizio ha risposto ("Telegram
answered with HTTP 400: Bad Request: chat not found") oppure quale
impostazione è malformata.

## Tipi {#kinds}

`kinds` elenca i tipi di ban che inviano un avviso, come valori di
`AlertKind`:

| Tipo            | Quando                                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Un ban temporaneo è diventato permanente ([escalation](how-it-works.md#bans)).                                                                      |
| `temporary_ban` | Un visitatore sottoposto a sfida è stato bannato per un certo tempo; frequente su un sito molto trafficato.                                         |
| `manual_ban`    | Un amministratore ha bannato un indirizzo (`BanIp`).                                                                                                |
| `honeypot_ban`  | Un client ha richiesto un [URL esca](honeypot.md) ed è stato bannato.                                                                               |
| `probe_ban`     | Un client ha continuato a sondare [i percorsi che provano gli scanner](scanner-probes.md) ed è stato bannato; frequente su qualsiasi sito pubblico. |
| `stage_ban`     | Una [tua fase personalizzata](extending.md#asking-for-a-ban) ha negato un visitatore e ha richiesto un ban.                                         |

Il valore predefinito è solo `ban_escalated`: i ban permanenti, come in
Shieldon 2.x.

## Come vengono inviati gli avvisi {#how-alerts-are-sent}

- **Durante la richiesta, a meno che tu non li rinvii.** Gli avvisi di
  un ban vengono inviati dal listener, mentre la richiesta che ha causato
  il ban attende. Con la limitazione degli avvisi, un ban invia al massimo due messaggi
  per canale (il riepilogo delle finestre precedenti, poi il proprio
  avviso), quindi quella richiesta attende nel caso peggiore circa 2 x
  canali x il timeout. Invia invece gli avvisi dopo la risposta
  ([vedi sotto](#sending-alerts-after-the-response)) per non far
  attendere affatto i visitatori.
- **Protezione dal flood.** Un avviso per ogni tipo per finestra, 10
  minuti per impostazione predefinita. I ban successivi vengono contati e,
  al termine della finestra, un unico riepilogo indica quanti sono stati
  ("example.com: 37 more temporary bans during this period"). Il
  riepilogo parte con il primo avviso di una finestra successiva e viene
  scartato se non ne arriva nessuno entro il `lookback` (sei finestre,
  un'ora per impostazione predefinita). Per inviarlo anche quando non
  segue alcun ban, chiama `alerts.flush()` da un job pianificato almeno
  una volta per finestra, costruito come lo costruiscono le richieste (lo
  stesso store, `window`, `scope` e `kinds`). Il conteggio risiede nel
  `CounterStore`, quindi ogni processo che lo condivide condivide anche
  il limite. Le finestre seguono l'orologio (10:00, 10:10, ...), non il
  primo ban. `SendBanAlerts.unthrottled()` invia ogni avviso.
- **Nulla viene ritentato**, e nulla viene lanciato nella richiesta: un
  canale che fallisce viene segnalato e gli altri proseguono.
- **Testo.** I messaggi sono in testo semplice, in inglese a meno che tu
  non fornisca ad `AlertComposer` i tuoi `messages` (per chiave, vedi
  `AlertComposer.MESSAGES`; le chiavi mancanti restano in inglese), con
  una regola `plural` per i riepiloghi. `timezone` è il fuso orario in cui
  vengono scritti gli orari (UTC per impostazione predefinita).

## Inviare gli avvisi dopo la risposta {#sending-alerts-after-the-response}

Trattieni gli eventi di ban con `DeferredAlerts` e invia i loro avvisi
una volta che la risposta è partita:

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

Crea un bot con @BotFather, aggiungilo al gruppo o al canale (oppure
avvia una chat con esso) e usa l'ID numerico della chat (`-100...` per
gruppi e canali) o il `@name` di un canale pubblico. `telegram_api_base`
punta al tuo server Bot API. Telegram non può impedire a un messaggio di
inviare menzioni, quindi un `@username` nel nome del tuo sito notifica
quel membro; Discord non menziona nessuno.

## Altri canali {#other-channels}

Un `AlertSender` è un unico metodo, `send(alert)`, che si risolve quando
l'avviso viene consegnato e viene rifiutato quando non lo è. Passa il tuo
ad `AlertChannels` per nome, con o senza quelli integrati:

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Per qualsiasi altra cosa, ogni ban emette un evento che puoi ascoltare;
consulta [Eventi](how-it-works.md#events) e l'esempio di
[fail2ban](fail2ban.md).

## Vedi anche {#see-also}

- [Esecuzione su più server](several-servers.md): lo store dei contatori
  condiviso.
- [Configurazione](configuration.md#run-time-settings): i tipi di avviso
  come impostazione a runtime.
