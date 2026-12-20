import { BanEscalated } from '../events/ban-escalated.js';
import type { IpBanned } from '../events/ip-banned.js';
import { Reason } from './reason.js';
import { RuleType } from './rule-type.js';

/**
 * Which kind of ban an alert to administrators is about. A test alert, or
 * a message of your own, has no kind (`Alert.kind` is null).
 *
 * The values double as the event names the framework integrations use in
 * their configuration, so one list of names serves every platform.
 */
export const AlertKind = {
  /** A temporarily banned visitor kept sending requests; the ban became permanent. */
  BanEscalated: 'ban_escalated',
  /** A visitor tripped a filter and is banned for a while. */
  TemporaryBan: 'temporary_ban',
  /** An administrator banned an address. */
  ManualBan: 'manual_ban',
  /** A client requested a decoy URL of the honeypot and is banned. */
  HoneypotBan: 'honeypot_ban',
  /**
   * A client kept requesting paths vulnerability scanners try and is
   * banned. Apart from honeypot_ban: such probes are the internet's
   * background noise, far more frequent than a decoy URL's hit, so a
   * site may want the one alert without the other.
   */
  ProbeBan: 'probe_ban',
  /** Another stage (an app's) asked for a ban with its deny (RequestedBans). */
  StageBan: 'stage_ban',
} as const;

export type AlertKind = (typeof AlertKind)[keyof typeof AlertKind];

/** The kind of alert a ban event calls for (PHP `AlertKind::fromEvent()`). */
export function alertKindFromEvent(event: IpBanned | BanEscalated): AlertKind {
  if (event instanceof BanEscalated) {
    return AlertKind.BanEscalated;
  }

  if (event.manual) {
    return AlertKind.ManualBan;
  }

  // Without an administrator, only a stage's request stores a deny.
  if (event.rule.type === RuleType.Deny) {
    switch (event.rule.reason) {
      case Reason.Honeypot:
        return AlertKind.HoneypotBan;
      case Reason.ScanProbe:
        return AlertKind.ProbeBan;
      default:
        return AlertKind.StageBan;
    }
  }

  return AlertKind.TemporaryBan;
}
