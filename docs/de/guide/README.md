# Dokumentation zu Shieldon for JavaScript

Die Leitfäden zum Installieren, Konfigurieren und Betreiben von Shieldon for
JavaScript / TypeScript (Node.js), der Portierung der Web Application
Firewall Shieldon 3.x Core. Beginnen Sie mit [Installation](installation.md)
und [Funktionsweise](how-it-works.md); die übrigen Leitfäden können in
beliebiger Reihenfolge gelesen werden. Die Startseite des Projekts ist das
[README](../../../readmes/README.de.md).

Die folgenden Leitfäden richten sich an alle, die Shieldon installieren und
betreiben. Leitfäden mit mehr als 400 Zeilen beginnen mit einer Übersicht
ihrer Abschnitte.

## Erste Schritte {#getting-started}

| Dokument                          | Inhalt                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Installation](installation.md)   | Anforderungen, das Paket, die Tabellen, die Middleware, die Client-Adresse hinter einem CDN oder Load Balancer, die geplanten Aufgaben, die Aktualisierung von Shieldon. |
| [Funktionsweise](how-it-works.md) | Begriffe, Schutzebenen, Inspektions-Pipeline, Entscheidungen, Regeln, Filter, Sperren und Events.                                                                        |
| [Konfiguration](configuration.md) | Die Optionen jeder Stufe, Laufzeiteinstellungen, die Aktionen zum Sperren und Zulassen sowie die Besucherseiten und deren Übersetzungen.                                 |
| [Die Middleware](middleware.md)   | `shieldonHandler`, `shieldonMiddleware` und `Shield`: jede Option, das Challenge-Formular, Fehler und die Entscheidung zu einer durchgelassenen Anfrage.                 |
| [Frameworks](frameworks.md)       | Express, Fastify, Koa, Hono, NestJS und Next.js.                                                                                                                         |

## Schutz {#protection}

| Dokument                                                   | Inhalt                                                                                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [Regelkomponenten](rule-components.md)                     | Die Reihenfolge der Stufen und die Reihenfolgeprüfung, aus Daten erstellte Komponenten ohne Code, Anfragen testen.                          |
| [Honeypot](honeypot.md)                                    | In Ihrem JavaScript versteckte Köder-URLs, die jeden sperren, der eine davon aufruft.                                                       |
| [Scanner-Probes](scanner-probes.md)                        | Pfade ablehnen, die Schwachstellen-Scanner testen, und Wiederholungstäter sperren.                                                          |
| [Anfragen für andere Websites sperren](cross-site-bans.md) | Warum eine von einem Browser für eine andere Website gestellte Anfrage standardmäßig nicht gesperrt wird, und der Schalter, der sie sperrt. |
| [Das JavaScript-Cookie](javascript-cookie.md)              | Clients herausfordern, die kein JavaScript ausführen, während AJAX- und API-Clients weiterhin funktionieren.                                |
| [CAPTCHA-Treiber](captcha.md)                              | Bild, Proof of Work, Slider-Puzzle, reCAPTCHA und Turnstile: was jeder Treiber nachweist und was er kostet.                                 |

## Betrieb {#operations}

| Dokument                                              | Inhalt                                                                                                                                     |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [Speicher](storage.md)                                | SQLite, MySQL, PostgreSQL und Caches: die Stores, ihre Tabellen und ihre Transaktionen.                                                    |
| [Benachrichtigungen](alerts.md)                       | Sperrbenachrichtigungen über Slack, Discord und Telegram sowie der Flood-Schutz.                                                           |
| [Edge-Firewalls](edge-firewalls.md)                   | Dauerhafte Sperren an Cloudflare, AWS WAF, Google Cloud Armor oder Azure WAF übertragen und die Client-Adresse hinter einem Edge auslesen. |
| [Auf dem Server mit fail2ban blockieren](fail2ban.md) | Gesperrte Adressen auf einem direkt erreichbaren Einzelserver verwerfen.                                                                   |
| [Betrieb auf mehreren Servern](several-servers.md)    | Welcher Zustand wo liegt und was alle Prozesse und Server gemeinsam nutzen müssen.                                                         |
| [Bekannte Einschränkungen](known-limitations.md)      | Kompromisse, die Sie kennen sollten.                                                                                                       |

## Über die eingebauten Stufen hinaus {#beyond-the-built-in-stages}

| Dokument                  | Inhalt                                                    |
| ------------------------- | --------------------------------------------------------- |
| [Erweitern](extending.md) | Eigene Stufen, CAPTCHA-Treiber, Einstellungen und Stores. |

## Für Mitwirkende {#for-contributors}

[PORTING.md](../../../PORTING.md) ordnet jede PHP-Datei ihrem
TypeScript-Gegenstück zu und führt jede beabsichtigte Abweichung vom
PHP-Paket auf; [CHANGELOG.md](../../../CHANGELOG.md) führt die Änderungen
pro Version auf.
