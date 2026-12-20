import { describe, expect, it } from 'vitest';
import { ForwardConfirmation } from '../../src/dns/forward-confirmation.js';
import { FakeResolver } from '../fakes/fake-resolver.js';

describe('ForwardConfirmation', () => {
  it('confirms a hostname whose A or AAAA records point back to the address', async () => {
    const resolver = new FakeResolver({}, { 'crawl.googlebot.com': ['66.249.66.1', '2001:db8::1'] });

    expect(await ForwardConfirmation.pointsBack(resolver, 'crawl.googlebot.com', '::ffff:66.249.66.1')).toBe(true);
    expect(await ForwardConfirmation.pointsBack(resolver, 'crawl.googlebot.com', '2001:DB8::1')).toBe(true);
    expect(await ForwardConfirmation.pointsBack(resolver, 'crawl.googlebot.com', '66.249.66.2')).toBe(false);
    expect(await ForwardConfirmation.pointsBack(resolver, 'elsewhere.example.com', '66.249.66.1')).toBe(false);
  });
});
