import { listen, type ListenerEntry } from '../dispatch/event-dispatcher.js';
import { BanEscalated } from '../events/ban-escalated.js';
import { IpBanned } from '../events/ip-banned.js';
import type { SendBanAlerts } from './send-ban-alerts.js';

/**
 * Holds the ban events of a request and sends their alerts when send() is
 * called, so the visitor does not wait for the channels.
 *
 * Register its listeners instead of SendBanAlerts', and call send() once
 * the response is out:
 *
 *     const deferred = new DeferredAlerts(alerts);
 *     const events = new EventDispatcher(deferred.listeners());
 *     res.on('finish', () => void deferred.send());
 *
 * One instance can serve every request, as a Firewall that lives for the
 * whole process does: send() takes all the events held so far at once and
 * sends each exactly once, so concurrent requests never send an event
 * twice (one request's send() may carry another's events along). The
 * events are kept in this object only: send() before the process ends,
 * or they are lost. Like SendBanAlerts, it never rejects.
 */
export class DeferredAlerts {
  private pending: object[] = [];

  /** hold(), bound to this, so listeners() always lists the same function. */
  private readonly listener: (event: object) => void;

  constructor(private readonly alerts: SendBanAlerts) {
    this.listener = (event) => {
      this.hold(event);
    };
  }

  /** Keep `event` for send() (PHP `__invoke()`). */
  hold(event: object): void {
    this.pending.push(event);
  }

  /**
   * Send the alerts of the events kept so far, in the order they came,
   * and forget them, so a second call sends nothing twice.
   */
  async send(): Promise<void> {
    const pending = this.pending;
    this.pending = [];

    for (const event of pending) {
      await this.alerts.handle(event);
    }
  }

  /** This holder for the events SendBanAlerts handles, for EventDispatcher. */
  listeners(): ListenerEntry[] {
    return [listen(IpBanned, this.listener), listen(BanEscalated, this.listener)];
  }
}
