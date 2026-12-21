# Driver CAPTCHA

[Tutta la documentazione](README.md)

Un visitatore sottoposto a sfida vede una pagina con un CAPTCHA.
Risolverlo rimuove il ban temporaneo e azzera i conteggi dei filtri,
così la richiesta successiva passa. Passa al middleware un driver come
`captcha`, insieme a un `ResolveChallenge` come `resolve`.

## Scegliere un driver {#choosing-a-driver}

| Driver                     | Cosa fa il visitatore                                                                         | Terze parti |
| -------------------------- | --------------------------------------------------------------------------------------------- | ----------- |
| `ImageCaptcha`             | Digita i caratteri di un'immagine.                                                            | Nessuna.    |
| `ProofOfWorkCaptcha`       | Nulla: il browser lavora per un istante e invia il modulo da solo.                            | Nessuna.    |
| `SliderCaptcha`            | Trascina un tassello del puzzle nello spazio mancante di un'immagine (o usa i tasti freccia). | Nessuna.    |
| `ReCaptcha`, `ReCaptchaV3` | Seleziona la casella di Google, oppure nulla (v3 assegna un punteggio in background).         | Google.     |
| `Turnstile`                | Di solito nulla; decide Cloudflare.                                                           | Cloudflare. |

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

- L'immagine e il puzzle a scorrimento vengono disegnati senza alcuna
  libreria grafica: un font bitmap e un encoder PNG basato su
  `node:zlib`. Gli sfondi del puzzle a scorrimento devono essere file PNG non
  interlacciati (circa il doppio della dimensione del puzzle è più che
  sufficiente), a meno che tu non passi un `codec`: un `SliderImageCodec`
  basato sulla libreria grafica che già usi, che legge JPEG, GIF, WebP o
  qualsiasi altro sfondo in byte RGBA e può restituire la foto come JPEG:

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

  Uno sfondo letto dal codec viene decodificato una volta per processo e
  non viene conservato in `cacheDirectory`.

- reCAPTCHA e Turnstile eseguono la verifica tramite `FetchFormPoster`,
  basato sul `fetch` globale, con un timeout e i redirect rifiutati. Con
  `ReCaptchaV3`, un visitatore con punteggio inferiore a `minScore` (0.5)
  non ha alcun puzzle di riserva, quindi non affidarti esclusivamente a
  esso per pagine che le persone devono poter raggiungere.
- Ogni invio di una risposta reCAPTCHA o Turnstile costa una richiesta a
  Google o a Cloudflare. Il limite di sfida del middleware (per
  impostazione predefinita 10 invii al minuto per client) impedisce a un
  client di inondare il provider attraverso il percorso di sfida;
  non disattivarlo con questi driver. Se gestisci il modulo di sfida
  con il tuo codice anziché con il middleware, mettici davanti un rate
  limit.
- Gli script dei provider devono essere consentiti dalla tua
  Content-Security-Policy; passa il nonce della pagina al middleware come
  `nonce`.

## Token self-hosted {#self-hosted-tokens}

I tre driver self-hosted non mantengono alcuna sessione: il modulo
contiene un token legato all'IP del visitatore, valido per un solo
tentativo e consumato nello store dei contatori, e firmato con il secret
che fornisci loro. Su più server, ognuno ha bisogno dello stesso secret e
dello stesso store dei contatori.

## Proof of work {#proof-of-work}

La pagina pubblica lo SHA-256 di un salt casuale e di un numero segreto,
e uno script nel browser prova i numeri finché non lo trova, quindi
invia il modulo; il server controlla la risposta con un solo hash. Lo
script è incorporato nella pagina; non ci sono file esterni, cookie né
tracciamento.

Ciò che dimostra è che il client esegue JavaScript; consumare CPU non è
lo scopo. Un risolutore automatico paga pochi millisecondi per token, e
la risoluzione rimuove la sfida. Il limite di sfida del middleware
(per impostazione predefinita 10 invii al minuto per client;
`challengeLimit` nelle [opzioni del middleware](middleware.md#options))
limita la frequenza con cui uno scraper può farlo; per una protezione
maggiore, usa l'immagine, Turnstile o reCAPTCHA. `maxNumber` imposta la
difficoltà (da 1.000 a 10.000.000); con il valore predefinito, 250.000,
il caso peggiore è di circa 0,3 secondi in un browser desktop e da 1 a 3
secondi su un telefono.

## Puzzle a scorrimento {#slider-puzzle}

Da un'immagine viene ritagliato uno spazio a forma di tassello di
puzzle, e il visitatore vi trascina il pezzo con il mouse, un dito o una
penna, oppure lo sposta con i tasti freccia e preme Invio. Il suo
vantaggio rispetto all'immagine è l'usabilità sui touch screen, niente
di più: uno script che tira a indovinare supera circa il 5% dei
tentativi, lo spazio può essere individuato tramite template matching e
i controlli sul trascinamento vengono eseguiti dal browser del
visitatore. Ciò che frena uno script è il **limite di errori**: dopo
`maxMisses` risposte sbagliate (3) un client attende fino a `missWindow`
secondi (600). Tutti coloro che si trovano dietro un unico indirizzo
contano lì come un solo client, quindi un visitatore su un indirizzo
condiviso può essere bloccato dagli errori di un altro; `maxMisses: 0`
disattiva il limite.

Il driver ha stili propri (`hasStyles(captcha)`); il middleware li
inserisce nel `<style>` della sua pagina. Una copia di ogni sfondo
scalata al doppio del puzzle viene conservata nel processo e, con
`cacheDirectory`, su disco, leggibile solo dal proprietario.

## Traduzioni {#translations}

I testi di ogni driver sono indicizzati per driver (`noscript`,
`image.label`, `pow.working`, `slider.hint`, ... vedi `FormOptions`);
passa le traduzioni come `captchaTexts` del middleware, e la lingua come
`locale`.

## Il tuo driver {#your-own-driver}

Implementa `CaptchaInterface`: `form(visitor, options)` restituisce i
campi del modulo come HTML (con ogni valore sottoposto a escape),
`verify(visitor, input)` indica se i campi inviati lo risolvono;
entrambi possono essere asincroni. Qualsiasi errore deve essere un
fallimento, mai un superamento. Un driver il cui modulo necessita di
stili ha anche un metodo `styles()`.

## Vedi anche {#see-also}

- [Il middleware](middleware.md#what-the-middleware-does): il modulo di sfida.
- [Come funziona](how-it-works.md#verdicts).
