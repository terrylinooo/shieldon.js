# Fonctionnement sur plusieurs serveurs

[Toute la documentation](README.md)

Shieldon fonctionne de la même manière dans un seul processus et dans
plusieurs : un cluster, PM2, plusieurs conteneurs, ou plusieurs serveurs
derrière un répartiteur de charge, à condition qu'ils partagent l'état
ci-dessous. Cette page répertorie quel état réside où, ce qui doit être
partagé, ce qui casse lorsque ce n'est pas le cas, et comment exécuter les
tâches planifiées et faire confiance aux proxys entre plusieurs serveurs.

Un processus unique n'a besoin de rien de tout cela : les magasins en
mémoire et SQLite y fonctionnent.

## En bref {#in-short}

Chaque processus qui sert des requêtes doit partager un même magasin de
règles et un même magasin de compteurs, et les pilotes CAPTCHA auto-hébergés
ont besoin du même secret dans chacun. Sinon, chaque processus compte de son
côté, et un client qui répartit ses requêtes sur plusieurs d'entre eux passe
sous les limites. Exécutez le nettoyage, les résumés d'alertes et la
synchronisation en périphérie depuis une seule tâche planifiée, et non sur le
chemin des requêtes.

## Où réside chaque état {#what-state-lives-where}

| État                                                                                                                                                                                                                                                                                                     | Emplacement                                                                          | Partagé par                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Règles (bannissements, autorisations, bannissements temporaires et leurs tentatives d'escalade)                                                                                                                                                                                                          | le `RuleRepository` : `SqlRuleRepository`, table `shieldon_rules`                    | la base de données                                                                           |
| Journaux                                                                                                                                                                                                                                                                                                 | le `LogRepository` : `SqlLogRepository`, table `shieldon_logs`                       | la base de données                                                                           |
| Paramètres d'exécution, ordre du pipeline et interrupteurs                                                                                                                                                                                                                                               | le `SettingsRepository` : `SqlSettingsRepository`, table `shieldon_settings`         | la base de données ; votre propre cache de ceux-ci doit être actualisé sur `SettingsUpdated` |
| État de la synchronisation en périphérie (dernière exécution, entrées détenues)                                                                                                                                                                                                                          | l'`EdgeStateRepository` : `SqlEdgeStateRepository`                                   | la base de données                                                                           |
| Compteurs des filtres (fréquence, cookie, referer, multisession), sondes comptées avant bannissement, bassins de limite de session, jetons CAPTCHA utilisés, limite d'erreurs du puzzle à glissière, limite du formulaire de défi, budgets de résolution des robots de confiance, limitation des alertes | le `CounterStore` : `SqlCounterStore`, ou `CacheCounterStore` au-dessus d'un `Cache` | la base de données, ou un cache que chaque processus peut atteindre                          |
| Réponses DNS pour les règles robots de confiance et rDNS                                                                                                                                                                                                                                                 | le `Cache` de `CachedResolver`                                                       | rien de requis : un cache par processus effectue simplement une nouvelle résolution          |
| Jetons CAPTCHA                                                                                                                                                                                                                                                                                           | le formulaire du visiteur, signé avec le secret du pilote                            | le même secret dans chaque processus                                                         |
| Copies mises à l'échelle des arrière-plans du puzzle à glissière                                                                                                                                                                                                                                         | le processus, et `cacheDirectory` sur le disque propre de chaque serveur             | rien de requis : chaque processus décode une image une fois                                  |
| Fichier piège du pot de miel                                                                                                                                                                                                                                                                             | le chemin du `TrapFile`                                                              | le déploiement : chaque serveur reçoit le même fichier                                       |

Les CAPTCHA image, preuve de travail et puzzle à glissière ne conservent rien
en session : leurs jetons sont signés pour l'IP du visiteur et marqués comme
utilisés dans le magasin de compteurs, si bien qu'un jeton émis par un
processus n'est accepté par un autre que lorsque les deux disposent du même
secret et du même magasin de compteurs. La limite d'erreurs du puzzle à
glissière réside elle aussi dans le magasin de compteurs. reCAPTCHA et
Turnstile sont vérifiés auprès du fournisseur.

## Ce qui doit être partagé {#what-must-be-shared}

- **Un seul magasin de règles** pour tous les processus : les magasins SQL
  sur une même base de données. Créez les tables une fois par déploiement
  (`SqlSchema.create()` est idempotent).
- **Un seul magasin de compteurs** pour tous les processus : `SqlCounterStore`
  sur la même base de données (atomique), ou `CacheCounterStore` au-dessus d'un
  cache que chaque processus peut atteindre : `FileCache` dans un répertoire
  partagé par les processus d'un même hôte, ou un adaptateur de votre cru
  au-dessus de Redis ou Memcached entre plusieurs hôtes.
- **Les `counters` du middleware.** La limite de fréquence du formulaire de
  défi est comptée dans le magasin propre au middleware, un magasin interne
  au processus, sauf si vous passez le magasin partagé en tant que `counters`.
- **Le même secret CAPTCHA** dans chaque processus (et le même magasin de
  compteurs, ci-dessus).
- **L'identifiant de session.** Les filtres de session (`MultiSessionFilter`,
  `SessionLimitFilter`) comptent d'après l'identifiant de session fourni par
  l'option `sessionId` du middleware, jamais d'après ce que contient la
  session. Chaque processus doit lire le même identifiant dans le cookie du
  visiteur ; ils ont besoin du magasin de compteurs partagé, pas d'un
  magasin de sessions partagé ni de sessions persistantes (sticky sessions).

