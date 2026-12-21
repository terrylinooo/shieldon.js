# Konfiguration

[Gesamte Dokumentation](README.md)

Shieldon hat keine Konfigurationsdatei: Sie erstellen jede Stufe, jeden
Store und jede Aktion mit ihren Optionen im Code, einmal beim Start.
Diese Seite führt die Optionen jeder Stufe auf, nennt die Einstellungen,
die sich zur Laufzeit ändern lassen, und zeigt, wie Sie diese über Ihre
statische Konfiguration legen. Sie beschreibt die Aktionen zum Sperren,
Freigeben und Zurücksetzen und behandelt die Seiten, die Besucher sehen,
samt ihren Übersetzungen. Die Optionen der Middleware selbst stehen unter
[Die Middleware](middleware.md#options).

## Die Stufen {#the-stages}

Jede Stufe erhält ihre Optionen als Objekt. Jede Option hat einen
Standardwert, sodass `{}` (oder gar nichts) genügt, abgesehen von den
Stores und Resolvern, die eine Stufe benötigt.

| Stufe                | Erstellt mit                                             | Optionen (Standardwerte)                                                                                                                                                                                    |
| -------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IpRule`             | `new IpRule(options)`                                    | `allow`, `deny`: Adressen und CIDR-Bereiche (keine); `denyAll`: jeden ablehnen, der nicht zugelassen ist (`false`).                                                                                         |
| `RuleListRule`       | `new RuleListRule(rules, clock, escalation?)`            | Eine `Escalation`, um die Eskalation zu aktivieren (keine): `attempts` (10), `within` (5), `resetAfter` (1.800).                                                                                            |
| `TrustedBotRule`     | `new TrustedBotRule(resolver, counters, clock, options)` | `bots` (`TrustedBot.defaults()`), `denyImpostors` (`true`), `lookupsPerClient` (10), `lookupsTotal` (100; `null` für kein Limit), `rememberVerified` (3.600), `rememberImpostors` (300), `ipv6Prefix` (64). |
| `HoneypotRule`       | `new HoneypotRule(traps, options)`                       | `banSeconds` (86.400; `null` für dauerhaft), `crawlers` (keine), `banCrossSite` (`false`). Siehe [Honeypot](honeypot.md).                                                                                   |
| `ProbeRule`          | `new ProbeRule(catalogue, options)`                      | `banSeconds` (86.400; `null` für dauerhaft), `banAfter` (3), `banWindow` (600), `crawlers` (keine), `banCrossSite` (`false`), `routes` (keine). Siehe [Scanner-Probes](scanner-probes.md).                  |
| `UserAgentRule`      | `new UserAgentRule(options)`                             | `deny`: Fragmente von User-Agents (keine); `denyEmpty` (`false`).                                                                                                                                           |
| `HeaderRule`         | `new HeaderRule(options)`                                | `deny`: ein Header-Name auf ein oder mehrere Fragmente (keine); `require`: Header, die jede Anfrage senden muss (keine).                                                                                    |
| `RdnsRule`           | `new RdnsRule(resolver, options)`                        | `deny`: Domains (keine); `requireHostname` (`false`); `requireForwardMatch` (`false`).                                                                                                                      |
| `FrequencyFilter`    | `new FrequencyFilter(counters, clock, options)`          | `perSecond`, `perMinute`, `perHour`, `perDay` (jeweils deaktiviert, wenn weggelassen oder `null`); `ipv6Prefix` (64).                                                                                       |
| `CookieFilter`       | `new CookieFilter(counters, clock, options)`             | `name` (`ssjd`), `value` (`1`), `limit` (5), `window` (3.600), `ipv6Prefix` (64). Siehe [Das JavaScript-Cookie](javascript-cookie.md).                                                                      |
| `RefererFilter`      | `new RefererFilter(counters, clock, options)`            | `limit` (10), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                          |
| `MultiSessionFilter` | `new MultiSessionFilter(counters, options)`              | `limit` (5), `window` (3.600), `ipv6Prefix` (64).                                                                                                                                                           |
| `SessionLimitFilter` | `new SessionLimitFilter(counters, options)`              | `limit` (1.000), `period` (300 Sekunden online nach der letzten Anfrage), `ipv6Prefix` (64).                                                                                                                |

Der Resolver von `TrustedBotRule` und `RdnsRule` ist ein
`HostnameResolver`: `new CachedResolver(new SystemResolver(), cache)`
fragt DNS über `node:dns` mit einem Timeout ab und speichert die Antworten
in einem beliebigen `Cache` zwischen. Die `Firewall` nimmt `temporaryBans`
(`new TemporaryBans(rules, clock, 3600)`), `requestedBans`
(`new RequestedBans(rules, clock, { counters })`), `events` und `clock`
entgegen. Eine Option außerhalb des gültigen Bereichs wirft beim Erstellen
der Stufe einen `InvalidArgumentError`, sodass ein Tippfehler schon beim
Start auffällt und nicht erst bei einer Anfrage.

## Laufzeiteinstellungen {#run-time-settings}

Das Admin-Panel des PHP-Pakets ändert einige Optionen ohne Deployment. Das
Panel ist Teil der Laravel-Integration und wurde nicht portiert, wohl aber
das, was es aufruft: die Einstellungen, ihr Schema und die Aktionen.
Bauen Sie darauf Ihre eigene Admin-Oberfläche, Ihr CLI oder Ihre API.

`Settings.resolve(staticConfig, stored, schema)` legt die gespeicherten
Einstellungen (ein `SettingsRepository`) über Ihre statische
Konfiguration, verschachtelt nach Schlüsselsegmenten, und typisiert jeden
Schlüssel, den das Schema kennt: Ein Umgebungs-String wie `"60"` wird zu
`60`, `"false"` zu `false`. Ein Wert, der nicht zu seiner Einstellung
passt, wird mit einem `InvalidSettingError` abgelehnt, der die Einstellung
nennt (`error.key`), statt übersprungen zu werden, sodass ein von Hand
bearbeiteter Store die Firewall nie unbemerkt schwächt.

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

- `SettingsSchema.defaults()` führt die Schlüssel auf, die ein
  Administrator ändern darf (die IP-Listen, die Limits der Filter, die
  Sperren, die Sperren von Honeypot und Scanner-Probes, den Namen des
  CAPTCHA-Treibers, die Seiten, die Aufbewahrungsdauer der Protokolle, die
  Arten der Benachrichtigungen, die Edge-Einrichtung und die Reihenfolge
  der Pipeline). Alles, was eine Klasse, eine Verbindung oder eine Datei
  benennt, bleibt bewusst statisch. Fügen Sie eigene hinzu; siehe
  [Erweitern](extending.md#your-own-settings).
- `UpdateSettings` prüft das gesamte Ergebnis, bevor irgendetwas
  geschrieben wird (ein falsch typisierter Bereich, Eskalationsfenster in
  falscher Reihenfolge), und übergibt es Ihrem `check`-Callback für das,
  was nur Ihre Anwendung beurteilen kann. Wird ein Wert abgelehnt, wird
  nichts geschrieben und nichts gemeldet.
- Die Einstellungen speisen Ihre Stufen: Lesen Sie sie beim Erstellen der
  Stufen
  (`new FrequencyFilter(counters, clock, { perMinute: current.nullableInt('filters.frequency.per_minute') })`)
  und erstellen Sie die Pipeline neu, wenn `SettingsUpdated` meldet, dass
  sie sich geändert haben.
- **Zugangsdaten.** Die Secrets der Edge-Anbieter
  (`edge.providers.cloudflare.api_token`, ...) dürfen gespeichert werden,
  versiegelt durch eine `SecretBox`, die Sie `UpdateSettings` als
  `secrets` übergeben; ohne sie werden sie abgelehnt.
  `await settings.secret(key, box)` öffnet eines davon zu einem `Secret`.
  Eine `SecretBox` besteht aus zwei Methoden, `seal()` und `open()`, zum
  Beispiel AES-256-GCM mit `node:crypto` und einem Schlüssel aus Ihrem
  Secret-Manager; ein `open()`, das einen Wert nicht authentifizieren kann,
  wirft `UnreadableSecretError.sealedElsewhere()`, dessen Meldung die
  Einstellung nennt, niemals den Wert.

## Aktionen {#actions}

Jede Aktion ist eine Klasse mit einer `run()`-Methode, die die Stores
erhält und optional einen `EventDispatcher`, der erfährt, was sie getan
hat:

| Aktion             | Was sie tut                                                                                                    | Event             |
| ------------------ | -------------------------------------------------------------------------------------------------------------- | ----------------- |
| `BanIp`            | Sperrt eine Adresse, für `seconds` oder dauerhaft. Ein CAPTCHA kann sie nicht aufheben. Ersetzt eine Freigabe. | `IpBanned`        |
| `UnbanIp`          | Hebt die Sperre einer Adresse auf, temporär oder dauerhaft; lässt eine Freigabe unberührt.                     | `IpUnbanned`      |
| `AllowIp`          | Gibt eine Adresse frei, für `seconds` oder dauerhaft: Sie überspringt jede Stufe nach `RuleListRule`.          | `IpAllowed`       |
| `RevokeAllow`      | Nimmt die Freigabe einer Adresse zurück; lässt eine Sperre unberührt.                                          | `AllowRevoked`    |
| `ResetCounters`    | Setzt die Filterzähler einer Adresse zurück, wie es ein gelöstes CAPTCHA tut.                                  | `CountersReset`   |
| `PruneExpired`     | Löscht abgelaufene Regeln und Protokolle, die älter als die Aufbewahrungsdauer sind. Ein geplanter Job.        | `ExpiredPruned`   |
| `ResolveChallenge` | Prüft die Antwort eines herausgeforderten Besuchers (die Middleware ruft sie auf).                             | `CaptchaPassed`   |
| `UpdateSettings`   | Speichert Laufzeiteinstellungen, geprüft gegen das Schema.                                                     | `SettingsUpdated` |
| `ArrangePipeline`  | Speichert eine neue Reihenfolge der Stufen; abgelehnt, wenn `OrderJudge` einen Fehler findet.                  | `SettingsUpdated` |
| `KeepOffEdge`      | Fügt Adressen der Einstellung `edge.never_block` hinzu, sodass die nächste Edge-Synchronisation sie entfernt.  | `SettingsUpdated` |
| `SyncEdge`         | Überträgt die dauerhaften Sperren an die Edge-Firewalls und protokolliert den Lauf.                            | `EdgeSynced`      |

```ts
import { BanIp, ResetCounters, UnbanIp } from 'shieldon';

const banned = await new BanIp(rules, clock, events).run('203.0.113.9', 86400); // a day
await new UnbanIp(rules, events).run('203.0.113.9');
await new ResetCounters(pipeline, events).run('203.0.113.9');
```

Eine Adresse wird in jeder Schreibweise akzeptiert und in kanonischer Form
gespeichert (`2001:DB8::1` als `2001:db8::1`); eine ungültige Adresse oder
eine Dauer außerhalb von einer Sekunde bis hundert Jahren wird mit
`InvalidArgumentError` abgewiesen.

## Seiten und Übersetzungen {#pages-and-translations}

Die Challenge-, Ablehnungs- und Warteseiten sind schlichtes HTML, das die
Middleware erzeugt, standardmäßig auf Englisch. Übersetzen Sie sie mit den
Optionen der Middleware:

- `locale`: die Sprache der Seiten und des CAPTCHAs (ein Wert oder
  `(req, res) => value` pro Anfrage), eingesetzt in `<html lang>`. Eine von
  rechts nach links geschriebene Sprache (Arabisch, Hebräisch, Persisch,
  ...) setzt zusätzlich `dir="rtl"`.
- `texts`: die Texte der Seiten, mit Schlüsseln wie in `PAGE_TEXTS`
  (`challenge.heading`, `rejection.message`, `queue.position`, ...); ein
  Schlüssel, den Sie weglassen, behält seinen englischen Text.
- `captchaTexts`: die Texte der CAPTCHA-Treiber (`image.label`,
  `pow.working`, `slider.hint`, ...; siehe `FormOptions`).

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

`contactUrl` fügt einen Link für Personen hinzu, die irrtümlich blockiert
wurden: eine `http(s)`- oder `mailto`-URL oder ein Pfad. `showReason: true`
fügt den Seiten und dem JSON den Begründungscode hinzu, etwa
`minutely_limit`; siehe [Entscheidungen](how-it-works.md#verdicts). Für
eigene Seiten rufen Sie die `Firewall` selbst auf und beantworten ihre
Entscheidung; siehe
[Die Middleware](middleware.md#answering-the-verdict-yourself).

## Siehe auch {#see-also}

- [Installation](installation.md).
- [Die Middleware](middleware.md): die Optionen der Middleware.
- [Erweitern](extending.md#your-own-settings): eigene Einstellungen.
