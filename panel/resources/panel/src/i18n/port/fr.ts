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
  'system.storage.hint.uncached': 'Chaque requête lit les réglages enregistrés, sans copie en cache : cela fonctionne, au prix d\'une lecture par requête.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Pas encore disponible dans ce portage',
  'system.state.mcp.not_installed': 'Pas encore disponible dans ce portage',
  'components.how.config': 'Le pipeline de l\'app définit l\'ordre et les interrupteurs ; ce que vous enregistrez ici s\'y superpose étape par étape, et « Revenir à la configuration » l\'oublie. Les changements s\'appliquent dès la requête suivante ; un ordre comportant une erreur est refusé.',
  'components.fromConfig': 'L\'ordre est celui du pipeline de l\'app tant que vous n\'en enregistrez pas un ici.',
  'components.resetConfirm': 'Oublier l\'ordre et les interrupteurs enregistrés ici ? Le pipeline de l\'app décidera de nouveau dès la requête suivante.',
  'components.resetDone': 'Le pipeline suit de nouveau celui de l\'app dès la requête suivante.',
  'probes.intro': 'Les groupes et leurs motifs sont fournis avec Shieldon ; les réglages statiques de l\'app peuvent les remplacer (probes.catalogue) ou en ajouter (probes.extra). Désactivez des groupes et ajoutez vos propres motifs et exceptions dans les options ci-dessus ; un groupe ajouté par une version ultérieure est activé. Une route de votre application prime sur un motif, mais une application monopage ou une route générique répond à tous les chemins : listez les chemins réellement servis comme exceptions.',
  'blocklist.keepBanNote': 'never_block est alors conservé en base de données avec toute la liste en vigueur ; une modification ultérieure des réglages statiques de l\'app ne s\'appliquera qu\'après « Utiliser la valeur de configuration » sur la page Pare-feu périphériques.',
  'ranges.manualList': '{edge} publie sa liste à une nouvelle adresse chaque semaine : modifiez-la ci-dessous.',
} satisfies PortMessages;
