import type { AlertWriter } from '../contracts/alert-writer.js';
import { listen, type ListenerEntry } from '../dispatch/event-dispatcher.js';
import { AlertKind, alertKindFromEvent } from '../enums/alert-kind.js';
import { BanEscalated } from '../events/ban-escalated.js';
import { IpBanned } from '../events/ip-banned.js';
import { enumCases, enumTryFrom } from '../support/enum.js';
import { debugType } from '../support/php.js';
import type { Alert } from './alert.js';
import type { AlertChannels } from './alert-channels.js';
import { AlertComposer } from './alert-composer.js';
import { AlertLog, type AlertReport } from './alert-log.js';
import type { AlertThrottle } from './alert-throttle.js';
import { InvalidAlertSettingError } from './invalid-alert-setting.js';
import { ThrottleDecision } from './throttle-decision.js';

/** What SendBanAlerts works with besides its channels (PHP named arguments). */
export interface SendBanAlertsOptions {
  /** Words the alerts; an English AlertComposer by default. */
  writer?: AlertWriter;
  /**
   * The kinds to alert about, as AlertKind values ("ban_escalated",
   * "temporary_ban", "manual_ban", "honeypot_ban", "probe_ban",
   * "stage_ban"); permanent bans only by default, as in 2.x.
   */
  kinds?: readonly string[];
  /** Receives each failure and the name of the channel, or "@throttle" or "@writer". */
  report?: AlertReport | null;
}

/**
 * A listener that turns the firewall's bans (IpBanned and BanEscalated)
 * into alerts, for setups without a framework.
 *
 * Register it with the EventDispatcher in Core:
 * `new EventDispatcher(alerts.listeners())`. It runs inside the request
 * that caused the ban and never rejects into it: a channel, the
 * throttle's store or the writer that fails is passed to `report`, or
 * written to standard error without it, and a `report` that throws is
 * logged as well.
 *
 * With an AlertThrottle, one alert of each kind is sent per window and
 * the rest are summed up once the window is over (see AlertThrottle). A
 * ban then sends at most two messages per channel, the summary of earlier
 * windows and its own alert, so the request waits at worst about
 * 2 x channels x the HTTP client's timeout. When the throttle's store
 * fails, nothing is sent (the failure is reported): without the count, a
 * flood of bans would flood the channels. Call flush() from a scheduled
 * job, at least once per window, so the summary of a window also goes out
 * when no ban follows it.
 *
 * Nothing is retried. The throttle counts an alert before it is sent, so
 * when the first alert of a window fails, the window's summary still says
 * "N more", and a summary that fails is not sent again; the failure is
 * reported, and the firewall's logs list every ban.
 *
 * With no channels, it does nothing, and touches no store.
 */
export class SendBanAlerts {
  private readonly kinds: readonly AlertKind[];

  private readonly writer: AlertWriter;

  private readonly report: AlertReport | null;

  /** handle(), bound to this, so listeners() always lists the same function. */
  private readonly listener: (event: object) => Promise<void>;

  /**
   * Built through throttled() or unthrottled(), which say whether a
   * flood of bans is held back.
   *
   * @throws {InvalidAlertSettingError} when a kind is not an AlertKind value.
   */
  private constructor(
    private readonly channels: AlertChannels,
    private readonly throttle: AlertThrottle | null,
    options: SendBanAlertsOptions,
  ) {
    const known = new Set<AlertKind>();

    for (const kind of options.kinds ?? [AlertKind.BanEscalated]) {
      const value = enumTryFrom(AlertKind, kind);

      if (value === null) {
        throw new InvalidAlertSettingError(
          `Unknown alert kind ${typeof kind === 'string' ? `"${kind}"` : debugType(kind)}; use an AlertKind or one of ${enumCases(AlertKind).join(', ')}.`,
          'kinds',
        );
      }

      known.add(value);
    }

    this.kinds = [...known];
    this.writer = options.writer ?? new AlertComposer();
    this.report = options.report ?? null;
    this.listener = (event) => this.handle(event);
    Object.freeze(this);
  }

  /**
   * Alerts held back by `throttle`: one per kind and window, then a summary.
   *
   * @throws {InvalidAlertSettingError} when a kind is unknown, so a typo never silences the alerts.
   */
  static throttled(
    channels: AlertChannels,
    throttle: AlertThrottle,
    options: SendBanAlertsOptions = {},
  ): SendBanAlerts {
    return new SendBanAlerts(channels, throttle, options);
  }

  /**
   * An alert for every ban, for kinds a flood cannot cause, such as
   * AlertKind.ManualBan alone: without a throttle, every ban sends its
   * alert while the request waits.
   *
   * @throws {InvalidAlertSettingError} when a kind is unknown, so a typo never silences the alerts.
   */
  static unthrottled(channels: AlertChannels, options: SendBanAlertsOptions = {}): SendBanAlerts {
    return new SendBanAlerts(channels, null, options);
  }

  /** Send the alert `event` calls for, if it is a ban of a kind alerted about (PHP `__invoke()`). */
  async handle(event: object): Promise<void> {
    if (this.channels.isEmpty() || !(event instanceof IpBanned || event instanceof BanEscalated)) {
      return;
    }

    const kind = alertKindFromEvent(event);

    if (!this.kinds.includes(kind)) {
      return;
    }

    let decision: ThrottleDecision;

    try {
      decision = this.throttle === null ? new ThrottleDecision(true) : await this.throttle.hit(kind);
    } catch (error) {
      // Without the throttle's count, sending could flood the channels.
      await this.fail(error, '@throttle');

      return;
    }

    const summary = decision.summary;

    if (summary !== null) {
      await this.deliver(() => this.writer.summary(summary));
    }

    if (decision.send) {
      await this.deliver(() => this.writer.forBan(event));
    }
  }

  /**
   * Send the summaries of past windows that are still due, one per kind.
   *
   * Call it from a scheduled job built like the requests' listener: the
   * same CounterStore, and an AlertThrottle with the same window and
   * scope, with the same kinds (share one bootstrap module). The counts
   * are keyed by scope and window, so a job built otherwise finds
   * nothing, and the summaries are dropped unreported once their lookback
   * is over.
   */
  async flush(): Promise<void> {
    if (this.channels.isEmpty() || this.throttle === null) {
      return;
    }

    let due;

    try {
      due = await this.throttle.due(this.kinds);
    } catch (error) {
      await this.fail(error, '@throttle');

      return;
    }

    for (const summary of due) {
      await this.deliver(() => this.writer.summary(summary));
    }
  }

  /** This listener for the events it handles, for EventDispatcher. */
  listeners(): ListenerEntry[] {
    return [listen(IpBanned, this.listener), listen(BanEscalated, this.listener)];
  }

  private async deliver(write: () => Alert | Promise<Alert>): Promise<void> {
    let alert: Alert;

    try {
      alert = await write();
    } catch (error) {
      await this.fail(error, '@writer');

      return;
    }

    for (const [channel, failure] of await this.channels.send(alert)) {
      if (failure !== null) {
        await this.fail(failure, channel);
      }
    }
  }

  private async fail(error: unknown, source: string): Promise<void> {
    await AlertLog.report(this.report, AlertLog.asError(error), source, `send an alert through ${source}`);
  }
}
