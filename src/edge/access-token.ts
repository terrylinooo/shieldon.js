import { Secret } from '../alerts/secret.js';
import { Timestamp } from '../clock/timestamp.js';
import { trim } from '../support/php.js';
import { EdgeJson } from './edge-json.js';
import type { EdgeResponse } from './edge-response.js';
import { EdgeSyncFailedError } from './edge-sync-failed.js';

/**
 * An OAuth 2.0 access token an edge driver got for its API (Google's
 * from a service-account key, Azure's from Entra ID client credentials),
 * kept in a Secret until it expires.
 */
export class AccessToken {
  /**
   * A token this close to its expiry is fetched again, so a request
   * never goes out with one that expires on the way.
   */
  static readonly MARGIN = 60;

  readonly value: Secret;

  readonly expiresAt: Date;

  constructor(value: string, expiresAt: Date) {
    this.value = new Secret(value);
    this.expiresAt = new Date(expiresAt.getTime());
    Object.freeze(this);
  }

  /** Whether the token can still be sent at `now`. */
  isFreshAt(now: Date): boolean {
    return Timestamp.of(now) < Timestamp.of(this.expiresAt) - AccessToken.MARGIN;
  }

  /**
   * The token in a token endpoint's answer (RFC 6749, section 5.1):
   * {"access_token": ..., "expires_in": ..., "token_type": "Bearer"}.
   *
   * @param secrets Redacted from the endpoint's error text.
   * @throws {EdgeSyncFailedError} when the endpoint refused the request (section 5.2) or answered without a token.
   */
  static fromResponse(
    provider: string,
    response: EdgeResponse,
    now: Date,
    secrets: readonly string[] = [],
  ): AccessToken {
    const json = response.json();

    if (!response.isSuccessful() || json === null) {
      const error = EdgeJson.dig(json, 'error');
      const description = EdgeJson.dig(json, 'error_description');
      const errorText = typeof error === 'string' ? error : '';
      const descriptionText = typeof description === 'string' ? description : '';
      const detail = trim(errorText + (descriptionText === '' ? '' : `: ${descriptionText}`));

      throw EdgeSyncFailedError.signInRefused(provider, response.status, detail, secrets);
    }

    const token = EdgeJson.dig(json, 'access_token');
    let expiresIn = EdgeJson.dig(json, 'expires_in');

    // A numeric string is taken too; some token endpoints send one.
    if (typeof expiresIn === 'string' && /^[0-9]+$/.test(expiresIn)) {
      expiresIn = Number(expiresIn);
    }

    if (
      typeof token !== 'string' ||
      !/^[\x21-\x7E]+$/.test(token) ||
      typeof expiresIn !== 'number' ||
      !Number.isSafeInteger(expiresIn) ||
      expiresIn < 1
    ) {
      throw EdgeSyncFailedError.unexpected(provider, 'no access token from the sign-in');
    }

    return new AccessToken(token, new Date(Timestamp.of(now) * 1000 + expiresIn * 1000));
  }
}
