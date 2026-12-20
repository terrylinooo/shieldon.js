import type { AlertWriter } from '../contracts/alert-writer.js';
import { alertKindFromEvent, type AlertKind } from '../enums/alert-kind.js';
import { BanEscalated } from '../events/ban-escalated.js';
import type { IpBanned } from '../events/ip-banned.js';
import { strtr } from '../support/php.js';
import { Alert } from './alert.js';
import { InvalidAlertSettingError } from './invalid-alert-setting.js';
import type { Suppressed } from './suppressed.js';

/** The English messages. */
const MESSAGES = Object.freeze({
  'subject.ban_escalated': ':app: :ip is now banned for good',
  'subject.temporary_ban': ':app: :ip is banned for a while',
  'subject.manual_ban': ':app: :ip was banned by an administrator',
  'subject.honeypot_ban': ':app: :ip requested a decoy URL and is banned',
  'subject.probe_ban': ':app: :ip kept probing for paths scanners try and is banned',
  'subject.stage_ban': ':app: :ip is banned by an inspection stage',
  'intro.ban_escalated':
    'A temporarily banned visitor kept sending requests in quick succession, so the ban became permanent. It stays until you lift it.',
  'intro.temporary_ban':
    'A visitor tripped a filter. They are challenged until the ban expires or they solve the CAPTCHA.',
  'intro.manual_ban': 'An administrator banned this address.',
  'intro.honeypot_ban':
    'A client requested one of the decoy URLs hidden in your scripts, which no person follows, so it was banned. The firewall log shows which one.',
  'intro.probe_ban':
    'A client kept requesting paths vulnerability scanners try (such as /.env or /wp-login.php) that no route of your app answers, so it was banned. The firewall log shows which paths.',
  'intro.stage_ban':
    "A stage of the inspection pipeline denied this address and asked for a ban. The firewall log shows the stage's reason.",
  'summary.ban_escalated':
    ':app: :count more ban made permanent during this period|:app: :count more bans made permanent during this period',
  'summary.temporary_ban':
    ':app: :count more temporary ban during this period|:app: :count more temporary bans during this period',
  'summary.manual_ban':
    ':app: :count more manual ban during this period|:app: :count more manual bans during this period',
  'summary.honeypot_ban':
    ':app: :count more decoy URL ban during this period|:app: :count more decoy URL bans during this period',
  'summary.probe_ban':
    ':app: :count more scanner probe ban during this period|:app: :count more scanner probe bans during this period',
  'summary.stage_ban': ':app: :count more stage ban during this period|:app: :count more stage bans during this period',
  summary_intro:
    'Only the first alert of a kind in each period is sent, so a flood of bans does not flood this channel. These were held back; the firewall logs list every one.',
  'test.subject': ':app: test alert',
  'test.intro': 'Shieldon alerts reach this channel. Nothing was banned.',
  ip: 'IP address',
  reason: 'Reason',
  attempts: 'Requests in a row',
  expires: 'Expires',
  never: 'Never',
  time: 'Time',
  from: 'From',
  until: 'Until',
  site: 'Site',
});

/** The key of a message AlertComposer writes (see AlertComposer.MESSAGES). */
export type AlertMessageKey = keyof typeof MESSAGES;

/** Messages by key; missing keys stay English. */
export type AlertMessages = Readonly<Partial<Record<string, string>>>;

/**
 * Picks the form of a "summary.<kind>" message for the count, given the
 * message with its forms ("one|many"), the count and the message's key.
 */
export type PluralRule = (message: string, count: number, key: string) => string;

/** The settings of an AlertComposer (PHP named arguments). */
export interface AlertComposerOptions {
  /** Your site's name or URL, to tell sites apart in a shared channel. */
  site?: string;
  /** The IANA time zone the times are written in ("UTC" by default), or an offset such as "+08:00". */
  timezone?: string;
  /**
   * Messages to use instead of the English ones, by key (see MESSAGES);
   * missing keys stay English. A function is called once per alert, when
   * it is written, not before, for translations that are not loaded yet
   * when the composer is built.
   */
  messages?: AlertMessages | (() => AlertMessages);
  /**
   * Your site's address, shown after its name in the "site" detail
   * ("Shop (https://shop.example)") but not in the subject, so sites with
   * the same name can be told apart.
   */
  url?: string;
  /**
   * Picks the form of a "summary.<kind>" message for the count; without
   * one, the first form is taken for 1 and the second for any other
   * count, as English does.
   */
  plural?: PluralRule | null;
}

/**
 * Writes the alerts about the firewall's bans: in English, or in the
 * messages you give it.
 *
 * MESSAGES lists every key: "subject.ban_escalated", "intro.manual_ban",
 * "reason" and so on, with ":app" for the site's name and ":ip" for the
 * address. "summary.<kind>" (for each ban kind) has ":count", written
 * "one|many" when the plural differs; for a language with other plural
 * forms (Russian has three, Arabic six), pass `plural`, which picks the
 * form for the count. The labels of the details ("ip", "reason", "time",
 * "from", "site"...) should differ from one another; when two come out
 * the same, the second has its English label added in brackets (and its
 * key, if that is taken too), so no line is lost.
 */
export class AlertComposer implements AlertWriter {
  /** The English messages. */
  static readonly MESSAGES: Readonly<Record<AlertMessageKey, string>> = MESSAGES;

  private readonly site: string;

  private readonly url: string;

  private readonly messages: AlertMessages | (() => AlertMessages);

  private readonly plural: PluralRule | null;

