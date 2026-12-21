# Documentazione di Shieldon for JavaScript

Le guide per installare, configurare ed eseguire Shieldon for
JavaScript / TypeScript (Node.js), il porting del Core del firewall per
applicazioni web Shieldon 3.x. Inizia da [Installazione](installation.md) e
[Come funziona](how-it-works.md); il resto può essere letto in qualsiasi
ordine. La pagina principale del progetto è il [README](../../../readmes/README.it.md).

Le guide seguenti sono rivolte a chi installa ed esegue Shieldon. Una guida
più lunga di 400 righe si apre con l'elenco delle sue sezioni.

## Per iniziare {#getting-started}

| Documento                          | Cosa tratta                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Installazione](installation.md)   | Requisiti, il pacchetto, le tabelle, il middleware, l'indirizzo del client dietro una CDN o un load balancer, i job pianificati, l'aggiornamento di Shieldon. |
| [Come funziona](how-it-works.md)   | I termini, i livelli, la pipeline di ispezione, i verdetti, le regole, i filtri, i ban e gli eventi.                                                          |
| [Configurazione](configuration.md) | Le opzioni di ciascuna fase, le impostazioni a runtime, le azioni che bannano e consentono, e le pagine mostrate ai visitatori con le loro traduzioni.        |
| [Il middleware](middleware.md)     | `shieldonHandler`, `shieldonMiddleware` e `Shield`: ogni opzione, il modulo della sfida, i guasti e il verdetto di una richiesta lasciata passare.            |
| [Framework](frameworks.md)         | Express, Fastify, Koa, Hono, NestJS e Next.js.                                                                                                                |

## Protezione {#protection}

| Documento                                                          | Cosa tratta                                                                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Componenti delle regole](rule-components.md)                      | L'ordine delle fasi e il controllo dell'ordine, i componenti costruiti dai dati senza codice, la prova di una richiesta.             |
| [Honeypot](honeypot.md)                                            | URL esca nascosti nel tuo JavaScript che bannano chiunque ne richieda uno.                                                           |
| [Sonde degli scanner](scanner-probes.md)                           | Negare i percorsi cercati dagli scanner di vulnerabilità e bannare chi continua a provarci.                                          |
| [Bannare le richieste destinate ad altri siti](cross-site-bans.md) | Perché una richiesta fatta da un browser per un altro sito non viene bannata per impostazione predefinita, e l'opzione che la banna. |
| [Il cookie JavaScript](javascript-cookie.md)                       | Sottoporre a sfida i client che non eseguono JavaScript, mantenendo funzionanti i client AJAX e API.                                 |
| [Driver CAPTCHA](captcha.md)                                       | Immagine, proof of work, puzzle a scorrimento, reCAPTCHA e Turnstile: cosa dimostra e quanto costa ciascuno.                         |

## Operazioni {#operations}

| Documento                                      | Cosa tratta                                                                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [Archiviazione](storage.md)                    | SQLite, MySQL, PostgreSQL e le cache: gli store, le loro tabelle e le loro transazioni.                                          |
| [Avvisi](alerts.md)                            | Avvisi di ban su Slack, Discord e Telegram, e la protezione dai flood.                                                           |
| [Firewall edge](edge-firewalls.md)             | Inviare i ban permanenti a Cloudflare, AWS WAF, Google Cloud Armor o Azure WAF, e leggere l'indirizzo del client dietro un edge. |
| [Blocco sul server con fail2ban](fail2ban.md)  | Scartare gli indirizzi bannati su un singolo server raggiunto direttamente.                                                      |
| [Esecuzione su più server](several-servers.md) | Dove risiede ciascuno stato e cosa devono condividere tutti i processi e i server.                                               |
| [Limitazioni note](known-limitations.md)       | I compromessi da conoscere.                                                                                                      |

## Oltre le fasi integrate {#beyond-the-built-in-stages}

| Documento                  | Cosa tratta                                                |
| -------------------------- | ---------------------------------------------------------- |
| [Estensione](extending.md) | Fasi, driver CAPTCHA, impostazioni e store personalizzati. |

## Per i collaboratori {#for-contributors}

[PORTING.md](../../../PORTING.md) associa ogni file PHP alla sua controparte
TypeScript ed elenca ogni differenza intenzionale rispetto al pacchetto PHP;
[CHANGELOG.md](../../../CHANGELOG.md) elenca le modifiche per ciascuna release.