## Ce qui casse lorsque ce n'est pas partagé {#what-breaks-when-it-is-not}

- **Compteurs dans la mémoire de chaque processus** (`InMemoryCounterStore`,
  `MapCache`). Chaque processus compte de son côté. Un attaquant qui répartit
  ses requêtes sur N processus envoie N fois la limite avant qu'un filtre ne
  se déclenche ; un jeton CAPTCHA déjà utilisé dans un processus est accepté à
  nouveau dans un autre, et chaque processus dépense son propre budget de
  résolution pour les robots de confiance.
- **Règles dans la mémoire de chaque processus** (`InMemoryRuleRepository`).
  Un bannissement effectué dans un processus est inconnu des autres.
- **`node:sqlite` partagé par plusieurs processus.** Ses appels sont
  synchrones : pendant qu'une instruction attend le verrou d'un autre
  processus, toute la boucle d'événements attend avec elle ; consultez
  [Stockage](storage.md). Utilisez un `timeout` court et le mode WAL, ou bien
  MySQL ou PostgreSQL.
- **Un secret CAPTCHA différent dans chaque processus.** Un jeton signé dans un
  processus est refusé dans un autre.

## Planification {#scheduling}

Exécutez les tâches qui agissent sur les magasins partagés ou sur un
fournisseur une seule fois par cluster : depuis cron sur un seul serveur, ou
sous un verrou de votre cru.

```ts
import { PruneExpired, SqlLogRepository } from 'shieldon';

// Daily: expired rules, logs older than 30 days, expired counters.
await new PruneExpired(rules, new SqlLogRepository(db), clock).run(30);
await counters.prune();

// Every ten minutes or so, built as the requests build it: the alert summaries.
await alerts.flush();
```

- La synchronisation en périphérie (`EdgeSync.run()`,
  [Pare-feu en périphérie](edge-firewalls.md)) toutes les cinq minutes, une
  seule exécution à la fois par liste.
- Les plages de la périphérie actualisées (`EdgeRanges.write()`) sont des
  fichiers sur le disque local : actualisez-les sur chaque serveur, ou placez
  le répertoire sur un stockage qu'ils partagent.

## Proxys de confiance derrière un répartiteur de charge et une périphérie {#trusted-proxies-behind-a-load-balancer-and-an-edge}

L'adresse du client doit survivre à chaque saut :

- **Un répartiteur de charge uniquement.** Listez ses adresses ou son
  sous-réseau : `new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] })`.
- **Une périphérie (Cloudflare, CloudFront, Google, Azure Front Door) devant un
  répartiteur de charge.** Construisez les visiteurs pour la périphérie et
  listez le sous-réseau du répartiteur de charge dans `proxies` :
  `VisitorFactory.forEdge(TrustedEdge.Cloudflare, { proxies: ['10.0.0.0/8'] })`.
  Shieldon fait alors confiance aux plages de la périphérie et à votre
  répartiteur de charge, et parcourt `X-Forwarded-For` depuis la droite en
  dépassant les deux. Consultez
  [Pare-feu en périphérie](edge-firewalls.md#the-real-client-ip-behind-an-edge).
- Faites en sorte que les serveurs ne soient joignables qu'à travers le
  répartiteur de charge, sinon un client peut se connecter directement et
  indiquer n'importe quelle adresse dans les en-têtes.
- Listez les adresses des serveurs, du répartiteur de charge et de la
  passerelle NAT dans le `neverBlock` de la synchronisation en périphérie et
  dans la liste d'autorisation IP, afin qu'elles ne soient jamais poussées
  vers la périphérie ni bannies.

## Voir aussi {#see-also}

- [Stockage](storage.md).
- [Installation](installation.md).
