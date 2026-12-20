import type { RuleType } from '../enums/rule-type.js';
import type { Rule } from '../rules/rule.js';

/**
 * Stored allow and deny decisions, one per IP address (2.x rule table).
 *
 * IP addresses are passed in canonical form (IpAddress.canonical(), as
 * Visitor.ip and Rule.ip hold them). A rule whose expiry has passed is
 * treated as missing by every method except prune(), which deletes it.
 * Implementations read the current time from their Clock. Every method
 * is asynchronous: stores do I/O.
 */
export interface RuleRepository {
  /** The active rule for an IP address, or null when there is none. */
  find(ip: string): Promise<Rule | null>;

  /** Store a rule, replacing any rule for the same IP address. */
  save(rule: Rule): Promise<void>;

  /**
   * Delete the rule for an IP address, active or expired. Resolves to
   * whether there was one.
   *
   * Given `types`, the rule is deleted only when it is of one of them, in
   * the same write: an action that read a ban never deletes an allow
   * saved since, and the other way round.
   */
  delete(ip: string, ...types: RuleType[]): Promise<boolean>;

  /**
   * Count one more request from a visitor covered by an active rule and
   * resolve to the new attempt count, atomically.
   *
   * The count goes up by one when the previous attempt (or, before the
   * first, the rule's creation) was at most `within` seconds ago, drops to
   * zero when it was more than `resetAfter` seconds ago, and stays the same
   * in between. Either way the attempt time becomes now. Resolves to zero
   * and changes nothing when there is no active rule.
   */
  recordAttempt(ip: string, within: number, resetAfter: number): Promise<number>;

  /**
   * Turn the active temporary ban of an IP address into a permanent one,
   * Rule.escalated() at the current time, in one conditional write.
   * Resolves to false and changes nothing when the address has no active
   * temporary ban, for instance because it was lifted or replaced since
   * it was read: a rule saved meanwhile is never overwritten.
   */
  escalate(ip: string): Promise<boolean>;

  /**
   * Delete the active temporary ban of an IP address, as passing a
   * challenge does, in one conditional write. Resolves to false and
   * changes nothing when the address has no active temporary ban: a
   * permanent ban or an allow saved since the ban was read is never
   * deleted.
   */
  lift(ip: string): Promise<boolean>;

  /** Active rules, newest first, optionally of one type. */
  list(type?: RuleType | null, limit?: number, offset?: number): Promise<readonly Rule[]>;

  /** The number of active rules, optionally of one type. */
  count(type?: RuleType | null): Promise<number>;

  /**
   * Active bans the edge firewalls get, newest first (as list()): with
   * `manual`, the Deny rules with Reason.ManualBan, whatever their
   * expiry; without, the other Deny rules that never expire. A ban a
   * stage asked for with an expiry is in neither, so reading these
   * scales with what is pushed, not with every automatic ban. Pages go
   * by key: `after` is the last rule of the previous page, so rules
   * saved or deleted meanwhile neither repeat nor skip one.
   */
  edgeBans(manual: boolean, limit: number, after?: Rule | null): Promise<readonly Rule[]>;

  /** The number of rules edgeBans() gives, both kinds. */
  countEdgeBans(): Promise<number>;

  /**
   * Delete every rule that expired at or before `cutoff`, usually the
   * current time. Resolves to how many were deleted. Meant for a
   * scheduled clean-up, not the request path.
   */
  prune(cutoff: Date): Promise<number>;
}
