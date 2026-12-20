import type { Alert } from '../alerts/alert.js';
import type { Suppressed } from '../alerts/suppressed.js';
import type { BanEscalated } from '../events/ban-escalated.js';
import type { IpBanned } from '../events/ip-banned.js';

/**
 * Words the alerts about the firewall's bans.
 *
 * Core ships AlertComposer, in English unless you pass it your own
 * messages; implement this to word them some other way entirely. A writer
 * of your own may answer with a Promise (to load translations, say);
 * SendBanAlerts awaits it.
 *
 * Each kind of event has its own method, so alerts about other events
 * (a flood of blocked visitors, say) will come as new methods, added in a
 * major release, rather than by widening forBan(), whose events stay the
 * two kinds of ban.
 */
export interface AlertWriter {
  /**
   * The alert about one ban: a new one (IpBanned) or one made permanent
   * (BanEscalated).
   */
  forBan(event: IpBanned | BanEscalated): Alert | Promise<Alert>;

  /** The summary of the alerts of one kind AlertThrottle held back. */
  summary(suppressed: Suppressed): Alert | Promise<Alert>;

  /** A message to check that a channel works; its kind is null. */
  test(now: Date): Alert | Promise<Alert>;
}
