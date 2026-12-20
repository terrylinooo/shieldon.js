import { EdgeExclusion } from '../enums/edge-exclusion.js';
import { InvalidArgumentError } from '../errors.js';
import { IpRange } from '../net/ip-range.js';
import { RESERVED_RANGES } from '../net/special-purpose.js';
import { debugType } from '../support/php.js';
import type { EdgeEntry } from './edge-entry.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

/** The settings of an EdgeSafety. */
export interface EdgeSafetyOptions {
  /** Addresses and CIDR ranges you list, such as the server's own, its load balancers or the office. */
  neverBlock?: Iterable<unknown>;
  /** The allow list (IpRule's `allow`): addresses and CIDR ranges. */
  allowed?: Iterable<unknown>;
  /**
   * Given a single address, whether it is a verified crawler, such as
   * `(ip) => trustedBotRule.isVerified(ip)`. May be async.
   */
  isTrustedBot?: ((ip: string) => boolean | Promise<boolean>) | null;
}

/**
 * The addresses an edge firewall must never be told to block, whatever
 * the firewall decided about them.
 *
 * - Special-purpose ranges (RESERVED): private, loopback, link-local,
 *   documentation, multicast and the like. Pushed to the edge they would
 *   block nothing from the internet, or something of your own.
 * - `neverBlock`: addresses and ranges you list, such as the server's
 *   own addresses, its load balancers or the office.
 * - `allowed`: the allow list (IpRule's `allow`); a ban of an allowed
 *   address is a mistake the edge must not repeat for every visitor.
 * - `isTrustedBot`: a verified crawler (TrustedBotRule.isVerified()).
 *
 * An entry is refused when it shares any address with one of them, so a
 * range a driver widened an address to never covers a protected address.
 */
export class EdgeSafety {
  /**
   * Not globally reachable, from the IANA special-purpose registries,
   * plus multicast and the IPv4 reserved block. 2001::/23 is refused
   * whole, though a few addresses in it are reachable: refusing too much
   * only leaves a ban to the firewall.
   */
  static readonly RESERVED: readonly string[] = RESERVED_RANGES;

  private readonly reserved: readonly IpRange[];

  private readonly neverBlock: readonly IpRange[];

  private readonly allowed: readonly IpRange[];

  private readonly isTrustedBot: ((ip: string) => boolean | Promise<boolean>) | null;

  /**
   * @throws {InvalidEdgeSettingError} when an entry of `neverBlock` or `allowed` is not an address or range.
   */
  constructor(options: EdgeSafetyOptions = {}) {
    this.reserved = EdgeSafety.RESERVED.map((range) => IpRange.parse(range));
    this.neverBlock = EdgeSafety.ranges(options.neverBlock ?? [], 'never_block');
    this.allowed = EdgeSafety.ranges(options.allowed ?? [], 'allowed');
    this.isTrustedBot = options.isTrustedBot ?? null;
    Object.freeze(this);
  }

  /** Why `entry` must not be pushed, or null when it may be. */
  async exclusion(entry: EdgeEntry): Promise<EdgeExclusion | null> {
    const range = entry.range();

    if (EdgeSafety.overlaps(range, this.reserved)) {
      return EdgeExclusion.Reserved;
    }

    if (EdgeSafety.overlaps(range, this.neverBlock)) {
      return EdgeExclusion.NeverBlock;
    }

    if (EdgeSafety.overlaps(range, this.allowed)) {
      return EdgeExclusion.Allowed;
    }

    if (this.isTrustedBot !== null && range.isSingleAddress() && (await this.isTrustedBot(entry.notation()))) {
      return EdgeExclusion.TrustedBot;
    }

    return null;
  }

  private static overlaps(range: IpRange, ranges: readonly IpRange[]): boolean {
    return ranges.some((other) => range.overlaps(other));
  }

  private static ranges(entries: Iterable<unknown>, key: string): IpRange[] {
    const ranges: IpRange[] = [];

    for (const entry of entries) {
      try {
        if (typeof entry !== 'string') {
          throw new InvalidArgumentError('Not a string.');
        }

        ranges.push(IpRange.parse(entry));
      } catch {
        throw new InvalidEdgeSettingError(
          `Every entry of ${key} must be an IP address or CIDR range, ${
            typeof entry === 'string' ? `"${entry}"` : debugType(entry)
          } given.`,
          key,
        );
      }
    }

    return ranges;
  }
}
