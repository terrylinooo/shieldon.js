import { InvalidArgumentError } from '../errors.js';
import { debugType, trim } from '../support/php.js';
import { IpAddress } from './ip-address.js';
import { IpRange } from './ip-range.js';

/** A map key for packed bytes. */
function keyOf(packed: Uint8Array): string {
  return Buffer.from(packed).toString('hex');
}

/**
 * A list of IP addresses and CIDR ranges, matched quickly.
 *
 * Single addresses go into a hash map (one lookup however long the list);
 * ranges are checked one by one.
 */
export class IpSet {
  private constructor(
    /** Hex of the binary address => notation. */
    private readonly addresses: ReadonlyMap<string, string>,
    private readonly ranges: readonly IpRange[],
  ) {
    Object.freeze(this);
  }

  /**
   * @throws {InvalidArgumentError} when an entry is not a valid address or range.
   */
  static from(entries: Iterable<unknown>): IpSet {
    const addresses = new Map<string, string>();
    const ranges: IpRange[] = [];

    for (const entry of entries) {
      if (typeof entry !== 'string') {
        throw new InvalidArgumentError(`IP lists must contain strings, ${debugType(entry)} given.`);
      }

      const range = IpRange.parse(entry);

      if (range.isSingleAddress()) {
        const packed = IpAddress.pack(trim(entry).split('/', 1)[0] ?? '');

        addresses.set(keyOf(packed ?? new Uint8Array()), range.notation);
      } else {
        ranges.push(range);
      }
    }

    return new IpSet(addresses, ranges);
  }

  isEmpty(): boolean {
    return this.addresses.size === 0 && this.ranges.length === 0;
  }

  /**
   * The entry that contains `ip`, as it was written, or null.
   */
  match(ip: string): string | null {
    const packed = IpAddress.pack(ip);

    if (packed === null) {
      return null;
    }

    const address = this.addresses.get(keyOf(packed));

    if (address !== undefined) {
      return address;
    }

    return this.ranges.find((range) => range.containsPacked(packed))?.notation ?? null;
  }

  contains(ip: string): boolean {
    return this.match(ip) !== null;
  }
}
