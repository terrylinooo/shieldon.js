/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'La configuration de cette installation et son état de santé, sans lire l\'environnement ni la configuration à la main. Lecture seule : rien sur cette page ne modifie un réglage.',
  'system.healthIntro': 'Vérifications des stockages, des réglages et des pare-feu en périphérie, lancées à chaque chargement de cette page, sans appel réseau.',
  'system.healthNetworkIntro': 'Vérifications des stockages, des réglages et des pare-feu en périphérie : chaque pare-feu en périphérie a été interrogé sur sa liste.',
  'system.envVar': 'Environnement :',
  'system.storageIntro': 'Les compteurs de courte durée sont gardés dans le stockage des compteurs ; les règles, le journal du pare-feu et les réglages dans la base de données, ou, sans base, dans la mémoire de ce processus. Vider le stockage des compteurs ne fait que remettre les compteurs à zéro : aucun bannissement n\'est levé.',
  'system.storage.settings.what': 'Ce qui a été modifié sur la page Réglages, par-dessus les réglages statiques fournis par l\'application.',
  'system.storage.hint.single_server': 'Convient à un seul serveur qui fait tourner un seul processus. Avec plusieurs processus, ou derrière un répartiteur de charge, chacun compte de son côté, et les requêtes réparties entre les serveurs passent sous les limites : utilisez un serveur de base de données ou un cache partagé.',
  'system.storage.custom': 'Le stockage propre à l\'application, fourni à la place de celui de Shieldon :',
  'mcp.notInstalledHint': 'Le serveur MCP n\'est pas encore disponible dans ce portage.',
  'logo.configured': 'Défini dans les options du panneau de l\'application',
  'edge.unreadable': 'Impossible de lire l\'état de synchronisation. Exécutez « npx shieldon migrate ».',
  'secret.hintConfig': 'Provient des paramètres statiques fournis par l\'application, non stocké ici. Une valeur saisie ici est stockée chiffrée et jamais réaffichée.',
  'edgePage.proxyNone': 'Aucune : les proxys de confiance donnés au pare-feu déterminent l\'IP client.',
  'system.storage.hint.uncached': 'Chaque requête lit les réglages enregistrés, sans copie en cache : cela fonctionne, au prix d\'une lecture par requête.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Pas encore disponible dans ce portage',
  'system.state.mcp.not_installed': 'Pas encore disponible dans ce portage',
} satisfies PortMessages;
