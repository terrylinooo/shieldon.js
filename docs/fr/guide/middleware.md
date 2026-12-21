# Le middleware

[Toute la documentation](README.md)

Shieldon n'a besoin de rien d'autre que Node.js. Vous construisez vous-même
les étapes, les magasins et le `Firewall` ([Installation](installation.md)),
puis vous les placez devant votre serveur avec le middleware. Cette page
présente les trois formes du middleware, toutes ses options, ce qu'il fait
d'une requête bloquée et du formulaire de défi, ce qui se passe lorsqu'un
magasin échoue, et comment répondre vous-même au verdict. Pour Express,
Fastify, Koa et les autres, voir [Frameworks](frameworks.md).

## Trois formes {#three-forms}

- `shieldonHandler(options, listener)` enveloppe un écouteur de requêtes
  `node:http`.
- `shieldonMiddleware(options)` est la même chose sous forme de middleware
  connect / Express (`(req, res, next)`).
- `new Shield(options).handle(req, res)` est ce qu'appellent les deux
  précédents, pour tout framework qui vous donne les `req` et `res` de
  Node. La méthode se résout en `true` lorsqu'elle a répondu à la requête, et en
  `false` lorsque la requête poursuit vers votre application.

```ts
import { createServer } from 'node:http';
import { Shield, shieldonHandler, shieldonMiddleware } from 'shieldon';

const options = { firewall, captcha, resolve, counters };

// node:http
createServer(shieldonHandler(options, (req, res) => res.end('Hello'))).listen(3000);

// connect / Express: app.use(middleware)
const middleware = shieldonMiddleware(options);

// Anything else that gives you Node's req and res
const shield = new Shield(options);
createServer(async (req, res) => {
  if (await shield.handle(req, res)) {
    return; // the firewall answered
  }

  res.end('Hello');
}).listen(3001);
```

## Options {#options}

| Option           | Valeur par défaut               | Ce qu'elle fait                                                                                                                                                                                                                                     |
| ---------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firewall`       | (obligatoire)                   | Le `Firewall` qui inspecte chaque requête.                                                                                                                                                                                                          |
| `visitors`       | `new VisitorFactory()`          | Construit le `Visitor` : les proxys de confiance, ou `VisitorFactory.forEdge()`.                                                                                                                                                                    |
| `captcha`        | aucune                          | Le CAPTCHA que résout un visiteur soumis à un défi. Fournissez-le avec `resolve`, ou aucun des deux (un seul lève une erreur) : sans eux, un visiteur soumis à un défi reçoit la page de refus jusqu'à la fin du bannissement.                      |
| `resolve`        | aucune                          | Un `ResolveChallenge` : vérifie la réponse, lève le bannissement temporaire, remet les compteurs à zéro.                                                                                                                                            |
| `challengePath`  | `'/shieldon/challenge'`         | L'adresse à laquelle le formulaire de défi est envoyé. Le middleware répond lui-même à un POST à cet endroit.                                                                                                                                       |
| `challengeLimit` | `{ attempts: 10, seconds: 60 }` | Le nombre d'envois du formulaire de défi qu'un client (une adresse IPv4, ou un /64 IPv6 ; `ipv6Prefix` fixe le nombre de bits) peut faire par fenêtre, comme le `throttle:10,1` du paquet PHP ; au-delà, 429 avec Retry-After. `null` la désactive. |
| `counters`       | un magasin interne au processus | Le `CounterStore` dans lequel la limite de défi est comptée. Passez votre magasin partagé (`SqlCounterStore`, ...) lorsque l'application s'exécute sur plusieurs processus.                                                                         |
| `clock`          | `new SystemClock()`             | L'horloge de la limite de défi.                                                                                                                                                                                                                     |
| `sessionId`      | aucune                          | `(req) => string \| null` : la session du visiteur, pour les filtres de session.                                                                                                                                                                    |
| `locale`         | `'en'`                          | La langue des pages et du CAPTCHA (une valeur ou `(req, res) => value`), qui définit également `dir="rtl"` pour l'arabe, l'hébreu, le persan, ...                                                                                                   |
| `nonce`          | aucune                          | Le nonce Content-Security-Policy de la page (une valeur ou une fonction), placé sur le `<style>` de la page et sur les scripts du CAPTCHA.                                                                                                          |
| `texts`          | anglais                         | Les textes traduits des pages, avec les clés de `PAGE_TEXTS` (une valeur ou une fonction).                                                                                                                                                          |
| `captchaTexts`   | anglais                         | Les textes traduits du CAPTCHA (`image.label`, `pow.working`, ... ; voir `FormOptions`).                                                                                                                                                            |
| `contactUrl`     | aucune                          | Un lien pour un visiteur qui pense que le blocage est une erreur : une URL http(s) ou mailto, ou un chemin ; toute autre valeur lève une erreur.                                                                                                    |
| `showReason`     | `false`                         | Affiche le code de raison (`minutely_limit`, ...) sur les pages et dans le JSON.                                                                                                                                                                    |
| `maxBodyBytes`   | `65536`                         | La taille maximale du formulaire de défi lu ; un formulaire plus volumineux reçoit 413.                                                                                                                                                             |
| `skip`           | aucune                          | `(req) => boolean` : les requêtes que le pare-feu laisse de côté, comme un contrôle de santé.                                                                                                                                                       |
| `onError`        | une simple 500                  | `shieldonHandler` uniquement : ce qu'il faut faire lorsque le pare-feu ou un magasin échoue. `shieldonMiddleware` appelle `next(error)` à la place.                                                                                                 |

## Ce que fait le middleware {#what-the-middleware-does}

- **Le pare-feu échoue en mode fermé.** Lorsqu'un magasin échoue, la
  requête n'est pas laissée passer sans contrôle : `shieldonHandler`
  répond 500 (et écrit le nom et le message de l'erreur, jamais un secret,
  sur la sortie d'erreur standard), le middleware connect transmet l'erreur
  à `next(error)`, et `Shield.handle()` est rejetée avant que quoi que ce
  soit n'ait été envoyé.
- **Le formulaire de défi** est envoyé à `challengePath`, avec un champ
  caché `return` contenant la page demandée. Tout ce qui pourrait sortir du
  site (`//host`, un schéma, une barre oblique inverse) est renvoyé vers
  `/` à la place, de sorte que le formulaire n'est pas une redirection
  ouverte. Un CAPTCHA résolu répond 303 vers cette page (ou
  `{"passed": true, "redirect": ...}` aux clients JSON), une mauvaise
  réponse affiche à nouveau la page avec 422 et un nouveau CAPTCHA, et un
  visiteur banni définitivement reçoit la page de refus sans que le CAPTCHA
  soit vérifié. Le formulaire est lu depuis la requête
  (`application/x-www-form-urlencoded`), ou depuis `req.body` lorsqu'un
  analyseur de corps s'est exécuté avant.
