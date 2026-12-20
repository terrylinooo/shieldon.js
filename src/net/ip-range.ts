import { InvalidArgumentError } from '../errors.js';
import { trim } from '../support/php.js';
import { isV4Mapped, maskBytes, packIp } from './bytes.js';
import { bytesEqual, formatIp, parseIp } from './ip-text.js';

function invalid(notation: string): InvalidArgumentError {
  return new InvalidArgumentError(`"${notation}" is not a valid IP address or CIDR range.`);
}

/**
 * One IP address or CIDR range, IPv4 or IPv6.
 */
export class IpRange {
  private constructor(
    /** The notation as it was written, trimmed. */
    readonly notation: string,
    private readonly network: Uint8Array,
    private readonly maskBytes: Uint8Array,
    private readonly prefixLength: number,
  ) {
    Object.freeze(this);
  }

  /**
   * Parse "192.0.2.1", "192.0.2.0/24", "2001:db8::1" or "2001:db8::/32".
   *
   * Addresses are compared in {@link IpAddress.pack} form, where IPv4-mapped
   * addresses are plain IPv4. A mapped range of /96 or longer
   * (::ffff:192.0.2.0/120) is therefore stored as IPv4, but a wider IPv6
   * range that merely covers the mapped block (::/0, ::ffff:0:0/80) never
   * matches a mapped address: list IPv4 ranges for IPv4 clients.
   *
   * @throws {InvalidArgumentError} when the notation is not valid.
   */
  static parse(notation: string): IpRange {
    const trimmed = trim(notation);
    const slash = trimmed.indexOf('/');
    const address = slash === -1 ? trimmed : trimmed.slice(0, slash);
    let packed = parseIp(address);

    if (packed === null) {
      throw invalid(trimmed);
    }

    const bits = packed.length * 8;
    let prefix = bits;

    if (slash !== -1) {
      const given = trimmed.slice(slash + 1);

      if (!/^(?:0|[1-9][0-9]{0,2})$/.test(given) || Number(given) > bits) {
        throw invalid(trimmed);
      }

      prefix = Number(given);
    }

    // ::ffff:192.0.2.0/120 describes IPv4 addresses; store it as IPv4 so it
    // matches the canonical form IpAddress.pack() returns.
    if (bits === 128 && prefix >= 96 && isV4Mapped(packed)) {
      packed = packed.slice(12);
      prefix -= 96;
    }

    const mask = IpRange.mask(new Uint8Array(packed.length).fill(0xff), prefix);

    return new IpRange(trimmed, IpRange.mask(packed, prefix), mask, prefix);
  }

  contains(ip: string): boolean {
    const packed = packIp(ip);

    return packed !== null && this.containsPacked(packed);
  }

  /**
   * @param packed An address in {@link IpAddress.pack} form.
   */
  containsPacked(packed: Uint8Array): boolean {
    return (
      packed.length === this.network.length &&
      packed.every((byte, i) => (byte & (this.maskBytes[i] ?? 0)) === this.network[i])
    );
  }

  isSingleAddress(): boolean {
    return this.prefixLength === this.network.length * 8;
  }

  isIpv4(): boolean {
    return this.network.length === 4;
  }

  prefix(): number {
    return this.prefixLength;
  }

  /**
   * The canonical CIDR form, the network address and its prefix
   * ("192.0.2.0/24", "2001:db8::/32", "192.0.2.1/32"), the same however
   * the range was written.
   */
  cidr(): string {
    return `${formatIp(this.network)}/${String(this.prefixLength)}`;
  }

  /**
   * Whether the two ranges share at least one address: one of them holds
   * the other, since CIDR ranges never partly overlap. An IPv4 and an
   * IPv6 range never do.
   */
  overlaps(other: IpRange): boolean {
    if (this.network.length !== other.network.length) {
      return false;
    }

    const prefix = Math.min(this.prefixLength, other.prefixLength);

    return bytesEqual(IpRange.mask(this.network, prefix), IpRange.mask(other.network, prefix));
  }

  /**
   * The network part of a binary address: its first `prefix` bits, the
   * rest zeroed. Returns a new array.
   */
  static mask(packed: Uint8Array, prefix: number): Uint8Array {
    return maskBytes(packed, prefix);
  }
}
