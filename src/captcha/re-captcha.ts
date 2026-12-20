import type { FormPoster } from '../contracts/form-poster.js';
import type { Visitor } from '../inspection/visitor.js';
import { rawUrlEncode } from '../support/php.js';
import type { CaptchaInput, CaptchaInterface } from './captcha-interface.js';
import type { FormOptions } from './form-options.js';
import { Html } from './html.js';
import { SiteVerification } from './site-verification.js';

/**
 * Google reCAPTCHA v2, the "I'm not a robot" checkbox.
 *
 * The page loads Google's script, so a Content-Security-Policy must allow
 * https://www.google.com/recaptcha/ and https://www.gstatic.com/recaptcha/.
 */
export class ReCaptcha implements CaptchaInterface {
  static readonly FIELD = 'g-recaptcha-response';

  static readonly VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';

  private readonly verification: SiteVerification;

  /**
   * @throws {InvalidArgumentError} when a key is empty.
   */
  constructor(
    poster: FormPoster,
    private readonly siteKey: string,
    secretKey: string,
  ) {
    SiteVerification.assertSiteKey(siteKey);

    this.verification = new SiteVerification(poster, ReCaptcha.VERIFY_URL, secretKey, ReCaptcha.FIELD);
    Object.freeze(this);
  }

  form(_visitor: Visitor, options: FormOptions): string {
    return (
      `<div class="g-recaptcha" data-sitekey="${Html.escape(this.siteKey)}"></div>` +
      `<script src="https://www.google.com/recaptcha/api.js?hl=${Html.escape(rawUrlEncode(options.locale))}" async defer${Html.nonce(options.nonce)}></script>` +
      Html.noscript(options)
    );
  }

  async verify(visitor: Visitor, input: CaptchaInput): Promise<boolean> {
    return (await this.verification.confirm(visitor, input)) !== null;
  }
}
