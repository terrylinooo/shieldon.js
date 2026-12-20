import type { AlertSender } from '../contracts/alert-sender.js';
import type { WebhookPoster } from '../contracts/webhook-poster.js';
import type { Alert } from './alert.js';
import { Secret } from './secret.js';
import { truncate } from './truncate.js';
import { assertHttps } from './webhook-url.js';

/** The JSON body of a Discord webhook. */
export interface DiscordPayload {
  content: string;
  allowed_mentions: { parse: string[] };
  flags: number;
}

/**
 * Sends alerts to a Discord webhook. The message pings no one and shows
 * no link previews, whatever its text says.
 */
export class DiscordWebhookSender implements AlertSender {
  /** Discord refuses longer messages. */
  static readonly MAX_LENGTH = 2000;

  /**
   * The longest subject, cut before it is set in bold, so a cut of the
   * whole message never takes its closing "**".
   */
  static readonly SUBJECT_LENGTH = 256;

  /** The message flag SUPPRESS_EMBEDS: no previews of the links in it. */
  static readonly SUPPRESS_EMBEDS = 4;

  private readonly url: Secret;

  /**
   * @param url The webhook URL, https://discord.com/api/webhooks/...; keep it in your configuration, it is a secret.
   * @throws {InvalidAlertSettingError} when `url` is not an https URL; the message leaves the URL out.
   */
  constructor(
    private readonly poster: WebhookPoster,
    url: string,
  ) {
    assertHttps('The Discord webhook URL', 'discord_webhook_url', url);
    this.url = new Secret(url);
    Object.freeze(this);
  }

  async send(alert: Alert): Promise<void> {
    await this.poster.post('Discord', this.url.reveal(), { ...DiscordWebhookSender.payload(alert) });
  }

  /** The webhook's JSON body. */
  static payload(alert: Alert): DiscordPayload {
    const lines = [
      `**${DiscordWebhookSender.escape(truncate(alert.subject, DiscordWebhookSender.SUBJECT_LENGTH))}**`,
      DiscordWebhookSender.escape(alert.intro),
      ...alert.detailLines().map((line) => DiscordWebhookSender.escape(line)),
    ];

    // A cut right after an escaping backslash would leave it escaping the "…".
    const content = truncate(lines.join('\n'), DiscordWebhookSender.MAX_LENGTH).replace(
      /(?<!\\)((?:\\\\)*)\\…(?=\n?$)/u,
      '$1…',
    );

    return { content, allowed_mentions: { parse: [] }, flags: DiscordWebhookSender.SUPPRESS_EMBEDS };
  }

  /**
   * Discord reads these characters as Markdown, "<" as the start of a
   * mention or timestamp tag, and "#", "-", "+" and "1." at the start of
   * a line as a heading or a list.
   *
   * A link (a site's URL in its name, say) is left as it is: Discord
   * links it before it reads Markdown, so a backslash in it would end up
   * in the link. It shows no preview (SUPPRESS_EMBEDS), and pings no one
   * (allowed_mentions), whatever it holds.
   */
  private static escape(text: string): string {
    // PHP's \s without /u: ASCII whitespace only.
    const escaped = text
      .split(/(https?:\/\/[^\t\n\v\f\r <>]+)/i)
      // The odd parts are the links.
      .map((part, i) => (i % 2 === 0 ? part.replace(/([\\*_~`|<>[\]])/g, '\\$1') : part))
      .join('');

    // A digit is no Markdown escape, so "1." becomes "1\.". PHP's ^ with /m
    // starts a line after "\n" only.
    return escaped.replace(/(?<=^|\n)([ \t]*)([#+-])/g, '$1\\$2').replace(/(?<=^|\n)([ \t]*\d+)\./g, '$1\\.');
  }
}
