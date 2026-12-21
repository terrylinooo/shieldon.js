import type { EdgeHttp } from '../contracts/edge-http.js';
import type { HttpClient } from '../contracts/http-client.js';
import { InvalidArgumentError } from '../errors.js';
import { jsonText } from '../support/php.js';
import { EdgeResponse } from './edge-response.js';
import { EdgeSyncFailedError } from './edge-sync-failed.js';
import { MAX_TIMER_MILLIS } from './pause.js';

/** The settings of a FetchEdgeHttp. */
export interface FetchEdgeHttpOptions {
  /** The client to send the request with; the global `fetch` by default. */
  fetch?: HttpClient;
  /**
   * Milliseconds to wait for the answer, body included: a whole number
   * from 1 to 2147483647 (the longest timer Node keeps); 10000 by default.
   * A sync runs off the request path, so it can afford ten seconds.
   */
  timeout?: number;
}

/**
 * An EdgeHttp over `fetch` (PHP: Psr18EdgeHttp over any PSR-18 client).
 *
 * The request is aborted after `timeout` milliseconds, and redirects are
 * not followed (`redirect: 'manual'`), so the credentials never follow
 * one to another host: a 3xx comes back as an answer the driver refuses.
 * Whatever goes wrong becomes an EdgeSyncFailedError without the headers
 * in it; the client's own error is dropped, because clients may quote the
 * request. Only its kind is kept.
 */
export class FetchEdgeHttp implements EdgeHttp {
  /**
   * The most of an answer read, in bytes. A page of a provider's list is
   * far smaller; anything longer is refused rather than kept in memory.
   */
  static readonly MAX_BODY = 16 * 1024 * 1024;

  /** The largest timeout, in milliseconds (Node's timers are signed 32-bit numbers). */
  static readonly MAX_TIMEOUT = MAX_TIMER_MILLIS;

  private readonly fetch: HttpClient;

  private readonly timeout: number;

  /**
   * @throws {InvalidArgumentError} when `timeout` is not a whole number from 1 to MAX_TIMEOUT.
   */
  constructor(options: FetchEdgeHttpOptions = {}) {
    const timeout = options.timeout ?? 10_000;

    if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > FetchEdgeHttp.MAX_TIMEOUT) {
      throw new InvalidArgumentError(
        `The FetchEdgeHttp timeout must be a whole number of milliseconds between 1 and ${String(
          FetchEdgeHttp.MAX_TIMEOUT,
        )}, ${String(timeout)} given.`,
      );
    }

    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.timeout = timeout;
    Object.freeze(this);
  }

  async send(
    provider: string,
    method: string,
    url: string,
    headers: Readonly<Record<string, string>> = {},
    body = '',
  ): Promise<EdgeResponse> {
    let init: RequestInit;

    try {
      if (!URL.canParse(url) || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(method)) {
        throw new TypeError('Not a URL or a method.');
      }

      init = {
        method,
        // Checks the names and values; a bad one throws here, not in fetch().
        headers: new Headers(headers),
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeout),
      };

      if (body !== '') {
        init.body = body;
      }
    } catch {
      throw EdgeSyncFailedError.invalidRequest(provider);
    }

    let response: Response;

    try {
      response = await this.fetch(url, init);
    } catch (error) {
      throw EdgeSyncFailedError.unreachable(provider, FetchEdgeHttp.cause(error));
    }

    const answered: Record<string, string> = {};

    response.headers.forEach((value, name) => {
      answered[name.toLowerCase()] = value;
    });

    const bytes = await FetchEdgeHttp.body(provider, response);
    const text = jsonText(bytes);

    // Not UTF-8: PHP keeps the bytes, and json_decode() refuses them. A
    // string cannot hold them, so the text (for messages) has U+FFFD in
    // their place, and the answer holds no JSON.
    return text === null
      ? new NotUtf8Response(response.status, new TextDecoder().decode(bytes), answered)
      : new EdgeResponse(response.status, text, answered);
  }

  /** What went wrong, without the client's message, which may quote the request. */
  private static cause(error: unknown): string {
    if (error instanceof TypeError || (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name))) {
      return 'network error';
    }

    const name =
      typeof error === 'object' && error !== null
        ? (error as { constructor?: { name?: unknown } }).constructor?.name
        : undefined;

    return typeof name === 'string' ? name : '';
  }

  /**
   * The answer's body.
   *
   * @throws {EdgeSyncFailedError} when it cannot be read or is longer than MAX_BODY.
   */
  private static async body(provider: string, response: Response): Promise<Uint8Array> {
    if (response.body === null) {
      return new Uint8Array();
    }

    const chunks: Uint8Array[] = [];
    let size = 0;
    let tooLong = false;

    try {
      // The DOM types leave the chunk's type open; a fetch body is bytes.
      const reader = (response.body as ReadableStream<Uint8Array>).getReader();

      for (;;) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        size += value.byteLength;

        if (size > FetchEdgeHttp.MAX_BODY) {
          tooLong = true;
          await reader.cancel();
          break;
        }

        chunks.push(value);
      }
    } catch {
      throw EdgeSyncFailedError.unexpected(provider, 'the answer could not be read');
    }

    if (tooLong) {
      throw EdgeSyncFailedError.unexpected(provider, `an answer longer than ${String(FetchEdgeHttp.MAX_BODY)} bytes`);
    }

    return Buffer.concat(chunks);
  }
}

/** An answer whose body is not UTF-8, which json_decode() refuses: it holds no JSON. */
class NotUtf8Response extends EdgeResponse {
  override json(): null {
    return null;
  }
}
