import type { EdgeResponse } from '../edge/edge-response.js';

/**
 * Sends one request to an edge firewall's API, for the edge drivers.
 *
 * Core ships FetchEdgeHttp over `fetch` (any HttpClient); a framework
 * layer may send through its own HTTP client and reuse the drivers as
 * they are. An implementation bounds the request with a timeout, never
 * follows redirects (they would carry the credentials to another host),
 * and never lets the headers or the body, which hold the credentials,
 * into what it rejects with: build failures with EdgeSyncFailedError's
 * factories.
 */
export interface EdgeHttp {
  /**
   * @param provider The service, for error messages, such as "Cloudflare".
   * @param headers Hold the credentials; a secret.
   * @param body May hold credentials too (a sign-in); a secret.
   * @returns the answer whatever its status: the driver reads the provider's errors.
   * @throws {EdgeSyncFailedError} (rejects) when the request cannot be built or sent.
   */
  send(
    provider: string,
    method: string,
    url: string,
    headers?: Readonly<Record<string, string>>,
    body?: string,
  ): Promise<EdgeResponse>;
}
