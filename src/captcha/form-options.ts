import { entriesOf } from '../support/entries.js';

/** How a CAPTCHA renders its form (PHP named arguments). */
export interface FormOptionsInit {
  /** A language tag such as "zh_TW" or "zh-TW"; anything else becomes "en". */
  locale?: string;
  /** The page's Content-Security-Policy nonce, or null for none. */
  nonce?: string | null;
  /** Translated texts by key. */
  text?: Readonly<Record<string, string>> | ReadonlyMap<string, string>;
  /**
   * The visitor's last answer failed: a driver that sends the form by
   * itself waits for the visitor instead, so a check that keeps failing
   * does not loop.
   */
  retry?: boolean;
}

/**
 * How a CAPTCHA renders its form: the visitor's language, the page's
 * Content-Security-Policy nonce, the translated texts and whether the
 * visitor's last try failed.
 *
 * Text keys are prefixed with the driver that shows them, so a new
 * driver only needs entries in the language files: `noscript` (shared:
 * shown when a CAPTCHA needs JavaScript and it is off), `image.label`
 * and `image.alt` (the image CAPTCHA's field label and alternative
 * text), `pow.blocked`, `pow.working`, `pow.done`, `pow.ready` and
 * `pow.failed` (the proof-of-work status before its script runs, while
 * it works, once it submits, once it waits for the visitor and when it
 * could not finish), `slider.blocked`, `slider.hint`, `slider.track`,
 * `slider.done`, `slider.ready`, `slider.alt`, `slider.handle`,
 * `slider.refresh` and `slider.locked` (the slider puzzle's status before
 * its script runs, its keyboard hint, the text in its track, the two
 * finishing texts, the picture's alternative text, the names of the
 * handle and the refresh button, and the miss limit's message, whose
 * :minutes the driver fills in). A driver of your own uses a prefix of
 * its own. Missing keys fall back to the driver's English.
 *
 * `retry` matters to drivers that send the form by themselves (the
 * proof-of-work check). The image CAPTCHA and the providers' widgets
 * never do: the visitor sends the form, on every page, so they need
 * nothing different after a failed try.
 */
export class FormOptions {
  /** The language as a BCP 47 tag, such as "en" or "zh-TW". */
  readonly locale: string;

  readonly nonce: string | null;

  readonly retry: boolean;

  private readonly texts: ReadonlyMap<string, string>;

  constructor(options: FormOptionsInit = {}) {
    const locale = (options.locale ?? 'en').replaceAll('_', '-');

    this.locale = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale) ? locale : 'en';
    this.nonce = options.nonce ?? null;
    this.retry = options.retry ?? false;
    this.texts = new Map(entriesOf(options.text ?? {}));
    Object.freeze(this);
  }

  text(key: string, defaultText: string): string {
    return this.texts.get(key) ?? defaultText;
  }
}
