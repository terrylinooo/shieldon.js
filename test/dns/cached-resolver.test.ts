import { beforeEach, describe, expect, it } from 'vitest';
import { CachedResolver } from '../../src/dns/cached-resolver.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { ArrayCache } from '../fakes/array-cache.js';
import { FakeResolver } from '../fakes/fake-resolver.js';

describe('CachedResolver', () => {
  let inner: FakeResolver;
  let cache: ArrayCache;
  let resolver: CachedResolver;

  beforeEach(() => {
    inner = new FakeResolver({ '192.0.2.1': 'host.example.com' }, { 'host.example.com': ['192.0.2.1', '2001:db8::1'] });
    cache = new ArrayCache();
    resolver = new CachedResolver(inner, cache, { ttl: 600 });
  });

  it('asks the inner resolver once per address and hostname', async () => {
    for (let i = 0; i < 3; i++) {
      expect(await resolver.hostname('192.0.2.1')).toBe('host.example.com');
      expect(await resolver.addresses('host.example.com')).toEqual(['192.0.2.1', '2001:db8::1']);
    }

    expect(inner.lookups).toEqual(['ptr 192.0.2.1', 'addr host.example.com']);
    expect([...new Set(cache.ttls.values())]).toEqual([600]);
  });

  it('caches negative answers too', async () => {
    await resolver.hostname('192.0.2.9');
    await resolver.addresses('nowhere.example.com');

    expect(await resolver.hostname('192.0.2.9')).toBeNull();
    expect(await resolver.addresses('nowhere.example.com')).toEqual([]);
    expect(inner.lookups).toHaveLength(2);
  });

  it('keeps negative answers for the shorter negative TTL', async () => {
    const shortNegative = new CachedResolver(inner, cache, { ttl: 600, negativeTtl: 30 });

    await shortNegative.hostname('192.0.2.1');
    await shortNegative.hostname('192.0.2.9');
    await shortNegative.addresses('nowhere.example.com');

    expect([...cache.ttls.values()]).toEqual([600, 30, 30]);
  });

  it.each([
    [0, 300],
    [600, 0],
  ])('rejects a TTL below one second (%i, %i)', (ttl, negativeTtl) => {
    expect(() => new CachedResolver(inner, cache, { ttl, negativeTtl })).toThrow(
      new InvalidArgumentError('DNS cache TTLs must be at least one second.'),
    );
  });

  it('refuses a TTL that is not an integer', () => {
    expect(() => new CachedResolver(inner, cache, { ttl: 1.5 })).toThrow(TypeError);
  });

  it('uses PSR-16 safe keys for IPv6 addresses', async () => {
    await resolver.hostname('2001:db8::1');

    for (const key of cache.values.keys()) {
      expect(key).toMatch(/^[A-Za-z0-9_.]+$/);
    }
  });

  it('defaults to the shieldon.dns. prefix and takes another', async () => {
    await resolver.hostname('192.0.2.1');
    await new CachedResolver(inner, cache, { prefix: 'app.' }).hostname('192.0.2.1');

    expect([...cache.values.keys()].map((key) => key.replace(/[0-9a-f]{40}$/, ''))).toEqual([
      'shieldon.dns.ptr.',
      'app.ptr.',
    ]);
  });

  it('ignores corrupt cache entries', async () => {
    await resolver.addresses('host.example.com');
    const [key] = cache.values.keys();
    cache.values.set(String(key), { a: 1 });

    expect(await resolver.addresses('host.example.com')).toEqual(['192.0.2.1', '2001:db8::1']);
    expect(inner.lookups).toHaveLength(2);

    cache.values.set(String(key), ['192.0.2.1', 7]);
    await resolver.addresses('host.example.com');
    expect(inner.lookups).toHaveLength(3);
  });

  it('shares one lookup between concurrent requests for the same key', async () => {
    const hostnames = await Promise.all([1, 2, 3].map(() => resolver.hostname('192.0.2.1')));
    const lists = await Promise.all([1, 2, 3].map(() => resolver.addresses('host.example.com')));

    expect(hostnames).toEqual(['host.example.com', 'host.example.com', 'host.example.com']);
    expect(lists).toEqual([...Array<string[]>(3).fill(['192.0.2.1', '2001:db8::1'])]);
    // Every caller gets its own list.
    expect(lists[0]).not.toBe(lists[1]);
    expect(inner.lookups).toEqual(['ptr 192.0.2.1', 'addr host.example.com']);
  });

  it('forgets a shared lookup once it settles, even when it fails', async () => {
    let calls = 0;
    const failing = new CachedResolver(
      {
        hostname: () => {
          calls++;

          return Promise.reject(new Error('down'));
        },
        addresses: () => Promise.resolve([]),
      },
      cache,
    );

    const results = await Promise.allSettled([failing.hostname('192.0.2.1'), failing.hostname('192.0.2.1')]);
    expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    expect(calls).toBe(1);

    await expect(failing.hostname('192.0.2.1')).rejects.toThrow('down');
    expect(calls).toBe(2);
  });
});
