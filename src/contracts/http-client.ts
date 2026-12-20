/**
 * An HTTP client with the signature of the global `fetch`, which is the
 * default wherever one is taken (PSR-18 `ClientInterface` in PHP). Pass
 * your own to add a proxy, logging or a test double.
 */
export type HttpClient = (url: string, init: RequestInit) => Promise<Response>;
