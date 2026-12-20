import type { AlertSender } from '../contracts/alert-sender.js';
import type { WebhookPoster } from '../contracts/webhook-poster.js';
import { rtrim } from '../support/php.js';
import type { Alert } from './alert.js';
import { InvalidAlertSettingError } from './invalid-alert-setting.js';
import { Secret } from './secret.js';
import { truncate } from './truncate.js';
import { assertHttps } from './webhook-url.js';

/** The JSON body of the Bot API's sendMessage. */
export interface TelegramPayload {
  chat_id: string;
  text: string;
  link_preview_options: { is_disabled: boolean };
}

/**
 * Sends alerts to a Telegram chat through a bot, as plain text.
 *
 * Create the bot with @BotFather, add it to the chat (or start a private
 * chat with it), and give its token and the chat's id.
 *
 * Unlike Discord, Telegram has no switch to keep a message from pinging:
 * an "@username" in the text (in your site's name or your own messages;
 * the rest is IP addresses, times and Core's words) notifies that member
 * of the chat. Leave "@" out of them if that matters to you.
 */
export class TelegramBotSender implements AlertSender {
  /** Telegram refuses longer messages, counted in UTF-16 code units. */
  static readonly MAX_LENGTH = 4096;

  static readonly API = 'https://api.telegram.org';

  private readonly token: Secret;

  private readonly apiBase: string;

  /**
   * @param token The bot token, "123456:ABC..."; keep it in your configuration, it is a secret.
   * @param chatId The chat's numeric id ("-100..." for groups and channels) or a public channel's "@name".
   * @param apiBase The Bot API server: Telegram's, or your own (telegram-bot-api) or a proxy, over https.
   * @throws {InvalidAlertSettingError} when the token, the chat id or the
   *   API URL is malformed; the message leaves the token out.
   */
  constructor(
    private readonly poster: WebhookPoster,
    token: string,
    private readonly chatId: string,
    apiBase: string = TelegramBotSender.API,
  ) {
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) {
      throw new InvalidAlertSettingError(
        'The Telegram bot token must look like "123456:ABC-DEF...".',
        'telegram_bot_token',
      );
    }

    // Usernames have at least five characters.
    if (!/^(?:-?\d+|@[A-Za-z][A-Za-z0-9_]{4,})$/.test(chatId)) {
      throw new InvalidAlertSettingError(
        'The Telegram chat id must be a number or a public channel\'s "@name".',
        'telegram_chat_id',
      );
    }

    assertHttps('The Telegram Bot API URL', 'telegram_api_base', apiBase);
    this.apiBase = rtrim(apiBase, '/');
    this.token = new Secret(token);
    Object.freeze(this);
  }

  async send(alert: Alert): Promise<void> {
    await this.poster.post('Telegram', `${this.apiBase}/bot${this.token.reveal()}/sendMessage`, {
      ...TelegramBotSender.payload(alert, this.chatId),
    });
  }

  /**
   * The sendMessage JSON body, for the chat `chatId`.
   *
   * Previews are turned off with link_preview_options (Bot API 7.0 and
   * later). The older disable_web_page_preview is not sent alongside it:
   * a server that predates 7.0 ignores the field it does not know and
   * shows previews, which is harmless, while sending both depends on how
   * each server treats the deprecated one.
   */
  static payload(alert: Alert, chatId: string): TelegramPayload {
    return {
      chat_id: chatId,
      text: truncate(alert.text(), TelegramBotSender.MAX_LENGTH, true),
      link_preview_options: { is_disabled: true },
    };
  }
}
