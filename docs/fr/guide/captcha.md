# Pilotes CAPTCHA

[Toute la documentation](README.md)

Un visiteur soumis à un défi voit une page contenant un CAPTCHA. Le résoudre
lève son bannissement temporaire et réinitialise les compteurs des filtres, de
sorte que la requête suivante passe. Donnez au middleware un pilote via
`captcha`, avec un `ResolveChallenge` via `resolve`.

## Choisir un pilote {#choosing-a-driver}

| Pilote                     | Ce que fait le visiteur                                                                      | Tiers       |
| -------------------------- | -------------------------------------------------------------------------------------------- | ----------- |
| `ImageCaptcha`             | Saisit les caractères d'une image.                                                           | Aucun.      |
| `ProofOfWorkCaptcha`       | Rien : le navigateur travaille un instant et soumet le formulaire lui-même.                  | Aucun.      |
| `SliderCaptcha`            | Fait glisser une pièce de puzzle dans le vide d'une image (ou utilise les touches fléchées). | Aucun.      |
| `ReCaptcha`, `ReCaptchaV3` | Coche la case de Google, ou rien (la v3 évalue un score en arrière-plan).                    | Google.     |
| `Turnstile`                | Généralement rien ; Cloudflare décide.                                                       | Cloudflare. |

```ts
import { FetchFormPoster, ImageCaptcha, ProofOfWorkCaptcha, SliderCaptcha, Turnstile } from 'shieldon';

const secret = process.env['SHIELDON_CAPTCHA_SECRET'] ?? ''; // at least 16 random bytes

const image = new ImageCaptcha(secret, counters, clock, { length: 6 });
const pow = new ProofOfWorkCaptcha(secret, counters, clock, { maxNumber: 250_000 });
const slider = await SliderCaptcha.create(secret, counters, clock, {
  backgrounds: ['/var/lib/myapp/puzzle.png'],
  cacheDirectory: '/var/cache/myapp/shieldon',
});
const turnstile = new Turnstile(
  new FetchFormPoster({ timeout: 5000 }),
  process.env['TURNSTILE_SITE_KEY'] ?? '',
  process.env['TURNSTILE_SECRET_KEY'] ?? '',
);
```

- L'image et le puzzle à glissière sont dessinés sans aucune bibliothèque
  d'images : une police bitmap et un encodeur PNG reposant sur `node:zlib`. Les
  arrière-plans du puzzle doivent être des fichiers PNG non entrelacés (environ
  deux fois la taille du puzzle suffit largement), sauf si vous passez un
  `codec` : un `SliderImageCodec` reposant sur la bibliothèque d'images que vous
  utilisez déjà, qui lit un arrière-plan JPEG, GIF, WebP ou de tout autre format
  en octets RGBA et peut renvoyer la photo en JPEG :

  ```ts
  import sharp from 'sharp';
  import type { SliderImageCodec } from 'shieldon';

  const codec: SliderImageCodec = {
    decode: async (bytes) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, data };
    },
    encode: async ({ width, height, data }) => ({
      type: 'image/jpeg',
      bytes: await sharp(data, { raw: { width, height, channels: 4 } })
        .jpeg({ quality: 70 })
        .toBuffer(),
    }),
  };

  const slider = await SliderCaptcha.create(secret, counters, clock, {
    backgrounds: ['/var/lib/myapp/puzzle.jpg'],
    codec,
  });
  ```

  Un arrière-plan lu par le codec est décodé une fois par processus et n'est
  pas conservé dans `cacheDirectory`.

- reCAPTCHA et Turnstile vérifient la réponse via `FetchFormPoster`, qui
  repose sur le `fetch` global, avec un délai d'expiration et sans suivre les
  redirections. Avec `ReCaptchaV3`, un visiteur dont le score est inférieur à
  `minScore` (0.5) n'a aucun puzzle de secours ; ne vous fiez donc pas à lui
  seul pour des pages que les utilisateurs doivent pouvoir atteindre.
