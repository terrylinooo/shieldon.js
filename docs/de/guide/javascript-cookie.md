# Das JavaScript-Cookie

[Gesamte Dokumentation](README.md)

`CookieFilter` fordert Clients heraus, die kein JavaScript ausführen. Diese
Seite behandelt das Aktivieren, das Skript, das das Cookie setzt, welche
Anfragen es mitsenden (AJAX, Single-Page-Apps, andere Hosts, API-Clients) und
was der Filter nicht aufhält.

## Aktivieren {#turning-it-on}

1. Fügen Sie den Filter zusammen mit den anderen Filtern in die Pipeline ein:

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

2. Geben Sie sein Skript im `<head>` jeder Seite aus, die Sie rendern, vor
   Ihren eigenen Skripten:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   Es handelt sich um ein einziges Inline-Skript, das das Cookie für 30 Tage
   setzt:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

Der Browser sendet das Cookie dann bei jeder Anfrage an denselben Host mit,
einschließlich `fetch`- und XHR-Aufrufen der Seite, sodass diese durchkommen.
Eine Anfrage ohne Cookie wird pro Client gezählt: `limit` solcher Anfragen (5)
innerhalb von `window` Sekunden (einer Stunde) kommen durch, da ein erster
Besuch noch kein Cookie hat; die nächste wird herausgefordert, und der Client
wird wie jeder andere herausgeforderte Besucher gesperrt.

## AJAX und APIs {#ajax-and-apis}

Entscheidend ist, ob der Client das Skript ausgeführt hat, nicht ob die
Anfrage per AJAX erfolgt:

| Anfrage                                                                            | Hat sie das Cookie?                                       |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `fetch` / XHR von einer Seite, die das Skript ausgegeben hat                       | Ja, auf demselben Host.                                   |
| Eine Single-Page-App, deren HTML Ihr Server nicht rendert, auf demselben Host      | Nur wenn die App das Cookie selbst setzt (siehe unten).   |
| Ein Frontend auf einem anderen Host (`app.example.com` ruft `api.example.com` auf) | Nein: Das Cookie wird nur für den Host der Seite gesetzt. |
| curl, mobile Apps, Webhooks, andere Server, API-Clients                            | Nein.                                                     |

Clients ohne Cookie werden nach `limit` Anfragen herausgefordert; einer, der
JSON anfordert, erhält ein 403 `{"message", "action": "challenge"}`, das ein
API-Client nicht lösen kann. Halten Sie Routen für solche Clients daher aus
der Firewall heraus, die diesen Filter ausführt: Binden Sie die Middleware
nur für Ihre Seiten ein, oder geben Sie Ihrer API eine zweite `Firewall`,
deren Pipeline den Filter weglässt. Die Option `skip` der Middleware
(`(req) => boolean`) nimmt Anfragen von allen Stufen aus.

## Ein Frontend, das Ihr Server nicht rendert {#a-front-end-your-server-does-not-render}

Ein Frontend, das Ihr Server nicht rendert (eine statische Single-Page-App),
setzt vor seiner ersten Anfrage dasselbe Cookie, mit `name` und `value` des
Filters:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## Was der Filter nicht aufhält {#what-it-does-not-stop}

Das Cookie enthält kein Geheimnis und kann nicht `HttpOnly` sein, da
JavaScript es schreibt. Ein Bot, der es von Hand setzt, kommt durch: Der
Filter sortiert nur Clients aus, die überhaupt kein Skript ausführen, und der
Frequenzfilter zählt weiterhin alle.

## Siehe auch {#see-also}

- [Funktionsweise](how-it-works.md#filters): die anderen Filter.
- [CAPTCHA-Treiber](captcha.md): was ein herausgeforderter Client sieht.
