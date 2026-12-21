# Documentation de Shieldon for JavaScript

Les guides pour installer, configurer et exploiter Shieldon for
JavaScript / TypeScript (Node.js), le portage du Core du pare-feu
applicatif web Shieldon 3.x. Commencez par [Installation](installation.md) et
[Fonctionnement](how-it-works.md) ; les autres guides peuvent être lus dans
n'importe quel ordre. La page d'accueil du projet est le
[README](../../../readmes/README.fr.md).

Les guides ci-dessous s'adressent aux personnes qui installent et exploitent
Shieldon. Un guide de plus de 400 lignes s'ouvre sur la liste de ses sections.

## Démarrage {#getting-started}

| Document                          | Ce qu'il couvre                                                                                                                                                      |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Installation](installation.md)   | Prérequis, le paquet, les tables, le middleware, l'adresse du client derrière un CDN ou un répartiteur de charge, les tâches planifiées, la mise à jour de Shieldon. |
| [Fonctionnement](how-it-works.md) | La terminologie, les couches, le pipeline d'inspection, les verdicts, les règles, les filtres, les bannissements et les événements.                                  |
| [Configuration](configuration.md) | Les options de chaque étape, les paramètres d'exécution, les actions qui bannissent et autorisent, ainsi que les pages destinées aux visiteurs et leurs traductions. |
| [Le middleware](middleware.md)    | `shieldonHandler`, `shieldonMiddleware` et `Shield` : chaque option, le formulaire de défi, les échecs, et le verdict d'une requête laissée passer.                  |
| [Frameworks](frameworks.md)       | Express, Fastify, Koa, Hono, NestJS et Next.js.                                                                                                                      |

## Protection {#protection}

| Document                                                             | Ce qu'il couvre                                                                                                                      |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Composants de règles](rule-components.md)                           | L'ordre des étapes et sa vérification, les composants construits à partir de données sans code, le test d'une requête.               |
| [Pot de miel](honeypot.md)                                           | Des URL leurres dissimulées dans votre JavaScript qui bannissent quiconque en sollicite une.                                         |
| [Sondes de scanners](scanner-probes.md)                              | Refus des chemins testés par les scanners de vulnérabilités et bannissement de ceux qui insistent.                                   |
| [Bannir les requêtes destinées à d'autres sites](cross-site-bans.md) | Pourquoi une requête émise par un navigateur pour un autre site n'est pas bannie par défaut, et l'option qui active ce bannissement. |
| [Le cookie JavaScript](javascript-cookie.md)                         | Soumettre à un défi les clients qui n'exécutent pas JavaScript, tout en préservant le fonctionnement des clients AJAX et API.        |
| [Pilotes CAPTCHA](captcha.md)                                        | Image, preuve de travail, puzzle à glissière, reCAPTCHA et Turnstile : ce que chacun prouve et ce qu'il coûte.                       |

## Opérations {#operations}

| Document                                                    | Ce qu'il couvre                                                                                                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Stockage](storage.md)                                      | SQLite, MySQL, PostgreSQL et les caches : les magasins, leurs tables et leurs transactions.                                                               |
| [Alertes](alerts.md)                                        | Alertes de bannissement sur Slack, Discord et Telegram, et la protection contre la saturation.                                                            |
| [Pare-feu en périphérie](edge-firewalls.md)                 | Pousser les bannissements permanents vers Cloudflare, AWS WAF, Google Cloud Armor ou Azure WAF, et lecture de l'adresse du client derrière la périphérie. |
| [Blocage sur le serveur avec fail2ban](fail2ban.md)         | Rejet des adresses bannies sur un serveur unique accessible directement.                                                                                  |
| [Fonctionnement sur plusieurs serveurs](several-servers.md) | Quel état réside où, et ce que chaque processus et chaque serveur doivent partager.                                                                       |
| [Limitations connues](known-limitations.md)                 | Les compromis à connaître.                                                                                                                                |

## Au-delà des étapes intégrées {#beyond-the-built-in-stages}

| Document                  | Ce qu'il couvre                                              |
| ------------------------- | ------------------------------------------------------------ |
| [Extension](extending.md) | Vos propres étapes, pilotes CAPTCHA, paramètres et magasins. |

## Pour les contributeurs {#for-contributors}

[PORTING.md](../../../PORTING.md) fait correspondre chaque fichier PHP à son
équivalent TypeScript et énumère toutes les différences volontaires par
rapport au paquet PHP ; [CHANGELOG.md](../../../CHANGELOG.md) répertorie les
modifications par version.
