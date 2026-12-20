import type { AlertSender } from '../contracts/alert-sender.js';
import type { WebhookPoster } from '../contracts/webhook-poster.js';
import { trim } from '../support/php.js';
import type { Alert } from './alert.js';
import { Secret } from './secret.js';
import { truncate } from './truncate.js';
import { assertHttps } from './webhook-url.js';

/** A Block Kit block of plain text. */
export interface SlackBlock {
  type: string;
  text: { type: 'plain_text'; text: string; emoji: boolean };
}

/** The JSON body of a Slack incoming webhook. */
export interface SlackPayload {
  text: string;
  blocks?: SlackBlock[];
  unfurl_links: boolean;
  unfurl_media: boolean;
}

/**
 * Sends alerts to a Slack incoming webhook, without link previews.
 *
 * The message is made of Block Kit blocks in plain text: the subject as a
 * header, then the intro and the details. Slack reads nothing in them as
 * formatting, so a "*" or "_" in a site's name shows as it is, as on
 * Discord and Telegram. The plain "text" alongside is what notifications
 * show.
 */
export class SlackWebhookSender implements AlertSender {
  /** Slack cuts or refuses longer messages. */
  static readonly MAX_LENGTH = 40_000;

  /** The longest text of a header block. */
  static readonly HEADER_LENGTH = 150;

  /** The longest text of a section block. */
  static readonly SECTION_LENGTH = 3000;

  private readonly url: Secret;

  /**
   * @param url The webhook URL, https://hooks.slack.com/services/...; keep it in your configuration, it is a secret.
   * @throws {InvalidAlertSettingError} when `url` is not an https URL; the message leaves the URL out.
   */
  constructor(
    private readonly poster: WebhookPoster,
    url: string,
  ) {
    assertHttps('The Slack webhook URL', 'slack_webhook_url', url);
    this.url = new Secret(url);
    Object.freeze(this);
  }

  async send(alert: Alert): Promise<void> {
    await this.poster.post('Slack', this.url.reveal(), { ...SlackWebhookSender.payload(alert) });
  }

  /**
   * The webhook's JSON body; "blocks" is left out when the alert has no
   * text for one (an empty custom message).
   */
  static payload(alert: Alert): SlackPayload {
    const blocks: SlackBlock[] = [];
    const body = [alert.intro, ...alert.detailLines()].join('\n');

    // Slack refuses a block with no text.
    if (alert.subject !== '') {
      blocks.push(SlackWebhookSender.block('header', truncate(alert.subject, SlackWebhookSender.HEADER_LENGTH)));
    }

    if (trim(body) !== '') {
      blocks.push(SlackWebhookSender.block('section', truncate(body, SlackWebhookSender.SECTION_LENGTH)));
    }

    // A cut inside an entity ("&am…") would leave half of it.
    const text = truncate(SlackWebhookSender.escape(alert.text()), SlackWebhookSender.MAX_LENGTH).replace(
      /&[a-z]*…(?=\n?$)/u,
      '…',
    );

    // Slack may refuse an empty list of blocks; without one it shows the text.
    return blocks.length === 0
      ? { text, unfurl_links: false, unfurl_media: false }
      : { text, blocks, unfurl_links: false, unfurl_media: false };
  }

  private static block(type: string, text: string): SlackBlock {
    return { type, text: { type: 'plain_text', text, emoji: false } };
  }

  /** Slack reads <, > and & as markup in the plain "text". */
  private static escape(text: string): string {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }
}
