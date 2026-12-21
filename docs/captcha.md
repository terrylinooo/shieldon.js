# CAPTCHA drivers

[All documentation](README.md)

A challenged visitor sees a page with a CAPTCHA. Solving it lifts their
temporary ban and starts the filter counts over, so the next request goes
through. Give the middleware a driver as `captcha`, with a
`ResolveChallenge` as `resolve`.

## Choosing a driver

| Driver                     | What the visitor does                                                    | Third party |
| -------------------------- | ------------------------------------------------------------------------ | ----------- |
| `ImageCaptcha`             | Types the characters of an image.                                        | None.       |
| `ProofOfWorkCaptcha`       | Nothing: the browser works for a moment and submits the form itself.     | None.       |
| `SliderCaptcha`            | Drags a puzzle piece into the gap of a picture (or uses the arrow keys). | None.       |
| `ReCaptcha`, `ReCaptchaV3` | Ticks Google's checkbox, or nothing (v3 scores in the background).       | Google.     |
| `Turnstile`                | Usually nothing; Cloudflare decides.                                     | Cloudflare. |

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

- The image and the slider puzzle are drawn without any image library: a
  bitmap font and a PNG encoder over `node:zlib`. Slider backgrounds must
  be PNG files that are not interlaced (about twice the puzzle's size is
  plenty), unless you pass a `codec`: a `SliderImageCodec` over the image
  library you already use, which reads JPEG, GIF, WebP or any other
  background into RGBA bytes and may send the photo back as JPEG:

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

  A background the codec reads is decoded once per process and not kept
  in `cacheDirectory`.

- reCAPTCHA and Turnstile verify through `FetchFormPoster` over the global
  `fetch`, with a timeout and redirects refused. With `ReCaptchaV3`, a
  visitor scored under `minScore` (0.5) has no puzzle to fall back on, so
  do not rely on it alone for pages people must reach.
- Each post of a reCAPTCHA or Turnstile answer costs one request to
  Google or Cloudflare. The middleware's challenge limit (10 posts a
  minute per client by default) keeps a client from flooding the provider
  through the challenge path; do not turn it off with these drivers. If
  you answer the challenge form with your own code instead of the
  middleware, put a rate limit in front of it.
- The providers' scripts must be allowed by your Content-Security-Policy;
  pass the page's nonce to the middleware as `nonce`.

## Self-hosted tokens

The three self-hosted drivers keep no session: the form carries a token
bound to the visitor's IP, good for one try and spent in the counter
store, and signed with the secret you give them. On several servers, each
needs the same secret and the same counter store.

## Proof of work

The page publishes the SHA-256 of a random salt and a secret number, and a
script in the browser tries numbers until it finds it, then submits the
form; the server checks the answer with one hash. The script is inlined in
the page; there is no external file, cookie or tracking.

What it proves is that the client runs JavaScript; burning CPU is not the
point. A scripted solver pays a few milliseconds per token, and solving
lifts the challenge. The middleware's challenge limit (10 posts a minute
per client by default; `challengeLimit` in
[the middleware's options](without-a-framework.md#the-middleware)) caps
how often a scraper can do that; for more, use the image, Turnstile or
reCAPTCHA. `maxNumber` sets the difficulty (1,000 to
10,000,000); at the default, 250,000, the worst case is about 0.3 seconds
in a desktop browser and 1 to 3 seconds on a phone.

## Slider puzzle

A jigsaw-shaped gap is cut out of a picture, and the visitor drags the
piece into it with a mouse, a finger or a pen, or moves it with the arrow
keys and presses Enter. Its upside over the image is usability on touch
screens, nothing more: a script that guesses blindly passes about 5% of
its tries, the gap can be found by template matching, and the drag checks
are made by the visitor's browser. What holds a script back is the
**miss limit**: after `maxMisses` wrong answers (3) a client waits up to
`missWindow` seconds (600). Everyone behind one address is one client
there, so a visitor on a shared address can be locked out by another's
misses; `maxMisses: 0` turns the limit off.

The driver has styles of its own (`hasStyles(captcha)`); the middleware
puts them in its page's `<style>`. A copy of each background scaled to
twice the puzzle is kept in the process and, with `cacheDirectory`, on
disk, readable by its owner alone.

## Translations

Every driver's texts are keyed by driver (`noscript`, `image.label`,
`pow.working`, `slider.hint`, ... see `FormOptions`); pass translations as
the middleware's `captchaTexts`, and its language as `locale`.

## Your own driver

Implement `CaptchaInterface`: `form(visitor, options)` returns the form's
fields as HTML (every value escaped), `verify(visitor, input)` whether
the posted fields solve it; either may be async. Any error must be a
failure, never a pass. A driver whose form needs styles also has a
`styles()` method.

## See also

- [Without a framework](without-a-framework.md#the-middleware): the challenge form.
- [How it works](how-it-works.md#verdicts).
