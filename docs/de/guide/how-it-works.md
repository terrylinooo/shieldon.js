# Funktionsweise

[Gesamte Dokumentation](README.md)

Diese Seite erklärt, was Shieldon mit einer Anfrage macht: die verwendeten
Begriffe, die Schutzebenen, die Inspektions-Pipeline, die jede Anfrage
durchläuft, die möglichen Entscheidungen, die Regeln und Filter, die zu
diesen Entscheidungen führen, sowie die daraus folgenden Sperren. Die von
hier verlinkten Seiten behandeln jeden Baustein im Detail.

## Begriffe {#terms}

| Begriff                             | Bedeutung                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stufe                               | Ein Schritt in der Inspektions-Pipeline: eine Regel oder ein Filter.                                                                                                                                                                                                                                                   |
| Regel                               | Eine Stufe, die anhand der Merkmale der Anfrage entscheidet (Adresse, User-Agent, Header, Pfad).                                                                                                                                                                                                                       |
| Filter                              | Eine Stufe, die anhand des Verhaltens des Clients über die Zeit entscheidet (seine Zähler).                                                                                                                                                                                                                            |
| Komponente                          | Eine aus Daten statt aus Code erstellte Stufe; siehe [Regelkomponenten](rule-components.md).                                                                                                                                                                                                                           |
| Entscheidung                        | Das Ergebnis einer Stufe: allow, deny, challenge oder queue.                                                                                                                                                                                                                                                           |
| Blockiert                           | Eine Anfrage, die eine andere Entscheidung als allow erhalten hat.                                                                                                                                                                                                                                                     |
| Vertrauenswürdiger Crawler          | Ein Suchmaschinen-Crawler (Google, Bing und andere), der per DNS verifiziert wurde.                                                                                                                                                                                                                                    |
| Temporäre Sperre                    | Eine Sperre, die beginnt, wenn eine Stufe (meist ein Filter) einen Besucher herausfordert; sie endet nach einer gewissen Zeit oder sobald der Besucher das CAPTCHA löst.                                                                                                                                               |
| Dauerhafte Sperre                   | Eine Sperre, die nie von selbst endet und die kein CAPTCHA aufheben kann: eine eskalierte Sperre, eine manuelle Sperre ohne Ablaufzeit oder eine von einer Stufe angeforderte Sperre ohne Ablaufzeit. Diese sowie manuelle Sperren mit Ablaufzeit können an die [Edge-Firewalls](edge-firewalls.md) übertragen werden. |
| Manuelle Sperre                     | Eine von einem Administrator angelegte Sperre (`BanIp`), mit oder ohne Ablaufzeit. Ein CAPTCHA kann sie nicht aufheben.                                                                                                                                                                                                |
| Von einer Stufe angeforderte Sperre | Eine Sperre, die eine Stufe beim Ablehnen anfordert, etwa der Honeypot: standardmäßig für einen Tag oder ohne Ablaufzeit.                                                                                                                                                                                              |

## Schutzebenen {#layers}

![Die Schutzebenen von Shieldon: Anfragen passieren zunächst die Edge-Sperrliste (Cloudflare, AWS WAF, Google Cloud Armor, Azure WAF), die gesperrte Clients verwirft, danach eine optionale Server-Ebene mit fail2ban und schließlich die Firewall-Middleware und Inspektions-Pipeline Ihrer JavaScript-/TypeScript-Anwendung (Node.js) mit den Ergebnissen allow, deny 403, challenge CAPTCHA oder queue 503; ablaufende Sperren bleiben in der Anwendung, während dauerhafte Sperren (durch Eskalation, standardmäßig deaktiviert) und manuelle Sperren an den Edge übertragen und für fail2ban in ein Protokoll geschrieben werden.](../../images/layers.svg)

Shieldon verteidigt in mehreren Ebenen. Von außen nach innen trifft eine
Anfrage auf:

- **Edge.** Cloudflare, AWS WAF, Google Cloud Armor oder Azure WAF vor dem
  Server. Dauerhafte Sperren können dorthin übertragen werden, sodass ein
  gesperrter Client verworfen wird, bevor er den Server irgendetwas
  kostet. Hinter einem Edge liest Shieldon die echte Adresse des Clients
  aus dem Header des Edge. Siehe [Edge-Firewalls](edge-firewalls.md).
