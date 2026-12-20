import { InvalidArgumentError } from '../errors.js';

/**
 * An alert setting is malformed: a sender's webhook URL, bot token or chat
 * id, a channel's name, the kinds SendBanAlerts alerts about,
 * AlertComposer's time zone, or AlertThrottle's window, lookback or scope.
 *
 * The message says which setting is wrong and never quotes a secret, so it
 * is safe to log and to show. `key` names the setting at fault, so a check
 * can point at it without reading the message: the key
 * AlertChannels.fromSettings() reads ("slack_webhook_url",
 * "telegram_bot_token", ...) for a sender's setting, the option's name
 * ("window", "lookback", "scope", "timezone", "kinds") otherwise, and null
 * for a channel's name, which is no setting.
 */
export class InvalidAlertSettingError extends InvalidArgumentError {
  constructor(
    message: string,
    readonly key: string | null = null,
  ) {
    super(message);
  }
}
