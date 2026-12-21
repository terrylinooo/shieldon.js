# Anfragen für andere Websites sperren

[Gesamte Dokumentation](README.md)

Der [Honeypot](honeypot.md) und die [Scanner-Probes](scanner-probes.md)
sperren einen Client, weil er eine URL aufruft, die kein Besucher Ihrer
Website anfordert. Diese Seite erklärt, warum eine Anfrage, die ein Browser
für eine andere Website gestellt hat, standardmäßig abgelehnt, aber nicht
gesperrt wird, was der Schalter erfasst, der auch solche Anfragen sperrt, und
was er kostet.

## Das Risiko {#the-risk}

Beide Arten von URLs sind öffentlich, daher kann jeder eine davon in eine
Seite einbauen: Ein `<img src="https://your-site/.env">` in einem Forum lässt
den Browser jedes Lesers sie aufrufen, von der Adresse des Lesers aus. Würden
diese Anfragen gesperrt, könnte jede beliebige Seite Ihre Besucher sperren
lassen.

## Was Browser senden {#what-browsers-send}

Browser geben in `Sec-Fetch-Site` an, woher eine Anfrage stammt:

| Wert          | Anfrage                                                               |
| ------------- | --------------------------------------------------------------------- |
| `same-origin` | Von Ihren eigenen Seiten.                                             |
| `none`        | Eine eingetippte Adresse oder ein Lesezeichen.                        |
| `same-site`   | Von einem anderen Origin derselben Site (eine benachbarte Subdomain). |
| `cross-site`  | Von einer beliebigen anderen Website.                                 |

Standardmäßig wird eine Anfrage für eine andere Website oder einen anderen
Origin (`cross-site` oder `same-site`) abgelehnt, sperrt aber niemanden. Jede
Stufe hat einen Schalter, um auch diese zu sperren, `banCrossSite`,
standardmäßig ausgeschaltet:

```ts
import { HoneypotRule, ProbeRule } from 'shieldon';

new HoneypotRule(traps, { banCrossSite: true });
new ProbeRule(probes, { banCrossSite: false }); // the default
```

## Der Schalter {#the-switch}

- **Aus** (Standard): Niemand kann Ihre Besucher sperren lassen, indem er die
  URL einbettet. Der Header stammt allerdings vom Client selbst, daher wird
  ein Scanner, der bei jeder Anfrage `Sec-Fetch-Site: cross-site` mitschickt,
  jedes Mal abgelehnt, aber nie gesperrt.
- **An**: Diese Scanner werden gesperrt, ebenso jeder Besucher, dessen
  Browser von einer Seite dazu gebracht wurde, die URL aufzurufen (ein Bild,
  ein Link-Ping, ein Prefetch, ein angeklickter Link), auf jeder beliebigen
  Website, solange diese Seite online bleibt.

Der Schalter erfasst nur einen naiven Scanner, der `cross-site` fälscht. Einer,
der sendet, was eine eingetippte Adresse sendet (`Sec-Fetch-Site: none` mit
`Sec-Fetch-Dest: document`), wird jedes Mal abgelehnt, aber nie gesperrt,
gleichgültig, wie der Schalter steht: Ein Mensch, der die URL einfügt, sendet
dieselben Header.

## Warum es zwei Schalter gibt {#why-there-are-two-switches}

Die Schalter sind getrennt, weil auch das Risiko verschieden ist. Ein
Probe-Pfad ist allgemein bekannt, sodass jede Seite einen einbetten kann. Eine
Honeypot-Falle ist in Ihren Skripten versteckt, und eine Seite muss erst Ihr
Bundle lesen, um eine zu finden; den Schalter des Honeypots einzuschalten,
kostet daher weniger. Lassen Sie den Schalter der Probes ausgeschaltet, es sei
denn, solche Scanner stören Sie mehr als dieses Risiko.

Ein Browser, der zu alt ist, um `Sec-Fetch-*` zu senden (Safari vor 2023),
wird in beiden Fällen gesperrt, wie ein Scanner.

## Siehe auch {#see-also}

- [Honeypot](honeypot.md#hits-that-do-not-ban): die übrigen Treffer, die der
  Honeypot ohne Sperre ablehnt.
- [Scanner-Probes](scanner-probes.md#hits-that-do-not-ban).
