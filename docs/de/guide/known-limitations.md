# Bekannte Einschränkungen

[Gesamte Dokumentation](README.md)

Was Shieldon for JavaScript nicht tut oder nur mit einem Kompromiss
umsetzt, den Sie kennen sollten, bevor Sie sich darauf verlassen.

- **Sperren gelten pro Adresse, Zählungen pro Netz.** Temporäre Sperren
  und Eskalation beziehen sich auf die einzelne IP-Adresse, während die
  Filter IPv6-Clients pro `/64` (`ipv6Prefix`) zählen. Ein Client, der
  Adressen innerhalb seines `/64`-Netzes rotiert, löst die Filter sofort
  wieder aus, da der Zähler geteilt wird, aber jede neue Adresse erhält
  eine eigene Sperre.
- **Die Firewall arbeitet nach dem Fail-Closed-Prinzip.** Ist ein Store
  nicht erreichbar, schlagen Anfragen durch die Middleware fehl (500 oder
  `next(error)`), statt ungeprüft durchgelassen zu werden.
- **`node:sqlite` arbeitet synchron.** Während eine Anweisung auf die
  Sperre eines anderen Prozesses wartet, wartet die gesamte Event-Loop mit
  ihr; siehe [Speicher](storage.md). Verwenden Sie für mehrere Prozesse
  MySQL oder PostgreSQL.
- **DNS-Abfragen warten auf den Resolver.** Die Regeln für
  vertrauenswürdige Crawler und rDNS warten auf eine Antwort (bis zum
  `timeout` von `SystemResolver`, standardmäßig 2 Sekunden pro Versuch),
  bevor die Anfrage weiterläuft. Die Lookup-Budgets und `CachedResolver`
  begrenzen das; halten Sie das Timeout kurz oder betreiben Sie einen
  lokalen Caching-Resolver.
- **Kein Admin-Panel, keine REST-API und kein MCP-Server.** Diese gehören
  zur Laravel-Integration des PHP-Pakets, die nicht portiert wird. Die
  Aktionen, Einstellungen, die Reihenfolgeprüfung und die Komponenten, die
  sie verwenden, sind dagegen portiert: siehe
  [Konfiguration](configuration.md) und
  [Regelkomponenten](rule-components.md).
- **Komponenten** können weder den Query-String noch den Request-Body
  lesen (ein `Visitor` hält keines von beiden).
- **Die Seiten sind eingebaut.** Die Seiten der Middleware sind schlichtes
  HTML mit übersetzbaren Texten. Für eigene Seiten rufen Sie die
  `Firewall` direkt auf und beantworten die Entscheidung selbst; siehe
  [Die Middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon verändert niemals die eigene Firewall des Servers.** Node.js
  darf nicht als root laufen, daher bleiben nftables und iptables bewusst
  unberührt. Um gesperrte Clients zu verwerfen, bevor Node.js läuft,
  verwenden Sie die [Edge-Firewalls](edge-firewalls.md) oder
  [fail2ban](fail2ban.md) auf einem einzelnen, direkt erreichbaren
  Server.

## Siehe auch {#see-also}

- [PORTING.md](../../../PORTING.md): jede beabsichtigte Abweichung von PHP.
- [CHANGELOG.md](../../../CHANGELOG.md).
