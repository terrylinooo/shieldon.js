import type { FormPoster } from '../contracts/form-poster.js';
import type { Visitor } from '../inspection/visitor.js';
import { asciiLower } from '../support/php.js';
import type { CaptchaInput, CaptchaInterface } from './captcha-interface.js';
import type { FormOptions } from './form-options.js';
import { Html } from './html.js';
import { SiteVerification } from './site-verification.js';

/**
 * Cloudflare Turnstile. Works on any site, proxied by Cloudflare or not.
 *
 * The page loads Cloudflare's script, so a Content-Security-Policy must
 * allow https://challenges.cloudflare.com for scripts and frames.
 */
export class Turnstile implements CaptchaInterface {
  static readonly FIELD = 'cf-turnstile-response';

  static readonly VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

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

    this.verification = new SiteVerification(poster, Turnstile.VERIFY_URL, secretKey, Turnstile.FIELD);
    Object.freeze(this);
  }

  form(_visitor: Visitor, options: FormOptions): string {
    return (
      `<div class="cf-turnstile" data-sitekey="${Html.escape(this.siteKey)}" data-language="${Html.escape(asciiLower(options.locale))}"></div>` +
      `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer${Html.nonce(options.nonce)}></script>` +
      Html.noscript(options)
    );
  }

  async verify(visitor: Visitor, input: CaptchaInput): Promise<boolean> {
    return (await this.verification.confirm(visitor, input)) !== null;
  }
}
