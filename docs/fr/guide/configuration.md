# Configuration

[Toute la documentation](README.md)

Shieldon n'a pas de fichier de configuration : vous construisez chaque
étape, chaque magasin et chaque action avec ses options, dans le code, une
seule fois au démarrage. Cette page liste les options de chaque étape,
indique quels paramètres peuvent changer à l'exécution et comment les
superposer à votre configuration statique, décrit les actions qui
bannissent, autorisent et réinitialisent, et présente les pages affichées
aux visiteurs ainsi que leurs traductions. Les options propres au
middleware se trouvent dans [Le middleware](middleware.md#options).

## Les étapes {#the-stages}

Chaque étape reçoit ses options sous forme d'objet. Chaque option a une
valeur par défaut, donc `{}` (ou rien du tout) fonctionne, hormis les
magasins et résolveurs dont une étape a besoin.

| Étape                | Construite avec                                          | Options (valeurs par défaut)                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny` : adresses et plages CIDR (aucune) ; `denyAll` : refuser toute personne non autorisée (`false`).                                                                                                 |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Une `Escalation` pour activer l'escalade (aucune) : `attempts` (10), `within` (5), `resetAfter` (1 800).                                                                                                         |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100 ; `null` pour aucune limite), `rememberVerified` (3 600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86 400 ; `null` pour un bannissement définitif), `crawlers` (aucun), `banCrossSite` (`false`). Voir [Pot de miel](honeypot.md).                                                                    |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86 400 ; `null` pour un bannissement définitif), `banAfter` (3), `banWindow` (600), `crawlers` (aucun), `banCrossSite` (`false`), `routes` (aucune). Voir [Sondes de scanners](scanner-probes.md). |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny` : fragments d'agents utilisateurs (aucun) ; `denyEmpty` (`false`).                                                                                                                                        |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny` : un nom d'en-tête associé à un ou plusieurs fragments (aucun) ; `require` : en-têtes que toute requête doit envoyer (aucun).                                                                             |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny` : domaines (aucun) ; `requireHostname` (`false`) ; `requireForwardMatch` (`false`).                                                                                                                       |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (chacune désactivée si omise ou `null`) ; `ipv6Prefix` (64).                                                                                                       |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3 600), `ipv6Prefix` (64). Voir [Le cookie JavaScript](javascript-cookie.md).                                                                             |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3 600), `ipv6Prefix` (64).                                                                                                                                                               |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3 600), `ipv6Prefix` (64).                                                                                                                                                                |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1 000), `period` (300 secondes en ligne après la dernière requête), `ipv6Prefix` (64).                                                                                                                  |

Le résolveur de `TrustedBotRule` et de `RdnsRule` est un
`HostnameResolver` : `new CachedResolver(new SystemResolver(), cache)`
interroge le DNS via `node:dns` avec un délai d'expiration et met les
réponses en cache dans n'importe quel `Cache`. Le `Firewall` reçoit
`temporaryBans` (`new TemporaryBans(rules, clock, 3600)`), `requestedBans`
(`new RequestedBans(rules, clock, { counters })`), `events` et `clock`. Une
option hors limites lève une `InvalidArgumentError` lors de la
construction de l'étape, de sorte qu'une faute de frappe échoue au
démarrage plutôt que lors d'une requête.

## Paramètres d'exécution {#run-time-settings}

Le panneau d'administration du paquet PHP modifie certaines options sans
déploiement. Le panneau fait partie de l'intégration Laravel et n'est pas
porté, mais ce qu'il appelle l'est : les paramètres, leur schéma et les
actions. Construisez votre propre écran d'administration, CLI ou API
par-dessus.

`Settings.resolve(staticConfig, stored, schema)` superpose les paramètres
stockés (un `SettingsRepository`) à votre configuration statique,
imbriqués par segment de clé, et type chaque clé que le schéma connaît :
une chaîne d'environnement comme `"60"` devient `60`, `"false"` devient
`false`. Une valeur qui ne convient pas à son paramètre est refusée avec
une `InvalidSettingError` qui nomme le paramètre (`error.key`), plutôt
qu'ignorée, de sorte qu'un magasin modifié à la main n'affaiblit jamais le
pare-feu en silence.

```ts
import { InMemorySettingsRepository, Settings, SettingsSchema, UpdateSettings } from 'shieldon';

const staticConfig = {
  filters: { frequency: { per_second: process.env['SHIELDON_PER_SECOND'] ?? 5, per_minute: 60 } },
  bans: { escalation: { within: 5, reset_after: 1800 } },
};

const store = new InMemorySettingsRepository(); // or SqlSettingsRepository
const schema = SettingsSchema.defaults();

const update = new UpdateSettings(store, schema, { static: staticConfig, events });

// Stored, typed, checked, announced; returns the settings now in force.
const settings = await update.run({ 'filters.frequency.per_minute': '30' });
settings.nullableInt('filters.frequency.per_minute'); // 30

// Forget a key: the static value applies again.
await update.run({}, ['filters.frequency.per_minute']);

// On each request (or cached until SettingsUpdated):
const current = Settings.resolve(staticConfig, await store.all(), schema);
```

- `SettingsSchema.defaults()` liste les clés qu'un administrateur peut
  modifier (les listes IP, les limites des filtres, les bannissements, les
  bannissements du pot de miel et des sondes, le nom du pilote CAPTCHA, les
  pages, la durée de conservation des journaux, les types d'alertes, la
  configuration de la périphérie et l'ordre du pipeline). Tout ce qui
  désigne une classe, une connexion ou un fichier reste statique,
  délibérément. Ajoutez les vôtres ; voir
  [Extension](extending.md#your-own-settings).
- `UpdateSettings` vérifie le résultat complet avant toute écriture (une
  plage mal typée, des fenêtres d'escalade inversées) et le transmet à
  votre fonction de rappel `check` pour ce que seule votre application peut
  juger. Rien n'est écrit ni annoncé lorsqu'une valeur est refusée.
- Les paramètres alimentent vos étapes : lisez-les lorsque vous
  construisez les étapes
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`),
  et reconstruisez le pipeline lorsque `SettingsUpdated` signale qu'ils ont
  changé.
