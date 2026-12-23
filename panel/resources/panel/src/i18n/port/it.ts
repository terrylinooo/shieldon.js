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
  'edgePage.proxyNone': 'Nessuna: l’IP del client lo stabiliscono i proxy attendibili dati al firewall.',
  'system.storage.hint.uncached': 'Ogni richiesta legge le impostazioni salvate, senza una copia in cache: funziona, al costo di una lettura per richiesta.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Non ancora disponibile in questa versione portata',
  'system.state.mcp.not_installed': 'Non ancora disponibile in questa versione portata',
} satisfies PortMessages;
