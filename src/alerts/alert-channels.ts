import type { AlertSender } from '../contracts/alert-sender.js';
import type { WebhookPoster } from '../contracts/webhook-poster.js';
import { entriesOf } from '../support/entries.js';
import { trim } from '../support/php.js';
import type { Alert } from './alert.js';
import { AlertLog, type AlertReport } from './alert-log.js';
import { DiscordWebhookSender } from './discord-webhook-sender.js';
import { InvalidAlertSettingError } from './invalid-alert-setting.js';
import { SlackWebhookSender } from './slack-webhook-sender.js';
import { TelegramBotSender } from './telegram-bot-sender.js';

/** Builds the sender of one channel; it throws when a setting is malformed. */
export type AlertSenderFactory = () => AlertSender;

/** Settings as they come from a configuration file or the environment. */
export type AlertChannelSettings = Readonly<Record<string, string | null | undefined>>;

/** The largest and smallest integers PHP keys an array by (64-bit). */
const PHP_INT_MAX = 2n ** 63n - 1n;
const PHP_INT_MIN = -(2n ** 63n);

/**
 * The channels an alert goes to, by name. A channel that fails does not
 * keep the alert from the others.
 *
 * A name may be any string but an empty one, one that starts with "@"
 * or a number: SendBanAlerts reports its own failures as "@throttle" and
 * "@writer", so a channel must never be mistaken for them, and an
 * integer-like name such as "123" would be keyed by the integer in PHP,
 * and put first by a JavaScript object, out of the order given.
 */
export class AlertChannels {
  private readonly senders: ReadonlyMap<string, AlertSender>;

  /**
   * @param senders Keyed by a name of your choice, such as "slack": a Map, or a plain object.
   * @throws {InvalidAlertSettingError} when a name is empty, a number or starts with "@".
   */
  constructor(senders: ReadonlyMap<string, AlertSender> | Readonly<Record<string, AlertSender>>) {
    const named = new Map<string, AlertSender>();

    for (const [name, sender] of entriesOf(senders)) {
      AlertChannels.assertName(name);
      named.set(name, sender);
    }

    this.senders = named;
    Object.freeze(this);
  }

  /**
   * The built-in channels, from settings as they come from a
   * configuration file or the environment:
   *
   * - "slack_webhook_url": the "slack" channel;
   * - "discord_webhook_url": the "discord" channel;
   * - "telegram_bot_token" and "telegram_chat_id", both needed, with
   *   "telegram_api_base" for your own Bot API server: the "telegram"
   *   channel.
   *
   * A channel whose settings are empty or missing is left out, quietly;
   * one that is set but malformed, or a Telegram channel with only one
   * of its two settings, is left out and reported as build() does.
   * Other keys are ignored.
   */
  static fromSettings(
    poster: WebhookPoster,
    settings: AlertChannelSettings,
    report: AlertReport | null = null,
  ): AlertChannels {
    const setting = (key: string): string => {
      const value = Object.hasOwn(settings, key) ? settings[key] : null;

      return typeof value === 'string' ? trim(value) : '';
    };

    const slack = setting('slack_webhook_url');
    const discord = setting('discord_webhook_url');
    const token = setting('telegram_bot_token');
    const chatId = setting('telegram_chat_id');
    const apiBase = setting('telegram_api_base');
    const factories = new Map<string, AlertSenderFactory>();

    if (slack !== '') {
      factories.set('slack', () => new SlackWebhookSender(poster, slack));
    }

    if (discord !== '') {
      factories.set('discord', () => new DiscordWebhookSender(poster, discord));
    }

    if (token !== '' || chatId !== '') {
      factories.set('telegram', () => {
        if (token === '' || chatId === '') {
          throw new InvalidAlertSettingError(
            'The Telegram channel needs both telegram_bot_token and telegram_chat_id.',
            token === '' ? 'telegram_bot_token' : 'telegram_chat_id',
          );
        }

        return new TelegramBotSender(poster, token, chatId, apiBase === '' ? TelegramBotSender.API : apiBase);
      });
    }

    return AlertChannels.build(factories, report);
  }

  /**
   * The channels whose senders could be built, leaving out the others.
   *
   * The senders' constructors refuse a malformed URL, token or chat id.
   * Built here, such a setting, or a reserved name, costs its own
   * channel, not the request: what was thrown goes to `report` with the
   * channel's name, or to standard error without it, and the other
   * channels are kept.
   *
   * @param factories Keyed by the channel's name: a Map, or a plain object.
   */
  static build(
    factories: ReadonlyMap<string, AlertSenderFactory> | Readonly<Record<string, AlertSenderFactory>>,
    report: AlertReport | null = null,
  ): AlertChannels {
    const senders = new Map<string, AlertSender>();

    for (const [name, factory] of entriesOf(factories)) {
      try {
        AlertChannels.assertName(name);
        senders.set(name, factory());
      } catch (error) {
        void AlertLog.report(report, AlertLog.asError(error), name, `set up the alert channel "${name}"`);
      }
    }

    return new AlertChannels(senders);
  }

  names(): string[] {
    return [...this.senders.keys()];
  }

  isEmpty(): boolean {
    return this.senders.size === 0;
  }

  /**
   * Send `alert` through every channel, one after another, and say how
   * each went: null when it was delivered, otherwise what was thrown
   * (AlertFailedError for the built-in senders).
   *
   * @returns Keyed by the channel's name, in the channels' order.
   */
  async send(alert: Alert): Promise<Map<string, Error | null>> {
    const results = new Map<string, Error | null>();

    for (const [name, sender] of this.senders) {
      try {
        await sender.send(alert);
        results.set(name, null);
      } catch (error) {
        results.set(name, AlertLog.asError(error));
      }
    }

    return results;
  }

  /**
   * @throws {InvalidAlertSettingError} when `name` is empty, an integer as
   *   PHP would key an array by it, or reserved.
   */
  private static assertName(name: string): void {
    const integer = /^(?:0|-?[1-9][0-9]*)$/.test(name) && BigInt(name) >= PHP_INT_MIN && BigInt(name) <= PHP_INT_MAX;

    if (integer || name === '' || name.startsWith('@')) {
      throw new InvalidAlertSettingError(
        'An alert channel\'s name must not be empty, a number or start with "@", which SendBanAlerts keeps for its own reports.',
      );
    }
  }
}
