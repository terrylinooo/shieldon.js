# Le cookie JavaScript

[Toute la documentation](README.md)

`CookieFilter` soumet à un défi les clients qui n'exécutent pas JavaScript.
Cette page couvre son activation, le script qui définit le cookie, les requêtes
qui le transportent (AJAX, applications monopages, autres hôtes, clients API)
et ce que le filtre ne bloque pas.

## Activation {#turning-it-on}

1. Placez le filtre dans le pipeline, avec les autres filtres :

   ```ts
   import { CookieFilter } from 'shieldon';

   const cookieFilter = new CookieFilter(counters, clock); // { name: 'ssjd', value: '1', limit: 5, window: 3600 }

   const pipeline = new InspectionPipeline([
     new IpRule({ allow: config.ipAllow }),
     new RuleListRule(rules, clock),
     // ... the other rules and filters
     cookieFilter,
   ]);
   ```

2. Affichez son script dans le `<head>` de chaque page que vous générez, avant
   vos propres scripts :

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   Il s'agit d'un unique script en ligne, qui définit le cookie pour 30 jours :

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

Le navigateur envoie ensuite le cookie avec chaque requête vers le même hôte, y
compris les appels `fetch` et XHR émis par la page, qui passent donc. Une
requête sans le cookie est comptée par client : `limit` d'entre elles (5) en
`window` secondes (une heure) passent, puisqu'une première visite n'a pas
encore de cookie ; la suivante est soumise à un défi, et le client est banni
comme n'importe quel autre visiteur soumis à un défi.

## AJAX et API {#ajax-and-apis}

Ce qui compte, c'est que le client ait exécuté le script, et non que la requête
soit de l'AJAX :

| Requête                                                                             | Porte le cookie ?                                                         |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `fetch` / XHR depuis une page qui a affiché le script                               | Oui, sur le même hôte.                                                    |
| Une application monopage dont votre serveur ne génère pas le HTML, sur le même hôte | Seulement si l'application définit elle-même le cookie (voir ci-dessous). |
| Un front-end sur un autre hôte (`app.example.com` appelant `api.example.com`)       | Non : le cookie n'est défini que pour l'hôte de la page.                  |
| curl, applications mobiles, webhooks, autres serveurs, clients API                  | Non.                                                                      |

Les clients sans le cookie sont soumis à un défi après `limit` requêtes ; un
client qui demande du JSON reçoit une réponse 403
`{"message", "action": "challenge"}`, qu'un client API ne peut pas résoudre.
Tenez donc les routes destinées à de tels clients à l'écart du pare-feu qui
exécute ce filtre : montez le middleware sur vos pages uniquement, ou donnez à
votre API un second `Firewall` dont le pipeline omet le filtre. L'option `skip`
du middleware (`(req) => boolean`) soustrait des requêtes à toutes les étapes.

## Un front-end que votre serveur ne génère pas {#a-front-end-your-server-does-not-render}

Un front-end que votre serveur ne génère pas (une application monopage
statique) définit le même cookie avant sa première requête, avec le `name` et
la `value` du filtre :

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## Ce qu'il ne bloque pas {#what-it-does-not-stop}

Le cookie ne contient aucun secret et ne peut pas être `HttpOnly`, puisque
c'est JavaScript qui l'écrit. Un robot qui le définit à la main passe : le
filtre n'écarte que les clients qui n'exécutent aucun script, et le filtre de
fréquence continue de compter tout le monde.

## Voir aussi {#see-also}

- [Fonctionnement](how-it-works.md#filters) : les autres filtres.
- [Pilotes CAPTCHA](captcha.md) : ce que voit un client soumis à un défi.
