import { Timestamp } from '../clock/timestamp.js';
import { Reason } from '../enums/reason.js';
import { RuleType } from '../enums/rule-type.js';
import { InvalidArgumentError } from '../errors.js';
import { IpAddress } from '../net/ip-address.js';
import { assertInt } from '../support/php.js';

/**
 * A stored decision about one IP address: a manual allow or ban, or an
 * automatic temporary ban, with an optional expiry.
 *
 * Times are kept to the second, as every store keeps them. `attempts`
 * counts the requests a banned visitor kept sending in quick succession;
 * see RuleRepository.recordAttempt().
 */
export class Rule {
  /** The IP address in canonical form (IpAddress.canonical()). */
  readonly ip: string;

  readonly createdAt: Date;

  /** When the rule stops applying, or null when it never does. */
  readonly expiresAt: Date | null;

  /** When the last attempt was counted, or null before the first one. */
  readonly lastAttemptAt: Date | null;

  /**
   * @throws {InvalidArgumentError} when the IP is not valid, the expiry is
   *   not after the creation time or attempts is negative.
   */
  constructor(
    ip: string,
    readonly type: RuleType,
    readonly reason: Reason,
    createdAt: Date,
    expiresAt: Date | null = null,
    readonly attempts = 0,
    lastAttemptAt: Date | null = null,
  ) {
    const canonical = IpAddress.canonical(ip);

    if (canonical === null) {
      throw new InvalidArgumentError(`"${ip}" is not a valid IP address.`);
    }

    assertInt(attempts, 'attempts');
    this.ip = canonical;
    this.createdAt = Timestamp.truncate(createdAt);
    this.expiresAt = expiresAt === null ? null : Timestamp.truncate(expiresAt);
    this.lastAttemptAt = lastAttemptAt === null ? null : Timestamp.truncate(lastAttemptAt);

    if (this.expiresAt !== null && this.expiresAt.getTime() <= this.createdAt.getTime()) {
      throw new InvalidArgumentError('A rule must expire after it is created.');
    }

    if (attempts < 0) {
      throw new InvalidArgumentError(`Attempts cannot be negative, ${String(attempts)} given.`);
    }

    Object.freeze(this);
  }

  static allow(ip: string, now: Date, expiresAt: Date | null = null): Rule {
    return new Rule(ip, RuleType.Allow, Reason.IpAllowed, now, expiresAt);
  }

  static deny(ip: string, reason: Reason, now: Date, expiresAt: Date | null = null): Rule {
    return new Rule(ip, RuleType.Deny, reason, now, expiresAt);
  }

  static temporaryDeny(ip: string, reason: Reason, now: Date, expiresAt: Date): Rule {
    return new Rule(ip, RuleType.TemporaryDeny, reason, now, expiresAt);
  }

  isActiveAt(now: Date): boolean {
    return this.expiresAt === null || Timestamp.of(this.expiresAt) > Timestamp.of(now);
  }

  /** Seconds until the rule expires, at least one, or null when it never does. */
  secondsLeft(now: Date): number | null {
    return this.expiresAt === null ? null : Math.max(1, Timestamp.of(this.expiresAt) - Timestamp.of(now));
  }

  /** This rule after one more attempt at `now`; see RuleRepository.recordAttempt(). */
  afterAttempt(now: Date, within: number, resetAfter: number): Rule {
    const gap = Timestamp.of(now) - Timestamp.of(this.lastAttemptAt ?? this.createdAt);
    let attempts = this.attempts;

    if (gap <= within) {
      attempts++;
    } else if (gap > resetAfter) {
      attempts = 0;
    }

    return new Rule(this.ip, this.type, this.reason, this.createdAt, this.expiresAt, attempts, now);
  }

  /**
   * This rule turned into a permanent ban for the same reason, with its
   * attempt count reset, as 2.x did when a temporary ban escalated. The
   * attempt at `now` that triggered the escalation is its last attempt.
   */
  escalated(now: Date): Rule {
    return new Rule(this.ip, RuleType.Deny, this.reason, now, null, 0, now);
  }
}
