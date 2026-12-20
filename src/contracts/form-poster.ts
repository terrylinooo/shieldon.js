/**
 * Posts a form to a CAPTCHA provider's verification endpoint and returns
 * its JSON answer.
 *
 * Core ships `FetchFormPoster` over `fetch` (any HttpClient), the
 * default. An implementation bounds the request with a short timeout: it
 * runs while the visitor waits.
 */
export interface FormPoster {
  /**
   * POST `fields` form-encoded to `url`. Resolves to the decoded JSON
   * object, or null when the request fails, the status is not 2xx or the
   * body is not a JSON object.
   */
  post(url: string, fields: Readonly<Record<string, string>>): Promise<Record<string, unknown> | null>;
}
