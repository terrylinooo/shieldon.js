# The JavaScript cookie

[All documentation](README.md)

`CookieFilter` challenges clients that run no JavaScript. This page
covers turning it on, the script that sets the cookie, which requests
carry it (AJAX, single-page apps, other hosts, API clients) and what the
filter does not stop.

## Turning it on

1. Put the filter in the pipeline, with the other filters:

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

2. Print its script in the `<head>` of every page you render, before
   your own scripts:

   ```ts
   const head = cookieFilter.script(); // or cookieFilter.script(nonce) with a Content-Security-Policy nonce
   ```

   It is one inline script, which sets the cookie for 30 days:

   <!-- prettier-ignore -->
   ```html
   <script>document.cookie="ssjd=1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>
   ```

The browser then sends the cookie with every request to the same host,
including `fetch` and XHR calls from the page, so they pass. A request
without it is counted per client: `limit` of them (5) within `window`
seconds (an hour) pass, since a first visit has no cookie yet; the next
one is challenged, and the client is banned like any other challenged
visitor.

## AJAX and APIs

What matters is whether the client ran the script, not whether the
request is AJAX:

| Request                                                                    | Has the cookie?                                 |
| -------------------------------------------------------------------------- | ----------------------------------------------- |
| `fetch` / XHR from a page that printed the script                          | Yes, on the same host.                          |
| A single-page app whose HTML your server does not render, on the same host | Only if the app sets the cookie itself (below). |
| A front-end on another host (`app.example.com` calling `api.example.com`)  | No: the cookie is set for the page's host only. |
| curl, mobile apps, webhooks, other servers, API clients                    | No.                                             |

Clients without the cookie are challenged after `limit` requests; one
that asks for JSON gets a 403 `{"message", "action": "challenge"}`, which
an API client cannot solve. So keep routes for such clients out of the
firewall that runs this filter: mount the middleware on your pages only,
or give your API a second `Firewall` whose pipeline leaves the filter
out. The middleware's `skip` option (`(req) => boolean`) leaves requests
out of every stage.

## A front-end your server does not render

A front-end your server does not render (a static single-page app) sets
the same cookie before its first request, with the filter's `name` and
`value`:

```js
document.cookie = 'ssjd=1; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
```

## What it does not stop

The cookie carries no secret and cannot be `HttpOnly`, since JavaScript
writes it. A bot that sets it by hand passes: the filter only weeds out
clients that run no script at all, and the frequency filter still counts
everyone.

## See also

- [How it works](how-it-works.md#filters): the other filters.
- [CAPTCHA drivers](captcha.md): what a challenged client sees.
