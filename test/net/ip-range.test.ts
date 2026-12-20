import { describe, expect, it } from 'vitest';
import { IpRange } from '../../src/net/ip-range.js';

describe('IpRange', () => {
  it.each([
    ['address', '192.0.2.1', '192.0.2.1/32', 32, true],
    ['range, host bits set', '192.0.2.77/24', '192.0.2.0/24', 24, true],
    ['IPv6 written long', '2001:0DB8:0000::0001', '2001:db8::1/128', 128, false],
    ['IPv6 range', '2001:db8:1:2::/48', '2001:db8:1::/48', 48, false],
    ['IPv4-mapped', '::ffff:192.0.2.1', '192.0.2.1/32', 32, true],
  ])('gives the canonical CIDR form, the prefix and the family (%s)', (_, notation, cidr, prefix, ipv4) => {
    const range = IpRange.parse(notation);

    expect(range.cidr()).toBe(cidr);
    expect(range.prefix()).toBe(prefix);
    expect(range.isIpv4()).toBe(ipv4);
  });

  it.each([
    ['address in range', '10.1.2.3', '10.0.0.0/8', true],
    ['same address', '8.8.8.8', '8.8.8.8/32', true],
    ['disjoint', '10.0.0.0/8', '11.0.0.0/8', false],
    ['nested IPv6', '2001:db8::/32', '2001:db8:1::/48', true],
    ['IPv4 and IPv6', '0.0.0.0/0', '::/0', false],
  ])('says whether two ranges share an address (%s)', (_, a, b, overlap) => {
    expect(IpRange.parse(a).overlaps(IpRange.parse(b))).toBe(overlap);
    expect(IpRange.parse(b).overlaps(IpRange.parse(a))).toBe(overlap);
  });

  it('masks bytes to a prefix, clamped to the address length', () => {
    const bytes = Uint8Array.from([255, 255, 255, 255]);

    expect(Array.from(IpRange.mask(bytes, 20))).toEqual([255, 255, 240, 0]);
    expect(Array.from(IpRange.mask(bytes, -1))).toEqual([0, 0, 0, 0]);
    expect(Array.from(IpRange.mask(bytes, 40))).toEqual([255, 255, 255, 255]);
  });

  it('keeps the notation as written, trimmed, and is immutable', () => {
    const range = IpRange.parse(' 192.0.2.77/24 ');

    expect(range.notation).toBe('192.0.2.77/24');
    expect(Object.isFrozen(range)).toBe(true);
  });
});