- **Server** (optional). fail2ban zwischen Edge und Anwendung. Shieldon
  verändert niemals die Firewall des Servers selbst, aber ein paar eigene
  Zeilen können jede dauerhafte Sperre in ein Protokoll schreiben, das
  fail2ban einliest, sodass die Server-Firewall den Client verwirft, bevor
  Node.js überhaupt läuft. Das eignet sich für einen einzelnen Server, den
  Besucher direkt erreichen; hinter einem Edge sieht der Server nur die
  Adresse des Edge. Siehe [fail2ban](fail2ban.md).
- **Anwendung.** Shieldon läuft vor Ihrem Code. Seine Regeln entscheiden
  anhand der Merkmale einer Anfrage, seine Filter anhand des Verhaltens
  des Clients; ein verdächtiger Client erhält ein CAPTCHA und eine
  temporäre Sperre, und wer weitermacht, kann dauerhaft gesperrt werden.

## Die Inspektions-Pipeline {#the-inspection-pipeline}

![Wie eine Anfrage die Inspektions-Pipeline durchläuft: Die Stufen laufen der Reihe nach, zuerst die IP-Regel und die gespeicherten Regeln, dann die vertrauenswürdigen Crawler, der Honeypot, die Scanner-Probes und die übrigen Regeln, danach die Filter; die erste Stufe, die eine Entscheidung zurückgibt, bestimmt das Ergebnis; allow lässt die Anfrage zur Anwendung durch, deny antwortet mit 403, challenge zeigt ein CAPTCHA und startet eine temporäre Sperre, queue antwortet mit 503; eine Anfrage, über die keine Stufe entscheidet, wird durchgelassen.](../../images/pipeline.svg)

Jede Anfrage wird zu einem `Visitor` (IP, User-Agent, Header, Session,
Methode, Pfad), erstellt von einer `VisitorFactory`. Die `Firewall` führt
ihn durch die `InspectionPipeline`: die Stufen, die Sie ihr übergeben, in
dieser Reihenfolge. Die erste Stufe, die eine Entscheidung zurückgibt,
gibt den Ausschlag; ein Besucher, der alle Stufen passiert, wird
durchgelassen.

Die Reihenfolge, die Shieldon mitliefert (`BuiltinStages.CLASSES`, die
Reihenfolge der Standardkonfiguration des PHP-Pakets):

| Stufe                | Entscheidungsgrundlage                                                                  |
| -------------------- | --------------------------------------------------------------------------------------- |
| `IpRule`             | Die IP-Zulassungs- und Ablehnungslisten.                                                |
| `RuleListRule`       | Die im Regel-Store gespeicherten Freigaben und Sperren.                                 |
| `TrustedBotRule`     | Vertrauenswürdige Crawler: Suchmaschinen, per DNS verifiziert.                          |
| `HoneypotRule`       | Eine Anfrage an eine [Köder-URL](honeypot.md).                                          |
| `ProbeRule`          | Ein Pfad, den [Schwachstellen-Scanner](scanner-probes.md) ausprobieren.                 |
| `UserAgentRule`      | Der User-Agent.                                                                         |
| `HeaderRule`         | Die Header der Anfrage.                                                                 |
| `RdnsRule`           | Der Reverse-DNS-Name des Clients.                                                       |
| `FrequencyFilter`    | Wie viele Anfragen der Client gesendet hat.                                             |
| `CookieFilter`       | Ob der Client das Skript des [JavaScript-Cookies](javascript-cookie.md) ausgeführt hat. |
| `RefererFilter`      | Anfragen ohne `Referer`.                                                                |
| `MultiSessionFilter` | Sessions pro Client.                                                                    |
| `SessionLimitFilter` | Gleichzeitig online befindliche Besucher.                                               |

