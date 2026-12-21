# Limitations connues

[Toute la documentation](README.md)

Ce que Shieldon for JavaScript ne fait pas, ou fait avec un compromis que
vous devez connaître avant de vous y fier.

- **Les bannissements sont par adresse, les comptages par réseau.** Les
  bannissements temporaires et l'escalade s'appliquent par adresse IP, tandis
  que les filtres comptent les clients IPv6 par `/64` (`ipv6Prefix`). Un client
  qui change d'adresse au sein de son `/64` déclenche de nouveau les filtres
  immédiatement, puisque le comptage est partagé, mais chaque nouvelle adresse
  reçoit son propre bannissement.
- **Le pare-feu échoue en mode fermé.** Si un magasin est indisponible, les
  requêtes qui passent par le middleware échouent (500, ou `next(error)`) au
  lieu de passer sans contrôle.
- **`node:sqlite` est synchrone.** Pendant qu'une instruction attend le verrou
  d'un autre processus, toute la boucle d'événements attend avec elle ;
  consultez [Stockage](storage.md). Utilisez MySQL ou PostgreSQL pour
  plusieurs processus.
- **Les résolutions DNS attendent le résolveur.** Les règles robots de
  confiance et rDNS attendent une réponse (jusqu'au `timeout` de
  `SystemResolver`, 2 secondes par défaut, par tentative) avant que la requête
  ne poursuive. Les budgets de résolution et `CachedResolver` les bornent ;
  gardez un délai court, ou utilisez un résolveur local avec cache.
- **Pas de panneau d'administration, d'API REST ni de serveur MCP.** Ils font
  partie de l'intégration Laravel du paquet PHP, qui n'est pas portée. Les
  actions, paramètres, vérification de l'ordre et composants qu'ils utilisent
  le sont : consultez [Configuration](configuration.md) et
  [Composants de règles](rule-components.md).
- **Les composants** ne peuvent lire ni la chaîne de requête ni le corps (un
  `Visitor` ne contient ni l'un ni l'autre).
- **Les pages sont intégrées.** Les pages du middleware sont du HTML simple
  avec des textes traduisibles. Pour vos propres pages, appelez directement le
  `Firewall` et répondez vous-même au verdict ; consultez
  [Le middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon ne modifie jamais le pare-feu du serveur lui-même.** Node.js ne
  doit pas s'exécuter en tant que root, nftables et iptables sont donc laissés
  intacts par conception. Pour rejeter les clients bannis avant que Node.js ne
  s'exécute, utilisez les [pare-feu en périphérie](edge-firewalls.md), ou
  [fail2ban](fail2ban.md) sur un serveur unique accessible directement.

## Voir aussi {#see-also}

- [PORTING.md](../../../PORTING.md) : toutes les différences volontaires par
  rapport à PHP.
- [CHANGELOG.md](../../../CHANGELOG.md).
