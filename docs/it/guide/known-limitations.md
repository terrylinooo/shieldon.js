# Limitazioni note

[Tutta la documentazione](README.md)

Ciò che Shieldon for JavaScript non fa, o fa con un compromesso che
dovresti conoscere prima di farci affidamento.

- **I ban sono per indirizzo, i conteggi per rete.** I ban temporanei e
  l'escalation sono per indirizzo IP, mentre i filtri contano i client IPv6
  per `/64` (`ipv6Prefix`). Un client che ruota gli indirizzi all'interno
  del proprio `/64` fa scattare di nuovo i filtri immediatamente, poiché il
  conteggio è condiviso, ma ogni nuovo indirizzo riceve un proprio ban.
- **Il firewall blocca in caso di guasto (fail-closed).** Se uno store
  non è disponibile, le richieste che passano dal middleware falliscono
  (500, oppure `next(error)`) invece di passare senza controllo.
- **`node:sqlite` è sincrono.** Mentre un'istruzione attende il lock di un
  altro processo, l'intero event loop attende con essa; consulta
  [Archiviazione](storage.md). Usa MySQL o PostgreSQL con più processi.
- **I lookup DNS attendono il resolver.** Le regole dei crawler attendibili
  e del DNS inverso attendono una risposta (fino al `timeout` di
  `SystemResolver`, 2 secondi per impostazione predefinita, per ogni
  tentativo) prima che la richiesta prosegua. I budget di lookup e
  `CachedResolver` li limitano; mantieni il timeout breve, oppure esegui un
  resolver locale con cache.
- **Nessun pannello di amministrazione, API REST o server MCP.** Fanno
  parte dell'integrazione Laravel del pacchetto PHP, che non è stata
  portata. Le azioni, le impostazioni, il controllo dell'ordine e i
  componenti che usano invece lo sono: consulta
  [Configurazione](configuration.md) e
  [Componenti delle regole](rule-components.md).
- **I componenti** non possono leggere la query string né il body (un
  `Visitor` non contiene né l'una né l'altro).
- **Le pagine sono integrate.** Le pagine del middleware sono HTML semplice
  con testi traducibili. Per avere pagine tue, chiama direttamente il
  `Firewall` e rispondi tu stesso al verdetto; consulta
  [Il middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon non modifica mai il firewall del server stesso.** Node.js non
  deve girare come root, quindi nftables e iptables restano intatti per
  scelta progettuale. Per scartare i client bannati prima che Node.js entri
  in gioco, usa i [firewall edge](edge-firewalls.md), oppure
  [fail2ban](fail2ban.md) su un singolo server raggiunto direttamente.

## Vedi anche {#see-also}

- [PORTING.md](../../../PORTING.md): ogni differenza intenzionale rispetto a PHP.
- [CHANGELOG.md](../../../CHANGELOG.md).
