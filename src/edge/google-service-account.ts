import { createPrivateKey, createSign } from 'node:crypto';
import { Secret } from '../alerts/secret.js';
import type { Clock } from '../contracts/clock.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import { Timestamp } from '../clock/timestamp.js';
import { isPhpArray, rawUrlEncode } from '../support/php.js';
import { AccessToken } from './access-token.js';
import { GoogleAddressGroups } from './google-address-groups.js';
import { EdgeJson } from './edge-json.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

function base64url(data: string | Uint8Array): string {
  return Buffer.from(data).toString('base64url');
}

/**
 * A Google Cloud service account, from its JSON key, signing in with a
 * JWT as Google documents it
 * (https://developers.google.com/identity/protocols/oauth2/service-account#httprest):
 * a JWT with the claims iss (the account's email), scope, aud
 * (TOKEN_URI), iat and exp (at most an hour later), signed RS256 with the
 * key's private key through node:crypto, is exchanged at TOKEN_URI
 * (grant_type urn:ietf:params:oauth:grant-type:jwt-bearer) for an access
 * token, which is kept and reused until a minute before it expires.
 *
 * The private key is kept in a Secret. The key file's own token_uri is
 * not followed: the token is always asked of Google's endpoint.
 */
export class GoogleServiceAccount {
  static readonly TOKEN_URI = 'https://oauth2.googleapis.com/token';

  static readonly SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

  /** How long a JWT asks to be valid: Google's maximum. */
  static readonly LIFETIME = 3600;

  readonly clientEmail: string;

  /** The key's project_id, or null. */
  readonly projectId: string | null;

  private readonly privateKey: Secret;

  private token: AccessToken | null = null;

  /**
   * @param json The service account's JSON key, as Google hands it out.
   * @param provider The service, for error messages.
   * @throws {InvalidEdgeSettingError} when it is not a service account key or its private key cannot be read; the message never quotes the key.
   */
  constructor(
    json: string,
    private readonly provider: string = GoogleAddressGroups.PROVIDER,
  ) {
    let key: unknown = null;

    try {
      key = JSON.parse(json);
    } catch {
      // Refused below.
    }

    const email = EdgeJson.dig(key, 'client_email');
    const pem = EdgeJson.dig(key, 'private_key');
    const project = EdgeJson.dig(key, 'project_id');

    if (
      !isPhpArray(key) ||
      EdgeJson.dig(key, 'type') !== 'service_account' ||
      typeof email !== 'string' ||
      !/^[^@\s]+@[^@\s]+$/.test(email) ||
      typeof pem !== 'string'
    ) {
      throw new InvalidEdgeSettingError(
        "The Google credentials must be a service account's JSON key.",
        'google_credentials',
      );
    }

    try {
      createPrivateKey(pem);
    } catch {
      throw new InvalidEdgeSettingError(
        'The private key of the Google service account cannot be read.',
        'google_credentials',
      );
    }

    this.clientEmail = email;
    this.projectId = typeof project === 'string' && project !== '' ? project : null;
    this.privateKey = new Secret(pem);
  }

  /**
   * An access token for the Google Cloud APIs, signing in when the one
   * kept has expired or is about to.
   *
   * @throws {EdgeSyncFailedError} (rejects) when Google refuses the key or cannot be reached.
   */
  async accessToken(http: EdgeHttp, clock: Clock): Promise<string> {
    const now = clock.now();

    if (!this.token?.isFreshAt(now)) {
      const body = [
        `grant_type=${rawUrlEncode('urn:ietf:params:oauth:grant-type:jwt-bearer')}`,
        `assertion=${rawUrlEncode(this.assertion(Timestamp.of(now)))}`,
      ].join('&');
      const response = await http.send(
        this.provider,
        'POST',
        GoogleServiceAccount.TOKEN_URI,
        { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
      );
      this.token = AccessToken.fromResponse(this.provider, response, now);
    }

    return this.token.value.reveal();
  }

  /** The signed JWT that asks for a token, issued at `issuedAt` (Unix seconds). */
  assertion(issuedAt: number): string {
    const header = base64url(EdgeJson.encode({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64url(
      EdgeJson.encode({
        iss: this.clientEmail,
        scope: GoogleServiceAccount.SCOPE,
        aud: GoogleServiceAccount.TOKEN_URI,
        iat: issuedAt,
        exp: issuedAt + GoogleServiceAccount.LIFETIME,
      }),
    );
    // The key was read when the account was built; a signature that
    // still fails (a key RS256 cannot sign with, such as Ed25519) comes
    // out empty, as PHP's openssl_sign() leaves it, and Google refuses it.
    let signature: Uint8Array = new Uint8Array();

    try {
      signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(this.privateKey.reveal());
    } catch {
      // Sent unsigned; Google's refusal is the error.
    }

    return `${header}.${claims}.${base64url(signature)}`;
  }
}
