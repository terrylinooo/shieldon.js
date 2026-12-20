import { describe, expect, it } from 'vitest';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { IpRule } from '../../../src/inspection/rules/ip-rule.js';
import { Visitor } from '../../../src/inspection/visitor.js';

describe('IpRule', () => {
  it('passes visitors on neither list to the next stage', () => {
    expect(
      new IpRule({ allow: ['192.0.2.1'], deny: ['198.51.100.0/24'] }).inspect(new Visitor('203.0.113.1')),
    ).toBeNull();
  });

  it.each(['192.0.2.1', '2001:db8:dead:beef::1', '::ffff:192.0.2.1'])(
    'allows listed addresses and ranges (%s)',
    (ip) => {
      const verdict = new IpRule({ allow: ['192.0.2.1', '2001:db8::/32'] }).inspect(new Visitor(ip));

      expect(verdict?.action).toBe(Action.Allow);
      expect(verdict?.reason).toBe(Reason.IpAllowed);
    },
  );

  it('denies listed addresses and ranges and names the entry', () => {
    const verdict = new IpRule({ deny: ['198.51.100.0/24', '2001:db8::/48'] }).inspect(new Visitor('2001:db8:0:1::9'));

    expect(verdict?.action).toBe(Action.Deny);
    expect(verdict?.reason).toBe(Reason.IpDenied);
    expect(verdict?.detail).toBe('2001:db8::/48');
  });

  it('lets the allow list win over the deny list', () => {
    const verdict = new IpRule({ allow: ['192.0.2.7'], deny: ['192.0.2.0/24'] }).inspect(new Visitor('192.0.2.7'));

    expect(verdict?.reason).toBe(Reason.IpAllowed);
  });

  it('denies everyone else when denyAll is on', () => {
    const rule = new IpRule({ allow: ['192.0.2.7'], denyAll: true });

    expect(rule.inspect(new Visitor('192.0.2.7'))?.action).toBe(Action.Allow);
    expect(rule.inspect(new Visitor('192.0.2.8'))?.action).toBe(Action.Deny);
    expect(rule.inspect(new Visitor('192.0.2.8'))?.reason).toBe(Reason.IpDenied);
    expect(rule.inspect(new Visitor('192.0.2.8'))?.detail).toBe('not on the allow list');
  });

  it('accepts any iterable list', () => {
    function* deny(): Generator<string> {
      yield '192.0.2.1';
    }

    expect(new IpRule({ deny: deny() }).inspect(new Visitor('192.0.2.1'))?.action).toBe(Action.Deny);
  });

  it('fails loudly on a malformed entry instead of ignoring it', () => {
    expect(() => new IpRule({ deny: ['192.0.2.0/24', '192.0.2.300'] })).toThrow(
      new InvalidArgumentError('"192.0.2.300" is not a valid IP address or CIDR range.'),
    );
  });
});
