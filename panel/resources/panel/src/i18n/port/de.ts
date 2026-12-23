/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'Wie diese Installation eingerichtet ist und ob sie gesund ist, ohne die Umgebung oder die Konfiguration selbst zu lesen. Nur lesend: Nichts auf dieser Seite ändert eine Einstellung.',
  'system.healthIntro': 'Prüfungen der Speicher, der Einstellungen und der Edge-Firewalls, bei jedem Laden dieser Seite ausgeführt, ohne Netzwerkaufrufe.',
  'system.healthNetworkIntro': 'Prüfungen der Speicher, der Einstellungen und der Edge-Firewalls: Jede Edge-Firewall wurde nach ihrer Liste gefragt.',
  'system.envVar': 'Umgebung:',
  'system.storageIntro': 'Die kurzlebigen Zähler liegen im Zählerspeicher, die Regeln, das Firewall-Protokoll und die Einstellungen in der Datenbank (ohne Datenbank im Speicher dieses Prozesses). Den Zählerspeicher zu leeren, setzt nur die Zähler zurück: Keine Sperre wird aufgehoben.',
  'system.storage.settings.what': 'Was auf der Seite Einstellungen geändert wurde, über den statischen Einstellungen der App.',
  'system.storage.hint.single_server': 'Auf einem einzelnen Server mit einem Prozess in Ordnung. Mit mehreren Prozessen oder hinter einem Load Balancer zählt jeder für sich, und auf die Server verteilte Anfragen bleiben unter den Grenzen: Verwenden Sie einen Datenbankserver oder einen gemeinsamen Cache.',
  'system.storage.custom': 'Der eigene Speicher der App, anstelle des Speichers von Shieldon übergeben:',
  'mcp.notInstalledHint': 'Der MCP-Server ist in dieser Portierung noch nicht verfügbar.',
  'logo.configured': 'In den Panel-Optionen der App festgelegt',
  'edge.unreadable': 'Der Synchronisierungsstatus kann nicht gelesen werden. Führen Sie „npx shieldon migrate“ aus.',
  'secret.hintConfig': 'Stammt aus den statischen Einstellungen der App und wird nicht hier gespeichert. Ein hier eingegebener Wert wird verschlüsselt gespeichert und nie wieder angezeigt.',
  'edgePage.proxyNone': 'Keine: Die der Firewall übergebenen vertrauenswürdigen Proxys bestimmen die Client-IP.',
  'system.storage.hint.uncached': 'Jede Anfrage liest die gespeicherten Einstellungen, ohne zwischengespeicherte Kopie: Das funktioniert, kostet aber einen Lesezugriff pro Anfrage.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'In dieser Portierung noch nicht verfügbar',
  'system.state.mcp.not_installed': 'In dieser Portierung noch nicht verfügbar',
} satisfies PortMessages;