- **Le formulaire de défi est soumis à une limitation de débit.** Chaque
  POST vers `challengePath` est décompté de la `challengeLimit` du client
  (10 par minute par défaut, comme le `throttle:10,1` du paquet PHP), quel
  que soit le pilote CAPTCHA. Sans elle, un solveur automatisé pourrait
  résoudre le défi, être réadmis avec ses compteurs remis à zéro, et
  recommencer, et les pilotes reCAPTCHA et Turnstile appelleraient Google
  ou Cloudflare à chaque envoi. Au-delà de la limite, le client reçoit 429
  avec Retry-After et son envoi n'est pas vérifié. Laissez la limite
  activée ; avec plusieurs processus, passez les `counters` partagés afin
  qu'ils comptent ensemble.
- **Les pages ne sont jamais mises en cache**
  (`Cache-Control: no-store, private`), et n'affichent que
  `Verdict.visibleContext()` : la durée du bannissement et une position
  dans la file d'attente.
- **Une seule fois par requête.** Une requête traverse le pare-feu une
  seule fois, même lorsque deux couches utilisent le middleware.
- **Styles du CAPTCHA.** Les styles d'un pilote qui en possède (le puzzle
  à glissière) sont placés pour vous dans le `<style>` de la page.
- **Exécutez-le en premier**, avant vos routes et vos fichiers statiques,
  et à chaque requête : les sondes de scanners et le pot de miel ne voient
  que ce qui leur parvient.

## Lire le verdict {#reading-the-verdict}

`verdictOf(req)` donne le verdict d'une requête que le pare-feu a laissée
passer, par exemple pour le journaliser ou pour éviter du travail aux
robots de confiance ; il vaut `undefined` pour une requête que le pare-feu
n'a pas inspectée :

```ts
import { verdictOf } from 'shieldon';

const verdict = verdictOf(req);

if (verdict?.reason === 'trusted_bot') {
  // ...
}
```

## Répondre vous-même au verdict {#answering-the-verdict-yourself}

Pour des pages qui vous sont propres, passez-vous du middleware :
construisez le `Visitor` avec une `VisitorFactory`, interrogez le
`Firewall` et répondez au verdict :

```ts
import { createServer } from 'node:http';
import { Action, VisitorFactory } from 'shieldon';

const visitors = new VisitorFactory();

createServer(async (req, res) => {
  const verdict = await firewall.inspect(
    visitors.fromRequest({
      remoteAddress: req.socket.remoteAddress,
      method: req.method,
      url: req.url,
      headers: req.headers,
    }),
  );

  if (!verdict.isAllowed()) {
    res.statusCode = verdict.action === Action.Queue ? 503 : 403;
    res.end(verdict.action === Action.Challenge ? 'Please solve the CAPTCHA.' : 'Access denied.');
    return;
  }

  res.end('Hello');
}).listen(3000);
```

Un visiteur soumis à un défi a besoin d'un formulaire :
`captcha.form(visitor, options)` en fournit les champs, et
`resolve.run(visitor, captcha, input)` vérifie la réponse envoyée, lève le
bannissement temporaire et remet les compteurs à zéro. Limitez vous-même
le débit de ce chemin ; le middleware fait tout cela à votre place.

## Voir aussi {#see-also}

- [Frameworks](frameworks.md).
- [Fonctionnement](how-it-works.md) : les étapes et les verdicts.
- [Configuration](configuration.md#pages-and-translations) : les
  traductions des pages.
