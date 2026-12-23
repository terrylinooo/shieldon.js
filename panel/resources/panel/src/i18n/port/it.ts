/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'Come è configurata questa installazione e se è in salute, senza leggere a mano l\'ambiente o la configurazione. Sola lettura: niente in questa pagina modifica un\'impostazione.',
  'system.healthIntro': 'Controlli degli archivi, delle impostazioni e dei firewall perimetrali, eseguiti a ogni caricamento di questa pagina, senza chiamate di rete.',
  'system.healthNetworkIntro': 'Controlli degli archivi, delle impostazioni e dei firewall perimetrali: a ogni firewall perimetrale è stato chiesto il suo elenco.',
  'system.envVar': 'Ambiente:',
  'system.storageIntro': 'I contatori di breve durata sono tenuti nell\'archivio dei contatori; le regole, il registro del firewall e le impostazioni nel database o, senza database, nella memoria di questo processo. Svuotare l\'archivio dei contatori fa solo ripartire i contatori: nessun blocco viene revocato.',
  'system.storage.settings.what': 'Ciò che è stato modificato nella pagina Impostazioni, sopra le impostazioni statiche fornite dall\'app.',
  'system.storage.hint.single_server': 'Va bene su un singolo server con un solo processo. Con più processi, o dietro un bilanciatore di carico, ciascuno conta per conto suo, e le richieste distribuite tra i server restano sotto i limiti: usa un server di database o una cache condivisa.',
  'system.storage.custom': 'L\'archivio proprio dell\'app, fornito al posto di quello di Shieldon:',
  'mcp.notInstalledHint': 'Il server MCP non è ancora disponibile in questa versione portata.',
  'logo.configured': 'Impostato nelle opzioni del pannello dell\'app',
  'edge.unreadable': 'Impossibile leggere lo stato della sincronizzazione. Esegui "npx shieldon migrate".',
  'secret.hintConfig': 'Proviene dalle impostazioni statiche fornite dall\'app e non è salvato qui. Un valore inserito qui viene salvato cifrato e non viene più mostrato.',
  'system.storage.hint.uncached': 'Ogni richiesta legge le impostazioni salvate, senza una copia in cache: funziona, al costo di una lettura per richiesta.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Non ancora disponibile in questa versione portata',
  'system.state.mcp.not_installed': 'Non ancora disponibile in questa versione portata',
  'components.how.config': 'La pipeline dell’app stabilisce l’ordine e le attivazioni; ciò che salvi qui lo sovrascrive fase per fase e “Torna alla configurazione” lo annulla. Le modifiche si applicano dalla richiesta successiva; un ordine con errori viene rifiutato.',
  'components.fromConfig': 'L’ordine è quello della pipeline dell’app finché non ne salvi uno qui.',
  'components.resetConfirm': 'Annullare l’ordine e le attivazioni salvati qui? Dalla richiesta successiva tornerà a deciderli la pipeline dell’app.',
  'components.resetDone': 'Dalla richiesta successiva la pipeline segue di nuovo quella dell’app.',
  'probes.intro': 'I gruppi e i relativi pattern sono forniti con Shieldon; le impostazioni statiche dell’app possono sostituirli (probes.catalogue) o integrarli (probes.extra). Nelle opzioni qui sopra puoi disattivare gruppi e aggiungere pattern ed eccezioni tuoi; un gruppo aggiunto da una versione successiva è attivo. Una route della tua app prevale su un pattern, ma una single-page app o una route catch-all risponde a ogni percorso: elenca come eccezioni i percorsi che serve davvero.',
  'blocklist.keepBanNote': 'never_block viene quindi salvato nel database con l’intero elenco in vigore: una modifica successiva alle impostazioni statiche dell’app si applica solo dopo “Usa il valore di configurazione” nella pagina Firewall edge.',
  'ranges.manualList': '{edge} pubblica il suo elenco a un indirizzo nuovo ogni settimana: modificalo qui sotto.',
} satisfies PortMessages;
