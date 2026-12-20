/**
 * Byte-level helpers shared by IpAddress and IpRange, kept apart so that
 * the net modules import one another in one direction only.
 *
 * @internal Not exported from the package root.
 */
import { assertInt } from '../support/php.js';
import { bytesEqual, parseIp } from './ip-text.js';

/** The first twelve bytes of an IPv4-mapped IPv6 address (::ffff:0:0/96). */
const V4_MAPPED_PREFIX = Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff]);

/** Whether 16 bytes are an IPv4-mapped IPv6 address. */
export function isV4Mapped(bytes: Uint8Array): boolean {
  return bytes.length === 16 && bytesEqual(bytes.subarray(0, 12), V4_MAPPED_PREFIX);
}

/** {@link IpAddress.pack}: the canonical binary form of an IP address, or null. */
export function packIp(ip: string): Uint8Array | null {
  const packed = parseIp(ip);

  if (packed === null) {
    return null;
  }

  return isV4Mapped(packed) ? packed.slice(12) : packed;
}

/** {@link IpRange.mask}: the first `prefix` bits of `packed`, the rest zeroed, as a new array. */
export function maskBytes(packed: Uint8Array, prefix: number): Uint8Array {
  assertInt(prefix, 'prefix');
  const bits = Math.max(0, Math.min(prefix, packed.length * 8));

  return packed.map((byte, i) => {
    const keep = Math.max(0, Math.min(8, bits - i * 8));

    return byte & ((0xff << (8 - keep)) & 0xff);
  });
}
