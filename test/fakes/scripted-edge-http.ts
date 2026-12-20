import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import type { EdgeResponse } from '../../src/edge/edge-response.js';

/** A request an edge fake was sent. */
export interface EdgeRequest {
  method: string;
  url: string;
  headers: Readonly<Record<string, string>>;
  body: string;
}

/**
 * An EdgeHttp that answers with a callback, given the method and URL, and
 * keeps every request (PHP ScriptedEdgeHttp).
 */
export class ScriptedEdgeHttp implements EdgeHttp {
  readonly requests: EdgeRequest[] = [];

  constructor(private readonly answer: (method: string, url: string) => EdgeResponse) {}

  send(
    _provider: string,
    method: string,
    url: string,
    headers: Readonly<Record<string, string>> = {},
    body = '',
  ): Promise<EdgeResponse> {
    this.requests.push({ method, url, headers, body });

    return Promise.resolve(this.answer(method, url));
  }
}
