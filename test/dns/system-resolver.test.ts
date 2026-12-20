import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidArgumentError } from '../../src/errors.js';
import { SystemResolver, type ForwardLookup, type ReverseLookup } from '../../src/dns/system-resolver.js';

const dns = vi.hoisted(() => {
  const lookups = {
    reverse: vi.fn<(ip: string) => Promise<string[]>>(),
    resolve4: vi.fn<(hostname: string) => Promise<string[]>>(),
    resolve6: vi.fn<(hostname: string) => Promise<string[]>>(),
  };
  /** The options of every Resolver built. */
  const built: unknown[] = [];

  class Resolver {
    constructor(options?: unknown) {
      built.push(options);
    }

    reverse(ip: string): Promise<string[]> {
      return lookups.reverse(ip);
    }

    resolve4(hostname: string): Promise<string[]> {
      return lookups.resolve4(hostname);
    }

    resolve6(hostname: string): Promise<string[]> {
      return lookups.resolve6(hostname);
    }
  }

  return { ...lookups, built, Resolver };
});

vi.mock('node:dns/promises', () => ({ Resolver: dns.Resolver }));

describe('SystemResolver', () => {
  afterEach(() => {
    vi.resetAllMocks();
    dns.built.length = 0;
  });

  it('returns nothing for input that is not an address or hostname, without a lookup', async () => {
    const resolver = new SystemResolver();

    expect(await resolver.hostname('not-an-ip')).toBeNull();
    expect(await resolver.hostname('')).toBeNull();
    expect(await resolver.hostname('192.0.2.1/24')).toBeNull();
    expect(await resolver.addresses('')).toEqual([]);
    expect(await resolver.addresses('192.0.2.1')).toEqual([]);
    expect(await resolver.addresses('2001:db8::1')).toEqual([]);
    expect(await resolver.addresses('bad host name')).toEqual([]);
    expect(await resolver.addresses('-leading-dash.example.com')).toEqual([]);
    expect(dns.reverse).not.toHaveBeenCalled();
    expect(dns.resolve4).not.toHaveBeenCalled();
  });

  it('normalizes the hostname a PTR lookup finds', async () => {
    const asked: string[] = [];
    const resolver = new SystemResolver({
      reverse: (ip) => {
        asked.push(ip);

        return Promise.resolve('Crawl-66-249-66-1.GoogleBot.com.');
      },
    });

    expect(await resolver.hostname('66.249.66.1')).toBe('crawl-66-249-66-1.googlebot.com');
    expect(await resolver.hostname('::FFFF:66.249.66.1')).toBe('crawl-66-249-66-1.googlebot.com');
    expect(await resolver.hostname('2001:DB8:0::1')).toBe('crawl-66-249-66-1.googlebot.com');
    expect(asked).toEqual(['66.249.66.1', '66.249.66.1', '2001:db8::1']);
  });

  it.each([
    ['failed', false],
    ['no PTR record', 'echo'],
    ['an address', '198.51.100.7'],
    ['not a hostname', 'bad host name'],
    ['empty', ''],
  ])('finds no hostname when the PTR lookup fails, echoes the address or answers garbage (%s)', async (_, answer) => {
    // Answers outside the declared type too: a lookup is checked at run time.
    const reverse = ((ip: string) => Promise.resolve(answer === 'echo' ? ip : answer)) as ReverseLookup;
    const resolver = new SystemResolver({ reverse });

    expect(await resolver.hostname('192.0.2.1')).toBeNull();
  });

  it('keeps the valid, distinct addresses of the A and AAAA records', async () => {
    const asked: string[] = [];
    const resolver = new SystemResolver({
      forward: ((hostname: string) => {
        asked.push(hostname);

        return Promise.resolve([
          { host: 'host.example.com', type: 'A', ip: '192.0.2.1' },
          { host: 'host.example.com', type: 'A', ip: '192.0.2.1' },
          { host: 'host.example.com', type: 'AAAA', ipv6: '2001:db8::1' },
          { host: 'host.example.com', type: 'A', ip: 'not-an-ip' },
          { host: 'host.example.com', type: 'CNAME', target: 'other.example.com' },
          'not a record',
          null,
        ]);
      }) as unknown as ForwardLookup,
    });

    expect(await resolver.addresses('Host.Example.COM.')).toEqual(['192.0.2.1', '2001:db8::1']);
    expect(asked).toEqual(['host.example.com']);
  });

  it('finds no addresses when the forward lookup fails', async () => {
    const resolver = new SystemResolver({ forward: () => Promise.resolve(false) });

    expect(await resolver.addresses('host.example.com')).toEqual([]);
  });

  it('keeps lookup failures away from the caller: a lookup that throws or rejects found nothing', async () => {
    const throwing = new SystemResolver({
      reverse: () => {
        throw new Error('DNS server failed');
      },
      forward: () => {
        throw new Error('DNS server failed');
      },
    });
    const rejecting = new SystemResolver({
      reverse: () => Promise.reject(new Error('DNS server failed')),
      forward: () => Promise.reject(new Error('DNS server failed')),
    });

    expect(await throwing.hostname('192.0.2.1')).toBeNull();
    expect(await throwing.addresses('host.example.com')).toEqual([]);
    expect(await rejecting.hostname('192.0.2.1')).toBeNull();
    expect(await rejecting.addresses('host.example.com')).toEqual([]);
  });

  it('asks node:dns by default, and treats its errors as no record', async () => {
    dns.reverse.mockResolvedValueOnce(['Host.Example.com']).mockResolvedValueOnce([]);
    dns.reverse.mockRejectedValueOnce(Object.assign(new Error('queryPtr ENOTFOUND'), { code: 'ENOTFOUND' }));
    dns.resolve4.mockResolvedValueOnce(['192.0.2.1']).mockRejectedValueOnce(new Error('ENODATA'));
    dns.resolve6.mockResolvedValueOnce(['2001:db8::1']).mockRejectedValueOnce(new Error('ENODATA'));
    const resolver = new SystemResolver();

    expect(await resolver.hostname('192.0.2.1')).toBe('host.example.com');
    expect(await resolver.hostname('192.0.2.2')).toBeNull();
    expect(await resolver.hostname('192.0.2.3')).toBeNull();
    expect(await resolver.addresses('host.example.com')).toEqual(['192.0.2.1', '2001:db8::1']);
    expect(await resolver.addresses('nowhere.example.com')).toEqual([]);
    expect(dns.reverse.mock.calls).toEqual([['192.0.2.1'], ['192.0.2.2'], ['192.0.2.3']]);
    expect(dns.resolve6.mock.calls).toEqual([['host.example.com'], ['nowhere.example.com']]);
    // One Resolver, built on first use, bounded by default.
    expect(dns.built).toEqual([{ timeout: 2000, tries: 2 }]);
  });

  it('bounds the default lookups by timeout and tries, or uses the resolver given', async () => {
    new SystemResolver({ timeout: 500, tries: 1 });
    expect(dns.built).toEqual([]);

    dns.reverse.mockResolvedValue([]);
    await new SystemResolver({ timeout: 500, tries: 1 }).hostname('192.0.2.1');
    expect(dns.built).toEqual([{ timeout: 500, tries: 1 }]);

    const own = new dns.Resolver({ own: true });
    dns.built.length = 0;
    const reverse = vi.spyOn(own, 'reverse').mockResolvedValue(['own.example.com']);
    const resolver = new SystemResolver({ resolver: own as never });

    expect(await resolver.hostname('192.0.2.1')).toBe('own.example.com');
    expect(reverse).toHaveBeenCalledWith('192.0.2.1');
    expect(dns.built).toEqual([]);
  });

  it('refuses a timeout or tries below 1', () => {
    expect(() => new SystemResolver({ timeout: 0 })).toThrow(InvalidArgumentError);
    expect(() => new SystemResolver({ tries: 0 })).toThrow(InvalidArgumentError);
    expect(() => new SystemResolver({ timeout: 1.5 })).toThrow(TypeError);
    expect(() => new SystemResolver({ tries: 1, timeout: 1 })).not.toThrow();
  });

  it.each([
    ['a single label', 'localhost', true],
    ['digits and inner hyphens', 'crawl-66-249-66-1.googlebot.com', true],
    ['a trailing dot', 'host.example.com.', true],
    ['a label of 63', `${'a'.repeat(63)}.example.com`, true],
    ['a label of 64', `${'a'.repeat(64)}.example.com`, false],
    ['253 characters', `${'a.'.repeat(126)}a`, true],
    ['254 characters', `${'a.'.repeat(126)}ab`, false],
    ['an empty label', 'host..example.com', false],
    ['a label ending in a hyphen', 'host-.example.com', false],
    ['a label starting with a hyphen', 'host.-example.com', false],
    ['a hyphen at the very end', 'host.example-', false],
    ['an underscore', 'host_name.example.com', false],
    ['a leading dot', '.example.com', false],
  ])('validates PTR hostnames as PHP FILTER_VALIDATE_DOMAIN does (%s)', async (_, name, valid) => {
    const resolver = new SystemResolver({ reverse: () => Promise.resolve(name) });

    expect(await resolver.hostname('192.0.2.1')).toBe(valid ? name.toLowerCase().replace(/\.$/, '') : null);
  });
});
