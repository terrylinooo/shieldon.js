import type { HostnameResolver } from '../contracts/hostname-resolver.js';
import { IpAddress } from '../net/ip-address.js';

/**
 * The forward half of forward-confirmed reverse DNS (FCrDNS).
 *
 * A PTR record is chosen by whoever controls the address's reverse zone, so
 * on its own it proves nothing. The hostname's A and AAAA records are chosen
 * by the owner of the domain; when they point back to the address, the
 * domain owner vouches for it.
 */
export class ForwardConfirmation {
  /** Whether `hostname` resolves to `ip`. */
  static async pointsBack(resolver: HostnameResolver, hostname: string, ip: string): Promise<boolean> {
    const addresses = await resolver.addresses(hostname);

    return addresses.some((address) => IpAddress.equals(address, ip));
  }
}
