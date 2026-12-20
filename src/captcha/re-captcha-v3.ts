import type { FormPoster } from '../contracts/form-poster.js';
import { InvalidArgumentError } from '../errors.js';
import type { Visitor } from '../inspection/visitor.js';
import { rawUrlEncode } from '../support/php.js';
import type { CaptchaInput, CaptchaInterface } from './captcha-interface.js';
import type { FormOptions } from './form-options.js';
import { Html } from './html.js';
import { ReCaptcha } from './re-captcha.js';
import { SiteVerification } from './site-verification.js';

/** The settings of a ReCaptchaV3 (PHP named arguments). */
export interface ReCaptchaV3Options {
  /** The lowest score that passes, from 0 to 1; 0.5 by default. */
  minScore?: number;
  /** The action the token must be made for: letters, digits, "_" and "/"; "shieldon_challenge" by default. */
  action?: string;
}

/**
 * Google reCAPTCHA v3: no puzzle, Google scores the visitor from 0.0 (a
 * bot) to 1.0 (a person) when they submit the form.
 *
 * A token passes when Google confirms it, it was made for `action` and
 * its score is at least `minScore`. A visitor scored below the threshold
 * has no puzzle to fall back on and stays challenged; prefer reCAPTCHA
 * v2 or Turnstile when that matters. The Content-Security-Policy needs
 * the same sources as reCAPTCHA v2, and the page's nonce for the inline
 * script.
 */
export class ReCaptchaV3 implements CaptchaInterface {
  private readonly verification: SiteVerification;

  private readonly minScore: number;

  private readonly action: string;

  /**
   * @throws {InvalidArgumentError} when a key is empty, the score is
   *   outside 0 to 1 or the action is not made of letters, digits, "_" and "/".
   */
  constructor(
    poster: FormPoster,
    private readonly siteKey: string,
    secretKey: string,
    options: ReCaptchaV3Options = {},
  ) {
    const minScore = options.minScore ?? 0.5;
    const action = options.action ?? 'shieldon_challenge';

    SiteVerification.assertSiteKey(siteKey);

    if (minScore < 0 || minScore > 1) {
      throw new InvalidArgumentError(`The reCAPTCHA v3 score must be between 0 and 1, ${String(minScore)} given.`);
    }

    if (!/^[A-Za-z0-9_/]{1,100}$/.test(action)) {
      throw new InvalidArgumentError('The reCAPTCHA v3 action may only contain letters, digits, "_" and "/".');
    }

    this.minScore = minScore;
    this.action = action;
    this.verification = new SiteVerification(poster, ReCaptcha.VERIFY_URL, secretKey, ReCaptcha.FIELD);
    Object.freeze(this);
  }

  /**
   * A hidden field and a script that fills it with a fresh token when the
   * form is submitted; tokens expire after two minutes, so it is not
   * fetched when the page loads. When Google's script did not load, the
   * form is posted without a token and fails like a wrong answer.
   */
  form(_visitor: Visitor, options: FormOptions): string {
    const nonce = Html.nonce(options.nonce);
    const script = `(function () {
    var field = document.getElementById('shieldon-recaptcha-token');
    var form = field.form;
    if (!form) { return; }
    form.addEventListener('submit', function (event) {
        // Without Google's script (blocked by a CSP or the network)
        // the form is sent as it is, and the empty token fails
        // visibly instead of leaving the button dead.
        if (field.value !== '' || typeof grecaptcha === 'undefined') { return; }
        event.preventDefault();
        grecaptcha.ready(function () {
            grecaptcha.execute(${Html.js(this.siteKey)}, { action: ${Html.js(this.action)} }).then(function (token) {
                field.value = token;
                form.submit();
            });
        });
    });
})();`;

    return (
      `<input type="hidden" id="shieldon-recaptcha-token" name="${ReCaptcha.FIELD}" value="">` +
      `<script src="https://www.google.com/recaptcha/api.js?render=${Html.escape(rawUrlEncode(this.siteKey))}&amp;hl=${Html.escape(rawUrlEncode(options.locale))}"${nonce}></script>` +
      `<script${nonce}>${script}</script>` +
      Html.noscript(options)
    );
  }

  async verify(visitor: Visitor, input: CaptchaInput): Promise<boolean> {
    const answer = await this.verification.confirm(visitor, input);
    const score = answer?.['score'];

    return answer?.['action'] === this.action && typeof score === 'number' && score >= this.minScore;
  }
}
