import type { HttpClient } from '../../src/contracts/http-client.js';

/** A request a FakeHttpClient was sent. */
export interface SentRequest {
  url: string;
  init: RequestInit;
}

/**
 * An HttpClient that keeps every request and gives one canned answer
 * (PHP FakeHttpClient): a Response (built afresh for each request, since
 * a body is read once), or an error it rejects with.
 */
export class FakeHttpClient {
  readonly requests: SentRequest[] = [];

  readonly fetch: HttpClient;

  constructor(answer: (() => Response) | Error = () => new Response(null, { status: 200 })) {
    this.fetch = (url, init) => {
      this.requests.push({ url, init });

      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer());
    };
  }

  /** The JSON body of the request at `index` (the last by default). */
  json(index = this.requests.length - 1): Record<string, unknown> {
    const body = this.requests[index]?.init.body;
    const json: unknown = typeof body === 'string' ? JSON.parse(body) : null;

    return typeof json === 'object' && json !== null ? (json as Record<string, unknown>) : {};
  }

  /** The JSON body of the last request (PHP lastJson()). */
  lastJson(): Record<string, unknown> {
    return this.json();
  }
}
