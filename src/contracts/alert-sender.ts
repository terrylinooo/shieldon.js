import type { Alert } from '../alerts/alert.js';

/**
 * Delivers an alert to administrators through one channel: a Slack or
 * Discord webhook, a Telegram chat, or anything of your own.
 *
 * Core ships senders for Slack, Discord and Telegram over any
 * WebhookPoster (FetchWebhookPoster by default). A sender runs while the
 * request that caused the alert waits, so it bounds its work with a short
 * timeout. Channel secrets (webhook URLs, bot tokens) never appear in
 * what it rejects with.
 */
export interface AlertSender {
  /**
   * @throws {AlertFailedError} (rejects) when the channel could not be reached or refused the alert.
   */
  send(alert: Alert): Promise<void>;
}
