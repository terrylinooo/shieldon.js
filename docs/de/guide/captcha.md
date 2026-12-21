# CAPTCHA-Treiber

[Gesamte Dokumentation](README.md)

Ein herausgeforderter Besucher sieht eine Seite mit einem CAPTCHA. Das
Lösen hebt seine temporäre Sperre auf und setzt die Filterzähler zurück,
sodass die nächste Anfrage durchgeht. Übergeben Sie der Middleware einen
Treiber als `captcha` und eine `ResolveChallenge` als `resolve`.

## Einen Treiber wählen {#choosing-a-driver}

| Treiber                    | Was der Besucher tut                                                           | Drittanbieter |
| -------------------------- | ------------------------------------------------------------------------------ | ------------- |
| `ImageCaptcha`             | Tippt die Zeichen eines Bildes ab.                                             | Keiner.       |
| `ProofOfWorkCaptcha`       | Nichts: Der Browser rechnet kurz und sendet das Formular selbst ab.            | Keiner.       |
| `SliderCaptcha`            | Zieht ein Puzzleteil in die Lücke eines Bildes (oder nutzt die Pfeiltasten).   | Keiner.       |
| `ReCaptcha`, `ReCaptchaV3` | Hakt Googles Kontrollkästchen ab oder tut nichts (v3 bewertet im Hintergrund). | Google.       |
| `Turnstile`                | Meistens nichts; Cloudflare entscheidet.                                       | Cloudflare.   |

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

- Das Bild und das Slider-Puzzle werden ganz ohne Bildbibliothek
  gezeichnet: mit einer Bitmap-Schrift und einem PNG-Encoder auf Basis von
  `node:zlib`. Slider-Hintergründe müssen PNG-Dateien ohne Interlacing
  sein (etwa die doppelte Größe des Puzzles reicht völlig aus), es sei
  denn, Sie übergeben einen `codec`: einen `SliderImageCodec` auf Basis der
  Bildbibliothek, die Sie ohnehin verwenden. Er liest JPEG, GIF, WebP oder
  jeden anderen Hintergrund in RGBA-Bytes ein und kann das Foto als JPEG
  zurückgeben:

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

  Ein Hintergrund, den der Codec liest, wird einmal pro Prozess dekodiert
  und nicht in `cacheDirectory` abgelegt.

- reCAPTCHA und Turnstile prüfen über `FetchFormPoster` mit dem globalen
  `fetch`, mit einem Timeout und ohne Weiterleitungen zu folgen. Bei
  `ReCaptchaV3` gibt es für einen Besucher mit einem Score unter
  `minScore` (0.5) kein Ausweich-Puzzle; verlassen Sie sich daher bei
  Seiten, die Menschen unbedingt erreichen müssen, nicht allein darauf.
- Jedes Absenden einer reCAPTCHA- oder Turnstile-Antwort kostet eine
  Anfrage an Google bzw. Cloudflare. Das Challenge-Limit der Middleware
  (standardmäßig 10 Absendungen pro Minute und Client) verhindert, dass
  ein Client den Anbieter über den Challenge-Pfad überflutet; schalten Sie
  es bei diesen Treibern nicht ab. Wenn Sie das Challenge-Formular mit
  eigenem Code statt mit der Middleware beantworten, schalten Sie ein
  Rate-Limit davor.
- Die Skripte der Anbieter müssen durch Ihre Content-Security-Policy
  erlaubt sein; übergeben Sie die Nonce der Seite als `nonce` an die
  Middleware.

## Selbst gehostete Token {#self-hosted-tokens}

Die drei selbst gehosteten Treiber führen keine Session: Das Formular
trägt ein Token, das an die IP des Besuchers gebunden ist, für einen
einzigen Versuch gilt, im Zähler-Store verbraucht wird und mit dem
Secret signiert ist, das Sie ihnen übergeben. Auf mehreren Servern
benötigt jeder dasselbe Secret und denselben Zähler-Store.

