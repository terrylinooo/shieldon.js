import type { HostnameResolver } from '../../src/contracts/hostname-resolver.js';

/**
 * A resolver answering from fixed maps, recording every lookup.
 */
export class FakeResolver implements HostnameResolver {
  readonly lookups: string[] = [];

  /**
   * @param ptr IP => hostname
   * @param addressMap hostname => IPs
   */
  constructor(
    private readonly ptr: Readonly<Record<string, string>> = {},
    private readonly addressMap: Readonly<Record<string, readonly string[]>> = {},
  ) {}

  hostname(ip: string): Promise<string | null> {
    this.lookups.push(`ptr ${ip}`);

    return Promise.resolve(this.ptr[ip] ?? null);
  }

  addresses(hostname: string): Promise<readonly string[]> {
    this.lookups.push(`addr ${hostname}`);

    return Promise.resolve(this.addressMap[hostname] ?? []);
  }
}
