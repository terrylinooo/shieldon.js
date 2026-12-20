/**
 * Posts a JSON body to a chat service's webhook or bot API, for the
 * Slack, Discord and Telegram alert senders.
 *
 * Core ships FetchWebhookPoster over `fetch` (any HttpClient); a
 * framework layer may post through its own HTTP client and reuse the
 * senders as they are. An implementation bounds the request with a short
 * timeout (the request that caused the alert waits for it) and never lets
 * the URL, which holds the secret, into what it rejects with: build
 * failures with AlertFailedError's factories, which leave it out.
 */
export interface WebhookPoster {
  /**
   * @param channel The service, for error messages, such as "Slack";
   *   AlertChannels adds the channel's own name ("ops") when it reports.
   * @param url The webhook or bot API URL; a secret.
   * @param payload Encoded as JSON.
   * @throws {AlertFailedError} (rejects) when the request cannot be built
   *   or sent, or the answer is not 2xx.
   */
  post(channel: string, url: string, payload: Readonly<Record<string, unknown>>): Promise<void>;
}
