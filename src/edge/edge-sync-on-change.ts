import { listen, type ListenerEntry } from '../dispatch/event-dispatcher.js';
import { RuleType } from '../enums/rule-type.js';
import { InvalidArgumentError } from '../errors.js';
import { BanEscalated } from '../events/ban-escalated.js';
import { ExpiredPruned } from '../events/expired-pruned.js';
import { IpAllowed } from '../events/ip-allowed.js';
import { IpBanned } from '../events/ip-banned.js';
import { IpUnbanned } from '../events/ip-unbanned.js';
import { SettingsUpdated } from '../events/settings-updated.js';
import type { Settings } from '../settings/settings.js';
import { DesiredBlocklist } from './desired-blocklist.js';

/** What an EdgeSyncOnChange takes besides the run and the settings. */
export interface EdgeSyncOnChangeOptions {
  /** Seconds a sync waits after the change that called for it, so a burst of bans goes in one run: 10 by default. */
  delay?: number;
  /** Hears what a run, or reading the settings, threw: nothing by default (the next scheduled sync catches up). */
  report?: (error: unknown) => void;
}

/** The setting whose change can take a ban off the edge. */
const ALLOW_LIST = 'rules.ip.allow';

/**
 * Runs an edge sync soon after what the edge should block may have
 * changed (PHP `QueueEdgeSync`), while `edge.sync_on_change` is on (the
 * default; the switch on the panel's Edge firewalls page): a permanent
 * ban stored, escalated or lifted, an address allowed (it may have been
 * banned), the allow list or an edge setting changed, expired rules
 * deleted. Temporary bans, and bans a stage asked for with an expiry (the
 * honeypot's), are never pushed, so they call for nothing.
 *
 * One run waits at a time, `delay` seconds after the first change: the
 * changes that come before it go in the same run. It is kept in this
 * process (a timer that does not keep the process alive), so a process
 * that ends before it lost it, and the scheduled sync catches up. It
 * never rejects into the request that dispatched the event.
 *
 *     const onChange = shieldon.edgeSyncOnChange();
 *     const events = new EventDispatcher(onChange.listeners());
 */
export class EdgeSyncOnChange {
  private readonly delay: number;

  private readonly report: (error: unknown) => void;

  private timer: ReturnType<typeof setTimeout> | null = null;

  /** handle(), bound to this, so listeners() always lists the same function. */
  private readonly listener: (event: object) => Promise<void>;

  /**
   * @param run Runs one sync, such as `() => shieldon.runEdgeSync()`.
   * @param settings Reads the settings in force (the firewall's SettingsLoader).
   * @throws {InvalidArgumentError} when `delay` is negative or not a number.
   */
  constructor(
    private readonly run: () => Promise<unknown>,
    private readonly settings: { load(): Promise<Settings> },
    options: EdgeSyncOnChangeOptions = {},
  ) {
    const delay = options.delay ?? 10;

    if (!Number.isFinite(delay) || delay < 0) {
      throw new InvalidArgumentError(`The delay must be zero seconds or more, ${String(delay)} given.`);
    }

    this.delay = delay;
    this.report = options.report ?? (() => undefined);
    this.listener = (event) => this.handle(event);
  }

  /** Whether `event` can change what the edge should hold (PHP `QueueEdgeSync::handle()`). */
  static relevant(event: object): boolean {
    if (event instanceof IpBanned) {
      return DesiredBlocklist.pushes(event.rule);
    }

    if (event instanceof IpUnbanned) {
      return event.rule.type === RuleType.Deny;
    }

    if (event instanceof ExpiredPruned) {
      return event.rules > 0;
    }

    if (event instanceof SettingsUpdated) {
      return [...event.stored, ...event.forgotten].some((key) => key === ALLOW_LIST || key.startsWith('edge.'));
    }

    return event instanceof IpAllowed || event instanceof BanEscalated;
  }

  /** Queue a sync when `event` calls for one and `edge.sync_on_change` is on. Never rejects. */
  async handle(event: object): Promise<void> {
    if (!EdgeSyncOnChange.relevant(event) || this.timer !== null) {
      return;
    }

    try {
      if (!(await this.settings.load()).bool('edge.sync_on_change', true)) {
        return;
      }
    } catch (error) {
      this.report(error);

      return;
    }

    this.queue();
  }

  /** Queue a sync in `delay` seconds, unless one is waiting, and say whether this call queued it. */
  queue(): boolean {
    if (this.timer !== null) {
      return false;
    }

    this.timer = setTimeout(() => {
      this.timer = null;
      this.run().catch((error: unknown) => {
        this.report(error);
      });
    }, this.delay * 1000);
    this.timer.unref();

    return true;
  }

  /** Whether a sync is waiting to run. */
  pending(): boolean {
    return this.timer !== null;
  }

  /** Drop the sync that is waiting, if any: before the process ends, say. */
  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** This listener for every event that can call for a sync, for EventDispatcher. */
  listeners(): ListenerEntry[] {
    return [IpBanned, IpUnbanned, IpAllowed, BanEscalated, ExpiredPruned, SettingsUpdated].map((eventClass) =>
      listen(eventClass, this.listener),
    );
  }
}