- Chaque envoi d'une réponse reCAPTCHA ou Turnstile coûte une requête vers
  Google ou Cloudflare. La limite de défis du middleware (10 envois par minute
  et par client par défaut) empêche un client d'inonder le fournisseur via le
  chemin du défi ; ne la désactivez pas avec ces pilotes. Si vous traitez le
  formulaire du défi avec votre propre code plutôt qu'avec le middleware,
  placez une limitation de débit devant.
- Les scripts des fournisseurs doivent être autorisés par votre
  Content-Security-Policy ; transmettez le nonce de la page au middleware via
  `nonce`.

## Jetons auto-hébergés {#self-hosted-tokens}

Les trois pilotes auto-hébergés ne conservent aucune session : le formulaire
transporte un jeton lié à l'adresse IP du visiteur, valable pour un seul essai
et consommé dans le magasin de compteurs, et signé avec le secret que vous leur
fournissez. Sur plusieurs serveurs, chacun doit disposer du même secret et du
même magasin de compteurs.

## Preuve de travail {#proof-of-work}

La page publie le SHA-256 d'un sel aléatoire et d'un nombre secret, et un
script dans le navigateur teste des nombres jusqu'à le trouver, puis soumet le
formulaire ; le serveur vérifie la réponse avec un seul hachage. Le script est
intégré directement dans la page ; il n'y a ni fichier externe, ni cookie, ni
suivi.

Ce qu'elle prouve, c'est que le client exécute JavaScript ; consommer du CPU
n'est pas l'objectif. Un solveur automatisé ne paie que quelques millisecondes
par jeton, et la résolution lève le défi. La limite de défis du middleware (10
envois par minute et par client par défaut ; `challengeLimit` dans
[les options du middleware](middleware.md#options)) plafonne la fréquence à
laquelle un scraper peut le faire ; pour aller plus loin, utilisez l'image,
Turnstile ou reCAPTCHA. `maxNumber` règle la difficulté (de 1 000 à
10 000 000) ; avec la valeur par défaut de 250 000, le pire cas est d'environ
0,3 seconde dans un navigateur sur ordinateur et de 1 à 3 secondes sur un
téléphone.

## Puzzle à glissière {#slider-puzzle}

Une encoche en forme de pièce de puzzle est découpée dans une image, et le
visiteur y fait glisser la pièce à la souris, au doigt ou au stylet, ou la
déplace avec les touches fléchées avant d'appuyer sur Entrée. Son avantage par
rapport à l'image est l'ergonomie sur écran tactile, rien de plus : un script
qui devine à l'aveugle réussit environ 5 % de ses essais, l'encoche peut être
trouvée par correspondance de modèle, et les vérifications du glissement sont
effectuées par le navigateur du visiteur. Ce qui freine un script, c'est la
**limite d'erreurs** : après `maxMisses` mauvaises réponses (3), un client
attend jusqu'à `missWindow` secondes (600). Toutes les personnes derrière une
même adresse y forment un seul client, de sorte qu'un visiteur sur une adresse
partagée peut être bloqué par les erreurs d'un autre ; `maxMisses: 0` désactive
la limite.

Le pilote possède ses propres styles (`hasStyles(captcha)`) ; le middleware
les place dans la balise `<style>` de sa page. Une copie de chaque arrière-plan
mise à l'échelle au double du puzzle est conservée dans le processus et, avec
`cacheDirectory`, sur disque, lisible uniquement par son propriétaire.

## Traductions {#translations}

Les textes de chaque pilote sont indexés par pilote (`noscript`, `image.label`,
`pow.working`, `slider.hint`, ... voir `FormOptions`) ; transmettez les
traductions via l'option `captchaTexts` du middleware, et la langue via
`locale`.

## Votre propre pilote {#your-own-driver}

Implémentez `CaptchaInterface` : `form(visitor, options)` renvoie les champs du
formulaire en HTML (chaque valeur échappée), `verify(visitor, input)` indique si
les champs envoyés le résolvent ; l'une ou l'autre peut être asynchrone. Toute
erreur doit être un échec, jamais une réussite. Un pilote dont le formulaire a
besoin de styles possède aussi une méthode `styles()`.

## Voir aussi {#see-also}

- [Le middleware](middleware.md#what-the-middleware-does) : le formulaire du défi.
- [Fonctionnement](how-it-works.md#verdicts).
