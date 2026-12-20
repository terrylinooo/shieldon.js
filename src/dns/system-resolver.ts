import { Resolver } from 'node:dns/promises';
import type { HostnameResolver } from '../contracts/hostname-resolver.js';
import { InvalidArgumentError } from '../errors.js';
import { Hostname } from '../net/hostname.js';
import { IpAddress } from '../net/ip-address.js';
import { parseIp } from '../net/ip-text.js';
import { assertInt } from '../support/php.js';

/**
 * An IP address to its PTR hostname, or false (PHP `gethostbyaddr()`).
 * What it resolves to is still checked at run time: anything but a valid
 * hostname counts as no record.
 */
export type ReverseLookup = (ip: string) => Promise<string | false>;

/**
 * A hostname to its A and AAAA records, `{ ip }` or `{ ipv6 }` objects as
 * PHP `dns_get_record()` returns them, or false. Records without a valid
 * address are skipped at run time.
 */
export type ForwardLookup = (hostname: string) => Promise<readonly object[] | false>;

export interface SystemResolverOptions {
  readonly reverse?: ReverseLookup;
  readonly forward?: ForwardLookup;
  /**
   * The `node:dns` resolver the default lookups use, for example one with
   * its own servers. Default: a new `Resolver` with `timeout` and `tries`.
   */
  readonly resolver?: Resolver;
  /** Milliseconds one attempt of a default lookup waits. Default 2000. */
  readonly timeout?: number;
  /** Attempts of a default lookup per name server. Default 2. */
  readonly tries?: number;
}

/** The first PTR name, or false when there is none. */
async function systemReverse(resolver: Resolver, ip: string): Promise<string | false> {
  return (await resolver.reverse(ip))[0] ?? false;
}

/** The A and AAAA records; a family that fails has no records. */
async function systemForward(resolver: Resolver, hostname: string): Promise<readonly object[]> {
  const [v4, v6] = await Promise.all([
    resolver.resolve4(hostname).catch((): string[] => []),
    resolver.resolve6(hostname).catch((): string[] => []),
  ]);

  return [...v4.map((ip) => ({ type: 'A', ip })), ...v6.map((ipv6) => ({ type: 'AAAA', ipv6 }))];
}

function isAlnum(character: string): boolean {
  return /^[A-Za-z0-9]$/.test(character);
}

/**
 * PHP `filter_var($h, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)`, a
 * port of `_php_filter_validate_domain()`: at most 253 characters (a final
 * dot aside), labels of at most 63 letters, digits and hyphens that start
 * and end with a letter or digit.
 */
function isValidHostname(hostname: string): boolean {
  const end = hostname.endsWith('.') ? hostname.length - 1 : hostname.length;

  if (end > 253 || !isAlnum(hostname.charAt(0))) {
    return false;
  }

  let length = 1;

  for (let i = 0; i < end; i++) {
    const character = hostname.charAt(i);

    if (character === '.') {
      if (!isAlnum(hostname.charAt(i - 1)) || !isAlnum(hostname.charAt(i + 1))) {
        return false;
      }

      length = 1;
    } else {
      // A hyphen is refused only as the very last character of the string.
      if (length > 63 || ((character !== '-' || i + 1 === hostname.length) && !isAlnum(character))) {
        return false;
      }

      length++;
    }
  }

  return true;
}

function isHostname(hostname: string): boolean {
  return hostname !== '' && parseIp(hostname) === null && isValidHostname(hostname);
}

/** Run a lookup; a lookup that throws or rejects has failed (resolves to false). */
async function quietly(lookup: () => Promise<unknown>): Promise<unknown> {
  try {
    return await lookup();
  } catch {
    return false;
  }
}

/**
 * Resolves through a `node:dns/promises` `Resolver` (`reverse`, `resolve4`,
 * `resolve6`).
 *
 * Lookups run while a visitor waits, so each attempt is bounded (`timeout`,
 * `tries`; 2 x 2 seconds per server by default) and the resolver should be
 * wrapped in CachedResolver on any real site.
 *
 * The two lookups can be replaced, for tests or for another resolver
 * library; a lookup that throws or rejects counts as a failed one.
 */
export class SystemResolver implements HostnameResolver {
  private readonly reverse: ReverseLookup;
  private readonly forward: ForwardLookup;

  /**
   * @throws {InvalidArgumentError} when `timeout` or `tries` is below 1.
   */
  constructor(options: SystemResolverOptions = {}) {
    const timeout = options.timeout ?? 2000;
    const tries = options.tries ?? 2;
    assertInt(timeout, 'timeout');
    assertInt(tries, 'tries');

    if (timeout < 1 || tries < 1) {
      throw new InvalidArgumentError('The DNS timeout and tries must be at least 1.');
    }

    // Built on first use, so injected lookups never create one.
    let shared: Resolver | undefined;
    const resolver = (): Resolver => (shared ??= options.resolver ?? new Resolver({ timeout, tries }));
    this.reverse = options.reverse ?? ((ip) => systemReverse(resolver(), ip));
    this.forward = options.forward ?? ((hostname) => systemForward(resolver(), hostname));
  }

  async hostname(ip: string): Promise<string | null> {
    // ::ffff:192.0.2.1 is queried as 192.0.2.1, which has the PTR record.
    const canonical = IpAddress.canonical(ip);

    if (canonical === null) {
      return null;
    }

    const hostname = await quietly(() => this.reverse(canonical));

    // gethostbyaddr() returns the address itself when there is no PTR record.
    if (typeof hostname !== 'string' || hostname === canonical || !isHostname(hostname)) {
      return null;
    }

    return Hostname.normalize(hostname);
  }

  async addresses(hostname: string): Promise<readonly string[]> {
    const name = Hostname.normalize(hostname);

    if (!isHostname(name)) {
      return [];
    }

    const records = await quietly(() => this.forward(name));

    if (!Array.isArray(records)) {
      return [];
    }

    const addresses = new Set<string>();

    for (const record of records as unknown[]) {
      const address = SystemResolver.addressOf(record);

      if (typeof address === 'string' && parseIp(address) !== null) {
        addresses.add(address);
      }
    }

    return [...addresses];
  }

  /** PHP `$record['ip'] ?? $record['ipv6'] ?? null`. */
  private static addressOf(record: unknown): unknown {
    if (typeof record !== 'object' || record === null) {
      return null;
    }

    const { ip, ipv6 } = record as { ip?: unknown; ipv6?: unknown };

    return ip ?? ipv6 ?? null;
  }
}
