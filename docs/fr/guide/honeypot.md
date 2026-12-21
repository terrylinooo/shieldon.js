# Pot de miel

[Toute la documentation](README.md)

Les scanners extraient les points de terminaison API des scripts d'un site et
les testent. Le pot de miel (_honeypot_) leur en donne quelques-uns à trouver :
des URL leurres qui ressemblent à des points de terminaison de paiement, de
commande et de compte, dissimulées dans votre JavaScript compilé, qu'aucun être
humain ne sollicite jamais. Cette page explique ce qui se passe lorsque l'une
d'elles est demandée, quelles requêtes sont refusées sans bannissement, comment
mettre en place les pièges et comment les maintenir opérationnels.

![Le pot de miel : TrapGenerator écrit des chemins leurres dans shieldon-honeypot.json ; votre build place du code leurre qui les mentionne dans le JavaScript compilé ; un scanner qui sollicite un leurre est refusé et banni, tandis qu'une requête navigateur intersite est refusée mais non bannie par défaut.](../../images/honeypot.svg)

## Ce que fait un piège {#what-a-trap-does}

Une requête vers un piège, quelle que soit la méthode, est refusée et l'adresse
est bannie pendant `banSeconds` (86 400, soit un jour ; `null` pour un
bannissement définitif, ce qui le pousse également vers les
[pare-feu en périphérie](edge-firewalls.md) ; un bannissement qui expire reste
dans l'application). Le motif du verdict est `honeypot`, et le bannissement
fait l'objet d'une [alerte](alerts.md) `honeypot_ban`.

L'étape ne fait que demander le bannissement : donnez au `Firewall` un
`RequestedBans` pour l'enregistrer. Sans lui, chaque requête vers un piège est
refusée, sans plus.

## Requêtes qui ne bannissent pas {#hits-that-do-not-ban}

Certaines requêtes sont refusées sans bannissement, afin que personne ne puisse
retourner le pot de miel contre vos propres visiteurs :

- Une requête d'un navigateur qui ne provient pas d'un script de votre propre
  site effectuant un `fetch` : seuls `Sec-Fetch-Site` `same-origin` (ou
  `none`), `Sec-Fetch-Dest` `empty`, `Sec-Fetch-Mode` `cors` (ou
  `same-origin`) et l'absence de `Sec-Purpose` entraînent un bannissement. Une
  balise `<img>` sur un autre site pointant vers un piège, un lien vers
  celui-ci, ainsi qu'un `<a ping>` ou `<link rel=prefetch>` dans du HTML publié
  par vos utilisateurs ne bannissent personne. Une requête dépourvue de tous
  ces en-têtes (scanners, scripts, clients en ligne de commande) est bannie,
  sauf si elle envoie `Sec-Purpose` (un préchargement ou un prérendu).

  Les en-têtes reflètent la déclaration du client : un scanner qui envoie
  `Sec-Fetch-Site: cross-site` à chaque requête échappe au bannissement.
  Chacune de ses requêtes vers un piège reste refusée, mais son adresse n'est
  pas bannie pour le reste du site. Pour le bannir malgré tout, passez
  `banCrossSite: true` : une requête indiquant `Sec-Fetch-Site: cross-site` ou
  `same-site` bannit alors quels que soient ses autres en-têtes. Le prix à
  payer est l'attaque qu'empêche le comportement par défaut : n'importe quelle
  page ouverte par vos visiteurs peut alors placer un piège dans une balise
  `<img>` et les faire bannir. Un piège étant caché dans vos scripts, une page
  doit lire votre bundle pour en trouver un ; voir
  [Bannir les requêtes destinées à d'autres sites](cross-site-bans.md).

- Une adresse interne (boucle locale, privée, CGNAT). Derrière un proxy auquel
  la `VisitorFactory` ne fait pas confiance, chaque client ressemble au proxy ;
  le bannir bloquerait tout le monde. Déclarez d'abord vos proxys de confiance
  (voir [Installation](installation.md#behind-a-cdn-or-a-load-balancer)).

## Mise en place {#setting-it-up}

1. Créez le fichier de pièges une seule fois et conservez-le avec
   l'application (validez-le dans le dépôt, ou écrivez-le sur le serveur et
   conservez-le d'un déploiement à l'autre) :

   ```ts
   import { TrapFile, TrapGenerator } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   // 12 traps on the default keywords, or your own: { keywords: ['paypal', 'invoice'] }.
   await traps.write(new TrapGenerator().generate(12));
   ```

   Cela écrit des chemins tels que `/api/v2/orders/8507519/refund` ou
   `/api/internal/invoices/9447806/pdf`, dans le même format que le
   `shieldon-honeypot.json` du paquet PHP. Passez
   `allowed: (path) => boolean` à `generate()` pour refuser les chemins
   auxquels répond une route de votre application.

2. Placez `HoneypotRule` dans le pipeline, en dessous de la règle IP et des
   règles stockées, et donnez au `Firewall` un `RequestedBans` :

   ```ts
   import { HoneypotRule, RequestedBans, TrapFile } from 'shieldon';

   const traps = new TrapFile('/var/lib/myapp/shieldon-honeypot.json');

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // null bans for good. No crawler is spared: pass crawlers (TrustedBot.defaults())
     // only with a TrustedBotRule above that denies impostors.
     new HoneypotRule(traps, { banSeconds: 86400 }),
     // ...
   ]);

   const firewall = new Firewall(pipeline, {
     temporaryBans: new TemporaryBans(rules, clock, 3600),
     requestedBans: new RequestedBans(rules, clock),
     clock,
   });
   ```

3. Placez les pièges dans vos scripts compilés, là où les scanners cherchent
   des points de terminaison. `(await traps.load())?.traps` les liste (`null`
   lorsque le fichier est absent ou inutilisable) ; chaque `Trap` possède un
   `path` et un `name` qui ressemble à celui d'un point de terminaison
   (`ordersRefund`). Écrivez-les dans un module que votre front-end importe
   pour ses effets de bord, afin que le bundler le conserve :

   ```ts
   import { writeFile } from 'node:fs/promises';
   import { TrapFile } from 'shieldon';

   const set = await new TrapFile('/var/lib/myapp/shieldon-honeypot.json').load();
   const endpoints = Object.fromEntries((set?.traps ?? []).map((trap) => [trap.name, trap.path]));

   // Imported once by your entry point: import './generated/endpoints.js';
   await writeFile(
     'src/generated/endpoints.js',
     `Object.assign((globalThis.__apiEndpoints ??= {}), ${JSON.stringify(endpoints, null, 2)});\n`,
   );
   ```

   Ce code n'est jamais appelé : il n'exécute rien et n'envoie aucune requête.

4. Déployez, et faites passer chaque requête par le pare-feu, quelle que soit
   la méthode : un piège ne correspond à aucune de vos routes, le middleware
   doit donc s'exécuter avant la réponse 404 de votre routeur.

## Gérer les pièges {#managing-the-traps}

`await traps.problem()` indique pourquoi un fichier de pièges est inutilisable,
ou renvoie `null` ; `await traps.exists()` indique s'il est présent. Pour
renouveler les pièges, écrivez un nouveau fichier, recompilez le front-end et
déployez les deux ensemble. L'étape lit un fichier de pièges nouveau ou modifié
dès la requête suivante (un `stat()` par requête, et une analyse lorsque le
fichier a changé). Sans fichier de pièges, l'étape laisse passer tout le monde.

Le fichier est du JSON brut, vous pouvez donc aussi modifier les chemins à la
main ; un chemin doit comporter de deux à douze segments composés de lettres,
de chiffres, de `.`, `_`, `~` et `-`. Les requêtes sont comparées en
minuscules, donc `/API/V2/...` correspond au piège `/api/v2/...`.

## Sa place dans l'ordre {#where-it-sits-in-the-order}

Conservez `HoneypotRule` en dessous de la règle IP, des règles stockées et des
robots de confiance (la [vérification de l'ordre](rule-components.md#the-order-check)
avertit dans le cas contraire) : une adresse autorisée et un robot de
confiance, qui exécute les scripts et peut suivre une URL qu'il y trouve, n'y
passent pas.

Un client qui se réclame d'un agent utilisateur de robot que l'étape des robots
de confiance n'a pas pu vérifier (son budget de résolutions épuisé, ou un DNS
défaillant) est banni pour 10 minutes au plus lorsque vous passez `crawlers` ;
sans eux, ou sans étape de robots de confiance placée au-dessus qui refuse les
usurpateurs, rien ne vérifie cette prétention, et il est banni comme n'importe
qui. Un visiteur déjà sous le coup d'un bannissement temporaire reçoit la page
de défi sur un piège, comme sur n'importe quelle page : le bannissement
intervient après le bannissement temporaire. Autorisez vos propres outils de
supervision et scanners de sécurité avant de les diriger vers le site.

## Voir aussi {#see-also}

- [Sondes de scanners](scanner-probes.md) : l'autre étape qui bannit pour une
  URL qu'aucun visiteur ne demande.
- [Bannir les requêtes destinées à d'autres sites](cross-site-bans.md).
