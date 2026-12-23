/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan;
 * the Rule components page and the Edge pages' hidden hints speak of the
 * app's pipeline and static settings, not of config/shieldon.php.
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
  'system.storage.hint.uncached': 'Every request reads the stored settings, with no cached copy: it works, at the cost of one read a request.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Not available in this port yet',
  'system.state.mcp.not_installed': 'Not available in this port yet',
  'components.how.config': 'The app’s pipeline gives the order and the switches; what you save here goes over it stage by stage, and “Back to the configuration” forgets it. Changes apply from the next request; an order with an error is refused.',
  'components.fromConfig': 'The order is the one of the app’s pipeline until you save one here.',
  'components.resetConfirm': 'Forget the order and the switches saved here? The app’s pipeline decides them again from the next request.',
  'components.resetDone': 'The pipeline follows the app’s again, from the next request.',
  'probes.intro': 'The groups and their patterns ship with Shieldon; the app’s static settings can replace them (probes.catalogue) or add to them (probes.extra). Switch groups off, and add your own patterns and exceptions, in the options above; a group a later release adds is on. A route of your app wins over a pattern, but a single-page app or a catch-all route answers every path: list the paths it really serves as exceptions.',
  'blocklist.keepBanNote': 'never_block is then kept in the database with the whole list in force, so a later change to the app’s static settings applies only after “Use config value” on the Edge firewalls page.',
  'ranges.manualList': '{edge} publishes its list at a new address every week: edit it below.',
} satisfies PortMessages;