- **Identifiants.** Les secrets des fournisseurs de périphérie
  (`edge.providers.cloudflare.api_token`, ...) peuvent être stockés,
  scellés par une `SecretBox` que vous passez à `UpdateSettings` sous le nom
  `secrets` ; sans elle, ils sont refusés.
  `await settings.secret(key, box)` en ouvre un sous forme de `Secret`. Une
  `SecretBox` se compose de deux méthodes, `seal()` et `open()`, par
  exemple AES-256-GCM avec `node:crypto` et une clé issue de votre
  gestionnaire de secrets ; un `open()` qui ne peut pas authentifier une
  valeur lève `UnreadableSecretError.sealedElsewhere()`, dont le message
  nomme le paramètre, jamais la valeur.

## Actions {#actions}

Chaque action est une classe dotée d'une seule méthode `run()`, qui reçoit
les magasins et, optionnellement, un `EventDispatcher` informé de ce
qu'elle a fait :

| Action             | Ce qu'elle fait                                                                                                         | Événement         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Bannit une adresse, pendant `seconds` ou définitivement. Un CAPTCHA ne peut pas le lever. Remplace une autorisation.    | `IpBanned`        |
| `UnbanIp`          | Lève le bannissement d'une adresse, temporaire ou permanent ; laisse une autorisation intacte.                          | `IpUnbanned`      |
| `AllowIp`          | Autorise une adresse, pendant `seconds` ou définitivement : elle contourne toutes les étapes après `RuleListRule`.      | `IpAllowed`       |
| `RevokeAllow`      | Retire l'autorisation d'une adresse ; laisse un bannissement intact.                                                    | `AllowRevoked`    |
| `ResetCounters`    | Remet à zéro les compteurs des filtres d'une adresse, comme le fait un CAPTCHA résolu.                                  | `CountersReset`   |
| `PruneExpired`     | Supprime les règles expirées et les journaux plus anciens que la durée de conservation. Une tâche planifiée.            | `ExpiredPruned`   |
| `ResolveChallenge` | Vérifie la réponse d'un visiteur soumis à un défi (le middleware l'appelle).                                            | `CaptchaPassed`   |
| `UpdateSettings`   | Stocke les paramètres d'exécution, vérifiés par rapport au schéma.                                                      | `SettingsUpdated` |
| `ArrangePipeline`  | Stocke un nouvel ordre des étapes, refusé lorsque `OrderJudge` trouve une erreur.                                       | `SettingsUpdated` |
| `KeepOffEdge`      | Ajoute des adresses au paramètre `edge.never_block`, afin que la prochaine synchronisation de la périphérie les retire. | `SettingsUpdated` |
| `SyncEdge`         | Pousse les bannissements permanents vers les pare-feu en périphérie et enregistre l'exécution.                          | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Une adresse est acceptée quelle que soit son écriture et stockée sous forme
canonique (`2001:DB8::1` devient `2001:db8::1`) ; une adresse invalide, ou
une durée hors de l'intervalle d'une seconde à cent ans, est rejetée avec
une `InvalidArgumentError`.

## Pages et traductions {#pages-and-translations}

Les pages de défi, de refus et de file d'attente sont du HTML simple
construit par le middleware, en anglais par défaut. Traduisez-les avec les
options du middleware :

- `locale` : la langue des pages et du CAPTCHA (une valeur, ou
  `(req, res) => value` par requête), placée dans `<html lang>`. Une
  langue qui s'écrit de droite à gauche (arabe, hébreu, persan, ...)
  définit également `dir="rtl"`.
- `texts` : les textes des pages, avec les clés de `PAGE_TEXTS`
  (`challenge.heading`, `rejection.message`, `queue.position`, ...) ; une
  clé que vous omettez conserve son texte anglais.
- `captchaTexts` : les textes des pilotes CAPTCHA (`image.label`,
  `pow.working`, `slider.hint`, ... ; voir `FormOptions`).

```ts
import { shieldonMiddleware, type PageTexts } from 'shieldon';

const zhTw: PageTexts = {
  'rejection.title': '拒絕存取',
  'rejection.heading': '拒絕存取',
  'rejection.message': '您的請求已被本站的安全規則封鎖。',
};

const middleware = shieldonMiddleware({
  firewall,
  locale: (req) => (req.headers['accept-language']?.startsWith('zh') ? 'zh-TW' : 'en'),
  texts: (req) => (req.headers['accept-language']?.startsWith('zh') ? zhTw : {}),
});
```

`contactUrl` ajoute un lien pour les personnes bloquées par erreur : une
URL `http(s)` ou `mailto`, ou un chemin. `showReason: true` ajoute le code
de raison, comme `minutely_limit`, aux pages et au JSON ; voir
[Verdicts](how-it-works.md#verdicts). Pour des pages qui vous sont
propres, appelez vous-même le `Firewall` et répondez à son verdict ; voir
[Le middleware](middleware.md#answering-the-verdict-yourself).

## Voir aussi {#see-also}

- [Installation](installation.md).
- [Le middleware](middleware.md) : les options du middleware.
- [Extension](extending.md#your-own-settings) : vos propres paramètres.
