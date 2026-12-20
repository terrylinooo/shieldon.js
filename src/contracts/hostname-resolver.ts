/**
 * DNS lookups used by the rDNS and trusted bot rules.
 *
 * Implementations must not reject on lookup failures: a failed lookup is
 * reported as "no record".
 */
export interface HostnameResolver {
  /**
   * The PTR hostname of an IP address, lower-cased without a trailing dot,
   * or null when there is no record or the lookup fails.
   */
  hostname(ip: string): Promise<string | null>;

  /**
   * The A and AAAA addresses of a hostname, or an empty list when there
   * are none or the lookup fails.
   */
  addresses(hostname: string): Promise<readonly string[]>;
}
