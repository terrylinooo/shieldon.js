# Il cookie JavaScript

[Tutta la documentazione](README.md)

`CookieFilter` sfida i client che non eseguono JavaScript. Questa pagina
spiega come attivarlo, lo script che imposta il cookie, quali richieste lo
trasportano (AJAX, single-page app, altri host, client API) e cosa il
filtro non ferma.

## Attivazione {#turning-it-on}

1. Inserisci il filtro nella pipeline, insieme agli altri filtri:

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

2. Stampa il suo script nell'`<head>` di ogni pagina che generi, prima dei
   tuoi script:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   È un unico script inline, che imposta il cookie per 30 giorni:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

Da quel momento il browser invia il cookie con ogni richiesta verso lo
stesso host, comprese le chiamate `fetch` e XHR della pagina, che quindi
passano. Le richieste senza cookie vengono contate per client: `limit` di
esse (5) entro `window` secondi (un'ora) passano, poiché una prima visita
non ha ancora il cookie; la successiva viene sfidata e il client viene
bannato come qualsiasi altro visitatore sfidato.

## AJAX e API {#ajax-and-apis}

Ciò che conta è se il client ha eseguito lo script, non se la richiesta è
AJAX:

| Richiesta                                                                            | Ha il cookie?                                               |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `fetch` / XHR da una pagina che ha stampato lo script                                | Sì, sullo stesso host.                                      |
| Una single-page app il cui HTML non viene generato dal tuo server, sullo stesso host | Solo se l'app imposta il cookie da sé (vedi sotto).         |
| Un front-end su un altro host (`app.example.com` che chiama `api.example.com`)       | No: il cookie viene impostato solo per l'host della pagina. |
| curl, app mobili, webhook, altri server, client API                                  | No.                                                         |

I client senza cookie vengono sfidati dopo `limit` richieste; uno che
chiede JSON riceve un 403 `{"message", "action": "challenge"}`, che un
client API non può risolvere. Tieni quindi le rotte per questi client fuori
dal firewall che esegue questo filtro: monta il middleware solo sulle tue
pagine, oppure fornisci alla tua API un secondo `Firewall` la cui pipeline
esclude il filtro. L'opzione `skip` del middleware (`(req) => boolean`)
esclude le richieste da tutte le fasi.

## Un front-end non generato dal tuo server {#a-front-end-your-server-does-not-render}

Un front-end non generato dal tuo server (una single-page app statica)
imposta lo stesso cookie prima della sua prima richiesta, con il `name` e
il `value` del filtro:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## Cosa non ferma {#what-it-does-not-stop}

Il cookie non contiene alcun segreto e non può essere `HttpOnly`, poiché è
JavaScript a scriverlo. Un bot che lo imposta a mano passa: il filtro
scarta solo i client che non eseguono alcuno script, e il filtro di
frequenza continua a contare tutti.

## Vedi anche {#see-also}

- [Come funziona](how-it-works.md#filters): gli altri filtri.
- [Driver CAPTCHA](captcha.md): cosa vede un client sfidato.
