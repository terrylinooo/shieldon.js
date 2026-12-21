import type { FormPoster } from '../contracts/form-poster.js';
import type { HttpClient } from '../contracts/http-client.js';
import { InvalidArgumentError } from '../errors.js';
import { jsonText, urlEncode } from '../support/php.js';

/** The settings of a FetchFormPoster. */
export interface FetchFormPosterOptions {
  /** The client to send the request with; the global `fetch` by default. */
  fetch?: HttpClient;
  /**
   * Milliseconds to wait for the provider's answer: the visitor waits for
   * it. A whole number from 1 to 2147483647 (the longest timer Node
   * keeps); 5000 by default.
   */
  timeout?: number;
}

/**
 * A FormPoster over `fetch` (PHP: Psr18FormPoster over any PSR-18
 * client). The request is aborted after `timeout` milliseconds, since
 * the visitor waits for the answer. Redirects are refused (a provider's
 * verification endpoint does not redirect, and following a 307 or 308
 * would send the secret on), and an answer larger than MAX_BODY_BYTES
 * is not read.
 */
export class FetchFormPoster implements FormPoster {
  /** The largest answer read, in bytes: a provider's JSON is a few hundred. */
  static readonly MAX_BODY_BYTES = 65_536;

  /**
   * The largest timeout, in milliseconds: Node's timers are signed 32-bit
   * numbers, and `AbortSignal.timeout()` turns a longer one into 1 ms.
   */
  static readonly MAX_TIMEOUT = 2_147_483_647;

  private readonly fetch: HttpClient;

  private readonly timeout: number;

  /**
   * @throws {InvalidArgumentError} when `timeout` is not a whole number
   *   from 1 to MAX_TIMEOUT.
   */
  constructor(options: FetchFormPosterOptions = {}) {
    const timeout = options.timeout ?? 5000;

    if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > FetchFormPoster.MAX_TIMEOUT) {
      throw new InvalidArgumentError(
        `The FetchFormPoster timeout must be a whole number of milliseconds between 1 and ${String(
          FetchFormPoster.MAX_TIMEOUT,
        )}, ${String(timeout)} given.`,
      );
    }

    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.timeout = timeout;
    Object.freeze(this);
  }

  async post(url: string, fields: Readonly<Record<string, string>>): Promise<Record<string, unknown> | null> {
    const body = Object.entries(fields)
      .map(([name, value]) => `${urlEncode(name)}=${urlEncode(value)}`)
      .join('&');
    // Made outside the try: the constructor checked the timeout, so this never throws.
    const signal = AbortSignal.timeout(this.timeout);
    let data: unknown;

    try {
      const response = await this.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
        redirect: 'error',
        signal,
      });

      if (response.status < 200 || response.status >= 300) {
        return null;
      }

      const text = await FetchFormPoster.read(response);

      if (text === null) {
        return null;
      }

      data = JSON.parse(text);
    } catch {
      // A network error, a redirect, a timeout or a body that is not JSON.
      return null;
    }

    return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  }

  /**
   * The answer's body as text, or null when it has none, is larger than
   * MAX_BODY_BYTES or is not UTF-8 (json_decode() refuses it in PHP).
   */
  private static async read(response: Response): Promise<string | null> {
    if (response.body === null) {
      return null;
    }

    // The DOM types leave the chunk's type open; a fetch body is bytes.
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;

    for (;;) {
      const { done, value } = await reader.read();

      if (done) {
        return jsonText(Buffer.concat(chunks));
      }

      size += value.byteLength;

      if (size > FetchFormPoster.MAX_BODY_BYTES) {
        await reader.cancel();

        return null;
      }

      chunks.push(value);
    }
  }
}
