import { describe, expect, it } from 'vitest';
import { InvalidArgumentError } from '../../src/errors.js';
import { IpAddress } from '../../src/net/ip-address.js';

describe('IpAddress', () => {
  it.each([
    ['IPv4', '192.0.2.1', '192.0.2.1'],
    ['IPv6 upper case, uncompressed', '2001:DB8:0:0:0:0:0:1', '2001:db8::1'],
    ['IPv4-mapped', '::ffff:192.0.2.1', '192.0.2.1'],
    ['IPv4-mapped in hex', '::FFFF:C000:0201', '192.0.2.1'],
    ['not an address', '192.0.2.300', null],
    ['a range', '192.0.2.0/24', null],
  ])('writes addresses in canonical form (%s)', (_, ip, canonical) => {
    expect(IpAddress.canonical(ip)).toBe(canonical);
  });

  it.each([
    ['IPv4', '192.0.2.1', 64, '192.0.2.1'],
    ['IPv4-mapped', '::ffff:192.0.2.1', 64, '192.0.2.1'],
    ['IPv6 /64', '2001:db8:1:2:3:4:5:6', 64, '2001:db8:1:2::/64'],
    ['IPv6 /48', '2001:db8:1:2:3:4:5:6', 48, '2001:db8:1::/48'],
    ['IPv6 whole', '2001:DB8::1', 128, '2001:db8::1'],
    ['not an address, kept as given', 'unknown', 64, 'unknown'],
  ])('keys clients by IPv4 address or IPv6 network (%s)', (_, ip, prefix, key) => {
    expect(IpAddress.clientKey(ip, prefix)).toBe(key);
  });

  it('compares addresses in binary form', () => {
    expect(IpAddress.equals('2001:db8::1', '2001:DB8:0::1')).toBe(true);
    expect(IpAddress.equals('192.0.2.1', '192.0.2.2')).toBe(false);
    expect(IpAddress.equals('garbage', 'garbage')).toBe(false);
    expect(IpAddress.equals('192.0.2.1', 'garbage')).toBe(false);
  });

  it('checks IPv6 prefixes', () => {
    expect(() => {
      IpAddress.assertIpv6Prefix(1);
      IpAddress.assertIpv6Prefix(128);
    }).not.toThrow();
    expect(() => {
      IpAddress.assertIpv6Prefix(0);
    }).toThrow(new InvalidArgumentError('An IPv6 prefix must be between 1 and 128, 0 given.'));
    expect(() => {
      IpAddress.assertIpv6Prefix(129);
    }).toThrow(InvalidArgumentError);
    expect(() => {
      IpAddress.assertIpv6Prefix(64.5);
    }).toThrow(TypeError);
  });

  it.each([
    ['::', '::'],
    ['::1', '::1'],
    ['1::', '1::'],
    ['1:0:0:2:0:0:0:3', '1:0:0:2::3'],
    ['1:0:0:2:0:0:3:4', '1::2:0:0:3:4'],
    ['1:0:2:3:4:5:6:7', '1:0:2:3:4:5:6:7'],
    ['1:2:3:4:5:6:7::', '1:2:3:4:5:6:7:0'],
    ['::1.2.3.4', '::1.2.3.4'],
    ['::0:1.2.3.4', '::1.2.3.4'],
    ['1:2:3:4:5:6:1.2.3.4', '1:2:3:4:5:6:102:304'],
    ['1::1.2.3.4', '1::102:304'],
    ['0.0.0.0', '0.0.0.0'],
    ['::2:3', '::0.2.0.3'],
  ])('writes %s as glibc inet_ntop() does', (ip, canonical) => {
    expect(IpAddress.canonical(ip)).toBe(canonical);
  });

  it.each([
    '',
    'not-an-ip',
    '01.2.3.4',
    '1.2.3',
    '1.2.3.4.5',
    '1.2.3.256',
    ' 1.2.3.4',
    ':',
    ':1::',
    '1:',
    '1::2::3',
    '12345::',
    '1:2:3:4:5:6:7:8:9',
    '1:2:3:4:5:6:7:8::',
    '::1:2:3:4:5:6:7:8',
    '1:2:3:4:5:6:7',
    ':1.2.3.4',
    '1.2.3.4::',
    '::1.2.3',
    '1:2:3:4:5:6:7:1.2.3.4',
    '1:::1.2.3.4',
    'fe80::1%eth0',
    'g::1',
  ])('refuses %j as PHP filter_var() does', (ip) => {
    expect(IpAddress.pack(ip)).toBeNull();
  });
});
