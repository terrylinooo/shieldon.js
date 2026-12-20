import { isPhpArray } from '../support/php.js';

/** A JSON object or array, as PHP's json_decode($body, true) gives an `array`. */
export type EdgeJsonArray = Readonly<Record<string, unknown>> | readonly unknown[];

/**
 * An edge provider's answer, as EdgeHttp returns it, whatever its status.
 */
export class EdgeResponse {
  readonly headers: Readonly<Record<string, string>>;

  /**
   * @param headers Lower-case names; repeated headers joined with ", ".
   */
  constructor(
    readonly status: number,
    readonly body = '',
    headers: Readonly<Record<string, string>> = {},
  ) {
    this.headers = Object.freeze({ ...headers });
    Object.freeze(this);
  }

  isSuccessful(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  /** The body decoded as a JSON object or array, or null when it is not one. */
  json(): EdgeJsonArray | null {
    let json: unknown;

    try {
      json = JSON.parse(this.body);
    } catch {
      return null;
    }

    return isPhpArray(json) ? json : null;
  }

  header(name: string): string | null {
    const key = name.toLowerCase();

    return Object.hasOwn(this.headers, key) ? (this.headers[key] ?? null) : null;
  }
}
