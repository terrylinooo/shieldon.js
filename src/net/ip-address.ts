import { InvalidArgumentError } from '../errors.js';
import { assertInt } from '../support/php.js';
import { maskBytes, packIp } from './bytes.js';
import { bytesEqual, formatIp } from './ip-text.js';

/**
 * Helpers for comparing IP addresses in their binary form.
 */
export class IpAddress {
  /**
   * The canonical binary form of an IP address, or null when it is not one.
   *
   * IPv4-mapped IPv6 addresses (::ffff:192.0.2.1) collapse to their IPv4
   * form, so a dual-stack server and an IPv4 list agree.
   */
  static pack(ip: string): Uint8Array | null {
    return packIp(ip);
  }

  /**
   * The canonical text form of an IP address, or null when it is not one:
   * lower case, IPv6 compressed, IPv4-mapped addresses as plain IPv4.
   */
  static canonical(ip: string): string | null {
    const packed = IpAddress.pack(ip);

    return packed === null ? null : formatIp(packed);
  }

  static equals(a: string, b: string): boolean {
    const packed = IpAddress.pack(a);
    const other = IpAddress.pack(b);

    return packed !== null && other !== null && bytesEqual(packed, other);
  }

  /**
   * @throws {InvalidArgumentError} when the prefix is not between 1 and 128.
   */
  static assertIpv6Prefix(prefix: number): void {
    assertInt(prefix, 'prefix');

    if (prefix < 1 || prefix > 128) {
      throw new InvalidArgumentError(`An IPv6 prefix must be between 1 and 128, ${String(prefix)} given.`);
    }
  }

  /**
   * A stable key for per-client counters.
   *
   * IPv4 addresses are kept whole. IPv6 addresses are cut to their first
   * `ipv6Prefix` bits, because one subscriber usually owns a whole /64 and
   * could otherwise rotate addresses to dodge every limit.
   */
  static clientKey(ip: string, ipv6Prefix = 64): string {
    assertInt(ipv6Prefix, 'ipv6Prefix');
    const packed = IpAddress.pack(ip);

    if (packed === null) {
      return ip;
    }

    if (packed.length === 4) {
      return formatIp(packed);
    }

    const network = maskBytes(packed, ipv6Prefix);

    return formatIp(network) + (ipv6Prefix < 128 ? `/${String(ipv6Prefix)}` : '');
  }
}
