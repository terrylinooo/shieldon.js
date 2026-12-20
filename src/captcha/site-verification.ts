/**
 * The server-side check that reCAPTCHA and Turnstile share: post the
 * token from the form, with the secret key and the visitor's IP, to the
 * provider's siteverify endpoint.
 *
 * @internal Not exported from the package root.
 */
import type { FormPoster } from '../contracts/form-poster.js';
import { InvalidArgumentError } from '../errors.js';
import type { Visitor } from '../inspection/visitor.js';
import { byteLength, trim } from '../support/php.js';
import type { CaptchaInput } from './captcha-interface.js';

export class SiteVerification {
  /**
   * Tokens are a few hundred to about two thousand characters; anything
   * longer is not sent to the provider.
   */
  private static readonly MAX_TOKEN_LENGTH = 4096;

  /**
   * @throws {InvalidArgumentError} when the secret key is empty.
   */
  constructor(
    private readonly poster: FormPoster,
    private readonly url: string,
    private readonly secret: string,
    private readonly field: string,
  ) {
    if (trim(secret) === '') {
      throw new InvalidArgumentError('The CAPTCHA secret key must not be empty.');
    }

    Object.freeze(this);
  }

  /** The provider's answer when it confirms the token, otherwise null. */
  async confirm(visitor: Visitor, input: CaptchaInput): Promise<Readonly<Record<string, unknown>> | null> {
    const token = Object.hasOwn(input, this.field) ? input[this.field] : undefined;

    if (typeof token !== 'string' || token === '' || byteLength(token) > SiteVerification.MAX_TOKEN_LENGTH) {
      return null;
    }

    const answer = await this.poster.post(this.url, {
      secret: this.secret,
      response: token,
      remoteip: visitor.ip,
    });

    return answer?.['success'] === true ? answer : null;
  }

  /**
   * @throws {InvalidArgumentError} when the site key is empty.
   */
  static assertSiteKey(siteKey: string): void {
    if (trim(siteKey) === '') {
      throw new InvalidArgumentError('The CAPTCHA site key must not be empty.');
    }
  }
}
