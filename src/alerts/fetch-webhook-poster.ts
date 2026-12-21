import type { HttpClient } from '../contracts/http-client.js';
import type { WebhookPoster } from '../contracts/webhook-poster.js';
import { InvalidArgumentError } from '../errors.js';
import { AlertFailedError } from './alert-failed.js';

/** The settings of a FetchWebhookPoster. */
export interface FetchWebhookPosterOptions {
  /** The client to send the request with; the global `fetch` by default. */
  fetch?: HttpClient;
  /**
   * Milliseconds to wait for the service's answer: the request that
   * caused the alert waits for it. A whole number from 1 to 2147483647
   * (the longest timer Node keeps); 5000 by default.
   */
  timeout?: number;
}

/**
 * JSON as PHP's json_encode() with JSON_THROW_ON_ERROR and
 * JSON_INVALID_UTF8_SUBSTITUTE writes it: a number that is not finite is
 * refused (JSON.stringify would write null), and a lone surrogate becomes
 * U+FFFD.
 */
function encode(_key: string, value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError('A number that is not finite cannot be encoded as JSON.');
  }

  return typeof value === 'string' ? value.replace(/\p{Surrogate}/gu, '\uFFFD') : value;
}

/**
 * A WebhookPoster over `fetch` (PHP: Psr18WebhookPoster over any PSR-18
 * client).
 *
 * The request is aborted after `timeout` milliseconds, and redirects are
 * not followed (`redirect: 'manual'`): a webhook never redirects, and
 * following one would post the alert to another host, so a redirect fails
 * as its 3xx status. Whatever goes wrong becomes an AlertFailedError
 * without the URL in it; the client's own error is dropped, because
 * clients often quote the URL they failed to reach. Only its kind is
 * kept: a network error (fetch's TypeError, or the timeout), or its
 * class name.
 */
export class FetchWebhookPoster implements WebhookPoster {
  /** The most of an error answer read, in bytes, for the service's explanation. */
  static readonly MAX_ERROR_BODY = 4096;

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
  constructor(options: FetchWebhookPosterOptions = {}) {
    const timeout = options.timeout ?? 5000;

    if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > FetchWebhookPoster.MAX_TIMEOUT) {
      throw new InvalidArgumentError(
        `The FetchWebhookPoster timeout must be a whole number of milliseconds between 1 and ${String(
          FetchWebhookPoster.MAX_TIMEOUT,
        )}, ${String(timeout)} given.`,
      );
    }

    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.timeout = timeout;
    Object.freeze(this);
  }

  async post(channel: string, url: string, payload: Readonly<Record<string, unknown>>): Promise<void> {
    let body: string;

    try {
      if (!URL.canParse(url)) {
        throw new TypeError('Not a URL.');
      }

      body = JSON.stringify(payload, encode);
    } catch {
      throw AlertFailedError.invalidRequest(channel);
    }

    // Made outside the try: the constructor checked the timeout, so this never throws.
    const signal = AbortSignal.timeout(this.timeout);
    let response: Response;

    try {
      response = await this.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body,
        redirect: 'manual',
        signal,
      });
    } catch (error) {
      throw AlertFailedError.unreachable(channel, FetchWebhookPoster.cause(error));
    }

    if (response.status < 200 || response.status >= 300) {
      throw AlertFailedError.status(channel, response.status, await FetchWebhookPoster.errorBody(response), url);
    }

    try {
      // Nothing in a 2xx answer is needed; let the connection go.
      await response.body?.cancel();
    } catch {
      // The alert was delivered all the same.
    }
  }

  /** What went wrong, without the client's message, which may quote the URL. */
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
   * The start of the answer, at most MAX_ERROR_BODY bytes: an error page
   * may be large, and the request that caused the alert is waiting.
   */
  private static async errorBody(response: Response): Promise<Uint8Array> {
    if (response.body === null) {
      return new Uint8Array();
    }

    try {
      // The DOM types leave the chunk's type open; a fetch body is bytes.
      const reader = (response.body as ReadableStream<Uint8Array>).getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;

      while (size < FetchWebhookPoster.MAX_ERROR_BODY) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        const piece = value.subarray(0, FetchWebhookPoster.MAX_ERROR_BODY - size);
        chunks.push(piece);
        size += piece.byteLength;
      }

      await reader.cancel();

      return Buffer.concat(chunks);
    } catch {
      return new Uint8Array();
    }
  }
}
