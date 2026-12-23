/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'How this install is set up and whether it is healthy, without reading the environment or the configuration by hand. Read only: nothing on this page changes a setting.',
  'system.healthIntro': 'Checks of the stores, the settings and the edge firewalls, run each time this page loads, without network calls.',
  'system.healthNetworkIntro': 'Checks of the stores, the settings and the edge firewalls: each edge firewall was asked for its list.',
  'system.envVar': 'Environment:',
  'system.storageIntro': 'The short-lived counters are kept in the counter store; the rules, the firewall log and the settings in the database, or in this process\'s memory without one. Emptying the counter store only starts the counters over: no ban is lifted.',
  'system.storage.settings.what': 'What was changed on the Settings page, over the static settings the app gives.',
  'system.storage.hint.single_server': 'Fine on a single server running one process. With several processes, or behind a load balancer, each counts on its own, and requests spread over the servers slip under the limits: use a database server or a shared cache.',
  'system.storage.custom': 'The app\'s own store, given in place of Shieldon\'s:',
  'mcp.notInstalledHint': 'The MCP server is not available in this port yet.',
  'logo.configured': 'Set in the app\'s panel options',
  'edge.unreadable': 'The sync state cannot be read. Run "npx shieldon migrate".',
  'secret.hintConfig': 'Comes from the static settings the app gives, not stored here. A value entered here is stored encrypted and never shown again.',
  'edgePage.proxyNone': 'None: the trusted proxies given to the firewall decide the client IP.',
  'system.storage.hint.uncached': 'Every request reads the stored settings, with no cached copy: it works, at the cost of one read a request.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Not available in this port yet',
  'system.state.mcp.not_installed': 'Not available in this port yet',
} satisfies PortMessages;