## Proof of Work {#proof-of-work}

Die Seite veröffentlicht den SHA-256-Hash aus einem zufälligen Salt und
einer geheimen Zahl, und ein Skript im Browser probiert Zahlen durch, bis
es sie findet, und sendet dann das Formular ab; der Server prüft die
Antwort mit einem einzigen Hash. Das Skript ist direkt in die Seite
eingebettet; es gibt keine externe Datei, kein Cookie und kein Tracking.

Bewiesen wird damit, dass der Client JavaScript ausführt; CPU-Zeit zu
verbrennen ist nicht der Zweck. Ein skriptgesteuerter Löser zahlt ein paar
Millisekunden pro Token, und das Lösen hebt die Challenge auf. Das
Challenge-Limit der Middleware (standardmäßig 10 Absendungen pro Minute
und Client; `challengeLimit` in
[den Optionen der Middleware](middleware.md#options)) begrenzt, wie oft
ein Scraper das tun kann; für mehr Schutz verwenden Sie das Bild,
Turnstile oder reCAPTCHA. `maxNumber` legt die Schwierigkeit fest (1.000
bis 10.000.000); beim Standardwert von 250.000 dauert es im ungünstigsten
Fall etwa 0,3 Sekunden in einem Desktop-Browser und 1 bis 3 Sekunden auf
einem Smartphone.

## Slider-Puzzle {#slider-puzzle}

Aus einem Bild wird eine Lücke in Form eines Puzzleteils ausgeschnitten,
und der Besucher zieht das Teil mit Maus, Finger oder Stift hinein oder
bewegt es mit den Pfeiltasten und drückt die Eingabetaste. Sein Vorteil
gegenüber dem Bild ist die Bedienbarkeit auf Touchscreens, mehr nicht:
Ein Skript, das blind rät, besteht etwa 5 % seiner Versuche, die Lücke
lässt sich per Template-Matching finden, und die Prüfungen des Ziehens
nimmt der Browser des Besuchers vor. Was ein Skript aufhält, ist das
**Fehlerlimit**: Nach `maxMisses` falschen Antworten (3) wartet ein Client
bis zu `missWindow` Sekunden (600). Alle hinter einer Adresse gelten dort
als ein Client, sodass ein Besucher an einer gemeinsam genutzten Adresse
durch die Fehlversuche eines anderen ausgesperrt werden kann;
`maxMisses: 0` schaltet das Limit ab.

Der Treiber bringt eigene Styles mit (`hasStyles(captcha)`); die
Middleware setzt sie in das `<style>` ihrer Seite. Eine auf die doppelte
Puzzlegröße skalierte Kopie jedes Hintergrunds wird im Prozess und, mit
`cacheDirectory`, auf der Festplatte gehalten, nur für ihren Eigentümer
lesbar.

## Übersetzungen {#translations}

Die Texte jedes Treibers sind nach Treiber geschlüsselt (`noscript`,
`image.label`, `pow.working`, `slider.hint`, ... siehe `FormOptions`);
übergeben Sie Übersetzungen als `captchaTexts` der Middleware und deren
Sprache als `locale`.

## Ein eigener Treiber {#your-own-driver}

Implementieren Sie `CaptchaInterface`: `form(visitor, options)` gibt die
Felder des Formulars als HTML zurück (jeder Wert maskiert),
`verify(visitor, input)` gibt an, ob die abgesendeten Felder es lösen;
beide dürfen asynchron sein. Jeder Fehler muss als Fehlschlag gelten,
niemals als Erfolg. Ein Treiber, dessen Formular Styles benötigt, hat
zusätzlich eine Methode `styles()`.

## Siehe auch {#see-also}

- [Die Middleware](middleware.md#what-the-middleware-does): das Challenge-Formular.
- [Funktionsweise](how-it-works.md#verdicts).
