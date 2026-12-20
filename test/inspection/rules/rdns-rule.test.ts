import { describe, expect, it } from 'vitest';
import { Reason } from '../../../src/enums/reason.js';
import { RdnsRule } from '../../../src/inspection/rules/rdns-rule.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { FakeResolver } from '../../fakes/fake-resolver.js';

describe('RdnsRule', () => {
  it('does no lookup when nothing is configured', async () => {
    const resolver = new FakeResolver();

    expect(await new RdnsRule(resolver).inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect(resolver.lookups).toEqual([]);
  });

  it('denies hostnames under a listed domain', async () => {
    const resolver = new FakeResolver({
      '192.0.2.1': 'node7.webcrawler.link',
      '192.0.2.2': 'webcrawler.link.example.com',
    });
    const rule = new RdnsRule(resolver, { deny: ['.webcrawler.link'] });

    const verdict = await rule.inspect(new Visitor('192.0.2.1'));

    expect(verdict?.reason).toBe(Reason.RdnsDenied);
    expect(verdict?.detail).toBe('node7.webcrawler.link');
    expect(await rule.inspect(new Visitor('192.0.2.2'))).toBeNull();
    expect(await rule.inspect(new Visitor('192.0.2.3'))).toBeNull();
  });

  it('denies addresses without a PTR record when a hostname is required', async () => {
    const rule = new RdnsRule(new FakeResolver(), { requireHostname: true });

    expect((await rule.inspect(new Visitor('192.0.2.1')))?.detail).toBe('no reverse DNS record');
  });

  it('requires forward-confirmed reverse DNS when asked to', async () => {
    const resolver = new FakeResolver(
      { '192.0.2.1': 'host.example.com', '192.0.2.2': 'spoofed.example.com', '2001:db8::5': 'v6.example.com' },
      {
        'host.example.com': ['192.0.2.1'],
        'spoofed.example.com': ['198.51.100.1'],
        'v6.example.com': ['2001:db8:0:0::5'],
      },
    );
    const rule = new RdnsRule(resolver, { requireForwardMatch: true });

    expect(await rule.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect(await rule.inspect(new Visitor('2001:db8::5'))).toBeNull();
    expect((await rule.inspect(new Visitor('192.0.2.2')))?.reason).toBe(Reason.RdnsDenied);
    expect((await rule.inspect(new Visitor('192.0.2.2')))?.detail).toBe('spoofed.example.com does not resolve back');
    expect((await rule.inspect(new Visitor('192.0.2.3')))?.reason).toBe(Reason.RdnsDenied);
  });
});