Nehmen Sie nur die Stufen auf, die Sie wollen: Eine weggelassene Stufe
kostet nichts. Belassen Sie die Regeln vor den Filtern: Eine zugelassene IP
oder ein vertrauenswürdiger Crawler überspringt jede Stufe nach seiner
Regel. `OrderJudge` prüft eine Reihenfolge und sagt, was daran falsch ist
(ein Filter oberhalb der Zulassungsliste, die gespeicherten Regeln
weggelassen, obwohl temporäre Sperren aktiv sind, ...); siehe
[Regelkomponenten](rule-components.md#the-order-check). Eine Anfrage, über
die keine Stufe entscheidet, erhält `Verdict.undecided()`, was einem allow
entspricht: Prüfen Sie eine Entscheidung mit `isAllowed()` oder über ihre
`action`, niemals durch einen Vergleich mit `Verdict.allow()`.

## Entscheidungen {#verdicts}

| Entscheidung | Was der Besucher von der Middleware erhält                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| allow        | Ihre Anwendung.                                                                                                                                                                          |
| deny         | Eine 403-Ablehnungsseite.                                                                                                                                                                |
| challenge    | Eine 403-Seite mit einem [CAPTCHA](captcha.md). Wer es löst, hebt seine temporäre Sperre auf, setzt seine Zähler zurück und wird zu der ursprünglich angeforderten Seite zurückgeleitet. |
| queue        | Eine 503-Seite mit dem Hinweis, dass die Website ausgelastet ist (das Online-Limit).                                                                                                     |

Clients, die JSON anfordern (ihr erster `Accept`-Typ ist JSON), erhalten
stattdessen `{"message", "action"}`, mit `retry_after` und einem
`Retry-After`-Header, wenn die Blockierung endet, oder einer
Warteschlangen-`position`. `Retry-After` wird bewusst auch mit den
403-Seiten gesendet: Eine temporäre Sperre endet, und dies ist der Header,
den Clients ohnehin für „später wiederkommen“ auswerten.

Interne Begründungscodes (etwa `minutely_limit`) werden nie angezeigt, es
sei denn, Sie übergeben der Middleware `showReason: true`: nützlich für den
Support, verrät einem Scraper aber, welches Limit er erreicht hat. Die
Details der Entscheidung werden nie angezeigt. Die Texte der Seiten lassen
sich übersetzen; siehe
[Konfiguration](configuration.md#pages-and-translations).

## Regeln {#rules}

**Regeln** entscheiden anhand der Merkmale der Anfrage:

- `IpRule`: IPv4- und IPv6-Adressen sowie CIDR-Bereiche. Die
  Zulassungsliste hat Vorrang; `denyAll` lehnt jeden ab, der nicht
  zugelassen ist.
- `RuleListRule`: die Freigaben und Sperren im Regel-Store (manuelle
  Freigaben und Sperren, temporäre Sperren, die von Stufen angeforderten
  Sperren) sowie die Eskalation.
- `TrustedBotRule`: Google, Bing, Yahoo, Yandex, Facebook und Twitter
  sowie jeder Crawler, den Sie hinzufügen, verifiziert per Reverse- und
  Forward-DNS. Ein vertrauenswürdiger Crawler wird durchgelassen;
  Hochstapler, die seinen User-Agent verwenden, werden abgelehnt. Jedes
  Ergebnis wird pro Adresse gemerkt, und neue Adressen werden innerhalb
  eines Lookup-Budgets pro Client und insgesamt verifiziert
  (`lookupsPerClient`, `lookupsTotal`), sodass eine Flut gefälschter
  Crawler den Resolver nicht dauerhaft beschäftigen kann.
- `HoneypotRule`: sperrt einen Client, der eine Köder-URL anfordert; siehe
  [Honeypot](honeypot.md).
- `ProbeRule`: lehnt die Pfade ab, die Schwachstellen-Scanner
  ausprobieren, etwa `/.env` oder `/wp-login.php`, und sperrt einen
  Client, der es weiter versucht; siehe
  [Scanner-Probes](scanner-probes.md).
- `UserAgentRule`: abzulehnende Fragmente von User-Agents und optional ein
  leerer User-Agent.
- `HeaderRule`: abzulehnende Header-Werte sowie Header, die jeder Browser
  sendet und die eine Anfrage enthalten muss.
- `RdnsRule`: lehnt Hostnamen unter den von Ihnen aufgeführten Domains ab
  und optional Clients ohne Hostnamen oder solche, deren Hostname nicht
  zurück auflöst. Sie fragt bei jeder Anfrage DNS ab (pro Adresse
  zwischengespeichert), ohne Lookup-Budget; verwenden Sie sie daher nur
  hinter etwas, das dies begrenzt, etwa einem CDN oder einem Rate Limit
  am Proxy.

[Konfiguration](configuration.md#the-stages) führt die Optionen jeder
Stufe auf.

## Filter {#filters}

**Filter** zählen im `CounterStore`, was jeder Client tut, und fordern
einen Client heraus, der ein Limit überschreitet:

- `FrequencyFilter`: Anfragen pro Sekunde, Minute, Stunde und Tag; jedes
  Limit, das Sie weglassen (oder auf `null` setzen), ist deaktiviert. Die
  Standardwerte des PHP-Pakets sind 5, 60, 1.000 und 5.000.
- `CookieFilter`: ein per JavaScript gesetztes Cookie; siehe
  [Das JavaScript-Cookie](javascript-cookie.md).
- `RefererFilter`: Anfragen ohne `Referer`.
- `MultiSessionFilter`: unterschiedliche Sessions pro Client. Er benötigt
  die Option `sessionId` der Middleware.
- `SessionLimitFilter`: gleichzeitig online befindliche Besucher. Statt
  einer Challenge kommt ein Besucher über dem Limit in die
  Warteschlange (ein 503). Besucher werden nach Session gezählt, sodass ein
  Bot, der sein Session-Cookie verwirft, pro Anfrage einen neuen Platz
  belegt: Lassen Sie den Frequenzfilter davor.

Ein Client ist eine IPv4-Adresse oder ein IPv6-`/64` (`ipv6Prefix`). Jeder
Prozess, der Anfragen bedient, muss den Zähler-Store teilen; siehe
[Betrieb auf mehreren Servern](several-servers.md).

## Sperren {#bans}

- **Temporäre Sperren.** Wird der `Firewall` ein `TemporaryBans`
  übergeben, wird ein Besucher, den eine Stufe herausfordert, für dessen
  `seconds` (3.600, eine Stunde) gesperrt und sieht bei jeder Anfrage das
  CAPTCHA, bis er es löst oder die Sperre endet. Ohne `TemporaryBans` hält
  die Challenge nur so lange an wie das Zeitfenster, das sie
  ausgelöst hat.
- **Eskalation** (standardmäßig deaktiviert). `RuleListRule` mit einer
  `Escalation` sperrt einen gesperrten Besucher dauerhaft, der weiter in
  schneller Folge Anfragen sendet: `attempts` (10) Anfragen, jede höchstens
  `within` (5) Sekunden nach der vorigen; eine Pause länger als
  `resetAfter` (1.800) Sekunden startet die Zählung neu. Das kostet pro
  Anfrage eines gesperrten Besuchers einen Schreibvorgang im Regel-Store.
  Aktivieren Sie sie mit Bedacht: Eine dauerhafte Sperre läuft nie ab, und
  auch Menschen lösen sie aus (jemand, der die Challenge-Seite neu lädt,
  eine Single-Page-App, die pro Ansicht mehrere Anfragen abschickt, viele
  Nutzer hinter einer gemeinsamen IP, Crawler sozialer Netzwerke, die einen
  Link mehrmals abrufen).
- **Manuelle Sperren** werden mit `BanIp` angelegt; siehe
  [Konfiguration](configuration.md#actions). Ein CAPTCHA kann sie nicht
  aufheben.
- **Von einer Stufe angeforderte Sperren.** Der [Honeypot](honeypot.md)
  und die [Scanner-Probes](scanner-probes.md) bitten die `Firewall`, den
  Client zu sperren, standardmäßig für einen Tag; übergeben Sie ihr ein
  `RequestedBans`, um sie zu speichern. Auch eine
  [eigene Stufe](extending.md#asking-for-a-ban) kann das anfordern.

Sperren werden von `RuleListRule` gelesen: Ohne sie werden temporäre
Sperren zwar gespeichert, aber nichts wirkt auf sie. Dauerhafte Sperren
können an die [Edge-Firewalls](edge-firewalls.md) und an
[fail2ban](fail2ban.md) übertragen werden.

## Events {#events}

Übergeben Sie der `Firewall` und den Aktionen einen `EventDispatcher`, um
zu erfahren, was sie tun: `IpBanned`, `BanEscalated` und `VisitorBlocked`
von der Firewall, `CaptchaPassed` von `ResolveChallenge` sowie die
Events der [Aktionen](configuration.md#actions). Die
[Benachrichtigungen](alerts.md) hören auf diese Events, ebenso das
[fail2ban](fail2ban.md)-Protokoll.

## Siehe auch {#see-also}

- [Regelkomponenten](rule-components.md): die Reihenfolgeprüfung und aus
  Daten erstellte Stufen.
- [Konfiguration](configuration.md): jede Option der Regeln, Filter und
  Sperren.
- [Bekannte Einschränkungen](known-limitations.md).