  private readonly format: Intl.DateTimeFormat;

  /**
   * @throws {InvalidAlertSettingError} when `timezone` is not a known
   *   time zone. Strict on purpose: pass a constant, or validate a zone
   *   that comes from a user's settings first.
   */
  constructor(options: AlertComposerOptions = {}) {
    const { site = '', timezone = 'UTC', messages = {}, url = '', plural = null } = options;

    try {
      this.format = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
        timeZoneName: 'short',
      });
    } catch {
      throw new InvalidAlertSettingError(`The alert time zone "${timezone}" is not a known time zone.`, 'timezone');
    }

    this.site = site;
    this.url = url;
    this.messages = messages;
    this.plural = plural;
    Object.freeze(this);
  }

  forBan(event: IpBanned | BanEscalated): Alert {
    const messages = this.currentMessages();
    const kind = alertKindFromEvent(event);

    if (event instanceof BanEscalated) {
      const ip = event.visitor.ip;

      return this.alert(
        messages,
        kind,
        ip,
        new Map<AlertMessageKey, string>([
          ['ip', ip],
          ['reason', event.reason],
          ['attempts', String(event.attempts)],
          ['expires', this.message(messages, 'never')],
          ['time', this.time(event.occurredAt)],
        ]),
      );
    }

    const rule = event.rule;

    return this.alert(
      messages,
      kind,
      rule.ip,
      new Map<AlertMessageKey, string>([
        ['ip', rule.ip],
        ['reason', rule.reason],
        ['expires', rule.expiresAt === null ? this.message(messages, 'never') : this.time(rule.expiresAt)],
        ['time', this.time(rule.createdAt)],
      ]),
    );
  }

  summary(suppressed: Suppressed): Alert {
    const messages = this.currentMessages();
    const subject = this.pluralForm(messages, `summary.${suppressed.kind}`, suppressed.count);

    return this.write(
      messages,
      suppressed.kind,
      this.replace(subject, { count: String(suppressed.count) }),
      this.message(messages, 'summary_intro'),
      new Map<AlertMessageKey, string>([
        ['from', this.time(suppressed.from)],
        ['until', this.time(suppressed.until)],
      ]),
    );
  }

  test(now: Date): Alert {
    const messages = this.currentMessages();

    return this.write(
      messages,
      null,
      this.message(messages, 'test.subject'),
      this.message(messages, 'test.intro'),
      new Map<AlertMessageKey, string>([['time', this.time(now)]]),
    );
  }

  /**
   * The messages for one alert: a function is called once per alert, so
   * every part of it comes from the same answer.
   */
  private currentMessages(): AlertMessages {
    return typeof this.messages === 'function' ? this.messages() : this.messages;
  }

  private alert(messages: AlertMessages, kind: AlertKind, ip: string, details: Map<AlertMessageKey, string>): Alert {
    return this.write(
      messages,
      kind,
      this.message(messages, `subject.${kind}`, { ip }),
      this.message(messages, `intro.${kind}`, { ip }),
      details,
      ip,
    );
  }

  /** @param details Values by message key. */
  private write(
    messages: AlertMessages,
    kind: AlertKind | null,
    subject: string,
    intro: string,
    details: Map<AlertMessageKey, string>,
    ip: string | null = null,
  ): Alert {
    const site = this.url === '' ? this.site : this.site === '' ? this.url : `${this.site} (${this.url})`;

    if (site !== '') {
      details.set('site', site);
    }

    const labelled = new Map<string, string>();

    for (const [key, value] of details) {
      let label = this.message(messages, key);

      // Two labels that come out the same keep both lines: the English
      // label, then the key as often as needed, tell them apart.
      if (labelled.has(label)) {
        label += ` (${MESSAGES[key]})`;
      }

      while (labelled.has(label)) {
        label += ` (${key})`;
      }

      labelled.set(label, value);
    }

    return new Alert(kind, subject, intro, labelled, ip);
  }

  private message(
    messages: AlertMessages,
    key: AlertMessageKey,
    replace: Readonly<Record<string, string>> = {},
  ): string {
    return this.replace(AlertComposer.raw(messages, key), replace);
  }

  /** The form of the message `key` for `count`, before its placeholders are replaced. */
  private pluralForm(messages: AlertMessages, key: AlertMessageKey, count: number): string {
    const message = AlertComposer.raw(messages, key);

    if (this.plural !== null) {
      return this.plural(message, count, key);
    }

    const forms = message.split('|');

    return count === 1 || forms.length === 1 ? (forms[0] ?? '') : (forms[1] ?? '');
  }

  /** The message `key`, before its placeholders are replaced. */
  private static raw(messages: AlertMessages, key: AlertMessageKey): string {
    return (Object.hasOwn(messages, key) ? messages[key] : undefined) ?? MESSAGES[key];
  }

  private replace(text: string, replace: Readonly<Record<string, string>>): string {
    const pairs = new Map([[':app', this.site !== '' ? this.site : 'Shieldon']]);

    for (const [name, value] of Object.entries(replace)) {
      pairs.set(`:${name}`, value);
    }

    return strtr(text, pairs);
  }

  /** The time as PHP's "Y-m-d H:i:s T" writes it, with ICU's short name of the zone (see PORTING.md). */
  private time(time: Date): string {
    const part = new Map(this.format.formatToParts(time).map(({ type, value }) => [type, value]));
    const get = (type: Intl.DateTimeFormatPartTypes): string => part.get(type) ?? '';

    return `${get('year').padStart(4, '0')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')} ${get('timeZoneName')}`;
  }
}
