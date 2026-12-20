import { describe, expect, it } from 'vitest';
import { InvalidArgumentError } from '../../src/errors.js';
import { IpAddress } from '../../src/net/ip-address.js';
import { IpRange } from '../../src/net/ip-range.js';
import { IpSet } from '../../src/net/ip-set.js';

describe('IpSet', () => {
  it.each([
    ['exact match', '192.0.2.1', '192.0.2.1', true],
    ['exact mismatch', '192.0.2.1', '192.0.2.2', false],
    ['/24 inside', '192.0.2.0/24', '192.0.2.255', true],
    ['/24 outside', '192.0.2.0/24', '192.0.3.0', false],
    ['host bits in notation', '192.0.2.77/24', '192.0.2.1', true],
    ['/31 odd boundary', '10.0.0.6/31', '10.0.0.7', true],
    ['/31 outside', '10.0.0.6/31', '10.0.0.8', false],
    ['/1 upper half', '128.0.0.0/1', '255.255.255.255', true],
    ['/1 lower half', '128.0.0.0/1', '127.255.255.255', false],
    ['/0 matches everything', '0.0.0.0/0', '203.0.113.9', true],
    ['/32', '203.0.113.9/32', '203.0.113.9', true],
  ])('matches IPv4 addresses and ranges (%s)', (_, entry, ip, expected) => {
    expect(IpRange.parse(entry).contains(ip)).toBe(expected);
  });

  it.each([
    ['compressed and expanded forms', '2001:db8::1', '2001:0db8:0000:0000:0000:0000:0000:0001', true],
    ['upper case', '2001:DB8::/32', '2001:db8:ffff::1', true],
    ['/32 outside', '2001:db8::/32', '2001:db9::1', false],
    ['/64 inside', '2001:db8:1:2::/64', '2001:db8:1:2:ffff:ffff:ffff:ffff', true],
    ['/64 outside', '2001:db8:1:2::/64', '2001:db8:1:3::', false],
    ['/127', '2001:db8::/127', '2001:db8::1', true],
    ['/128 mismatch', '2001:db8::1/128', '2001:db8::2', false],
    ['/0', '::/0', 'fe80::1', true],
    ['loopback', '::1', '::1', true],
  ])('matches IPv6 addresses and ranges (%s)', (_, entry, ip, expected) => {
    expect(IpRange.parse(entry).contains(ip)).toBe(expected);
  });

  it('never matches across address families', () => {
    expect(IpRange.parse('0.0.0.0/0').contains('2001:db8::1')).toBe(false);
    expect(IpRange.parse('::/0').contains('192.0.2.1')).toBe(false);
  });

  it('treats IPv4-mapped IPv6 addresses as IPv4', () => {
    expect(IpRange.parse('192.0.2.0/24').contains('::ffff:192.0.2.10')).toBe(true);
    expect(IpRange.parse('::ffff:192.0.2.0/120').contains('192.0.2.10')).toBe(true);
    expect(IpSet.from(['192.0.2.10']).contains('::ffff:192.0.2.10')).toBe(true);
    expect(IpAddress.equals('::ffff:192.0.2.10', '192.0.2.10')).toBe(true);
  });

  it.each([
    '',
    'not-an-ip',
    '192.0.2.1/33',
    '192.0.2.1/',
    '192.0.2.1/-1',
    '192.0.2.1/08',
    '192.0.2.1/2a',
    '2001:db8::/129',
    '256.0.0.1',
    '192.0.2',
    '2001:db8::g',
    '192.0.2.1/24/8',
    'fe80::1%eth0',
  ])('rejects malformed entries (%j)', (entry) => {
    expect(() => IpRange.parse(entry)).toThrow(InvalidArgumentError);
  });

  it('rejects non-string list entries', () => {
    expect(() => IpSet.from([123])).toThrow(new InvalidArgumentError('IP lists must contain strings, int given.'));
  });

  it('reports which entry matched, as written', () => {
    const set = IpSet.from(['192.0.2.1', ' 198.51.100.0/24 ', '2001:db8::/32']);

    expect(set.match('192.0.2.1')).toBe('192.0.2.1');
    expect(set.match('198.51.100.20')).toBe('198.51.100.0/24');
    expect(set.match('2001:db8::abcd')).toBe('2001:db8::/32');
    expect(set.match('203.0.113.1')).toBeNull();
    expect(set.match('garbage')).toBeNull();
    expect(set.isEmpty()).toBe(false);
    expect(IpSet.from([]).isEmpty()).toBe(true);
  });

  it('builds per-client keys that group an IPv6 subscriber', () => {
    expect(IpAddress.clientKey('192.0.2.1')).toBe('192.0.2.1');
    expect(IpAddress.clientKey('::ffff:192.0.2.1')).toBe('192.0.2.1');
    expect(IpAddress.clientKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(IpAddress.clientKey('2001:db8:1:2:bbbb::9')).toBe('2001:db8:1:2::/64');
    expect(IpAddress.clientKey('2001:db8:1:2:aaaa::1', 128)).toBe('2001:db8:1:2:aaaa::1');
    expect(IpAddress.clientKey('2001:db8:1:2:aaaa::1', 48)).toBe('2001:db8:1::/48');
  });
});
