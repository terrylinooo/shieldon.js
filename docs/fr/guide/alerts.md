# Alertes

[Toute la documentation](README.md)

Shieldon vous prévient lorsqu'il bannit une adresse : sur Slack, sur Discord ou
sur Telegram, via le `fetch` global, sans aucun paquet supplémentaire. Cette
page couvre le branchement des canaux sur les événements du pare-feu, leur
test, le choix des types de bannissements, la protection contre la saturation,
l'envoi des alertes après la réponse et les autres canaux.

## Configurer les canaux {#setting-up-the-channels}

Construisez les canaux à partir de votre configuration, et donnez leurs
écouteurs à l'`EventDispatcher` qu'utilisent le `Firewall` et les actions :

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

- Conservez les URL des webhooks et le jeton du bot dans votre configuration :
  ce sont des secrets. Les expéditeurs les gardent dans un `Secret`, de sorte
  qu'ils n'apparaissent jamais dans ce que les expéditeurs lèvent ou
  signalent, ni dans un `console.log()` de ceux-ci, ni dans
  `JSON.stringify()`, qui les refuse.
- `AlertChannels.fromSettings()` écarte un canal dont les paramètres sont mal
  formés et le signale (sur la sortie d'erreur standard, ou à son troisième
  argument, une fonction de rappel `report`) ; les autres canaux et la requête
  continuent. `AlertComposer`, `AlertThrottle` et `SendBanAlerts` lèvent
  `InvalidAlertSettingError` pour une option mal formée, volontairement, afin
  qu'une faute de frappe ne soit jamais remplacée en silence : passez des
  constantes.

## Tester les canaux {#testing-the-channels}

Envoyez un message de test à chaque canal :

```ts
import { AlertComposer } from 'shieldon';

const results = await channels.send(new AlertComposer().test(new Date()));

for (const [channel, failure] of results) {
  console.log(channel, failure === null ? 'delivered' : failure.message);
}
```

La promesse se résout avec l'échec de chaque canal, ou `null` lorsque le
message a été délivré : ce que le service a répondu (« Telegram answered with
HTTP 400: Bad Request: chat not found ») ou quel paramètre est mal formé.

## Types {#kinds}

`kinds` répertorie les types de bannissements qui déclenchent une alerte, sous
forme de valeurs `AlertKind` :

| Type            | Quand                                                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `ban_escalated` | Un bannissement temporaire est devenu permanent ([escalade](how-it-works.md#bans)).                                                    |
| `temporary_ban` | Un visiteur soumis à un défi a été banni temporairement ; fréquent sur un site très fréquenté.                                         |
| `manual_ban`    | Un administrateur a banni une adresse (`BanIp`).                                                                                       |
| `honeypot_ban`  | Un client a demandé une [URL leurre](honeypot.md) et a été banni.                                                                      |
| `probe_ban`     | Un client a continué à sonder des [chemins testés par des scanners](scanner-probes.md) et a été banni ; fréquent sur tout site public. |
| `stage_ban`     | Une de [vos propres étapes](extending.md#asking-for-a-ban) a refusé un visiteur et demandé un bannissement.                            |

La valeur par défaut est `ban_escalated` uniquement : les bannissements
permanents, comme dans Shieldon 2.x.

## Comment les alertes sont envoyées {#how-alerts-are-sent}

- **Pendant la requête, sauf si vous les différez.** Les alertes d'un
  bannissement sont envoyées par l'écouteur, pendant que la requête à
  l'origine du bannissement attend. Avec la limitation, un bannissement envoie
  au plus deux messages par canal (le récapitulatif des fenêtres précédentes,
  puis sa propre alerte), de sorte que cette requête attend au pire environ
  2 x canaux x le délai d'expiration. Envoyez plutôt les alertes après la
  réponse ([ci-dessous](#sending-alerts-after-the-response)) pour que les
  visiteurs n'attendent pas du tout.
- **Protection contre la saturation.** Une alerte de chaque type par fenêtre,
  10 minutes par défaut. Les bannissements suivants sont comptés et, une fois
  la fenêtre terminée, un récapitulatif indique leur nombre (« example.com: 37
  more temporary bans during this period »). Le récapitulatif part avec la
  première alerte d'une fenêtre ultérieure, et est abandonné si aucune n'arrive
  dans le délai `lookback` (six fenêtres, une heure par défaut). Pour l'envoyer
  même lorsqu'aucun bannissement ne suit, appelez `alerts.flush()` depuis une
  tâche planifiée au moins une fois par fenêtre, avec des `alerts` construites
  de la même façon que pour les requêtes (le même magasin, `window`, `scope` et `kinds`). Le
  décompte se trouve dans le `CounterStore`, de sorte que tous les processus
  qui le partagent partagent la limite. Les fenêtres suivent l'horloge (10:00,
  10:10, ...), et non le premier bannissement. `SendBanAlerts.unthrottled()`
  envoie chaque alerte.
- **Rien n'est réessayé**, et rien n'est levé dans la requête : un canal qui
  échoue est signalé et les autres continuent.
- **Formulation.** Les messages sont en texte brut, en anglais sauf si vous
  fournissez à `AlertComposer` vos propres `messages` (par clé, voir
  `AlertComposer.MESSAGES` ; les clés manquantes restent en anglais), avec une
  règle `plural` pour les récapitulatifs. `timezone` est le fuseau horaire dans
  lequel les heures sont écrites (UTC par défaut).

## Envoyer les alertes après la réponse {#sending-alerts-after-the-response}

Retenez les événements de bannissement avec `DeferredAlerts` et envoyez leurs
alertes une fois la réponse partie :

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

Créez un bot avec @BotFather, ajoutez-le au groupe ou au canal (ou démarrez une
conversation avec lui), et utilisez l'identifiant numérique de la conversation
(`-100...` pour les groupes et les canaux) ou le `@nom` d'un canal public.
`telegram_api_base` pointe vers votre propre serveur Bot API. Telegram ne peut
pas empêcher un message de notifier, de sorte qu'un `@username` dans le nom de
votre site notifie ce membre ; Discord ne notifie personne.

## Autres canaux {#other-channels}

Un `AlertSender` est une seule méthode, `send(alert)`, qui se résout lorsque
l'alerte est délivrée et est rejetée dans le cas contraire. Donnez le vôtre à
`AlertChannels` par son nom, avec ou sans les canaux intégrés :

```ts
import { AlertChannels, type Alert, type AlertSender } from 'shieldon';

const logChannel: AlertSender = {
  send: async (alert: Alert) => {
    console.log(alert.text());
  },
};

const mine = new AlertChannels({ log: logChannel });
```

Pour tout le reste, chaque bannissement émet un événement que vous pouvez
écouter ; consultez [Événements](how-it-works.md#events) et l'exemple
[fail2ban](fail2ban.md).

## Voir aussi {#see-also}

- [Fonctionnement sur plusieurs serveurs](several-servers.md) : le magasin de
  compteurs partagé.
- [Configuration](configuration.md#run-time-settings) : les types d'alertes
  sous forme de paramètre d'exécution.
