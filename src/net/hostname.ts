import { asciiLower, ltrim, rtrim, trim } from '../support/php.js';

/**
 * Helpers for comparing DNS hostnames.
 */
export class Hostname {
  /**
   * Lower-case a hostname and drop the trailing dot of a fully qualified name.
   */
  static normalize(hostname: string): string {
    return asciiLower(rtrim(trim(hostname), '.'));
  }

  /**
   * Whether `hostname` is `domain` or one of its subdomains.
   *
   * "crawl-66-249-66-1.googlebot.com" is within "googlebot.com" (a leading
   * dot is allowed, ".googlebot.com"), but "evilgooglebot.com" is not.
   */
  static isWithin(hostname: string, domain: string): boolean {
    const host = Hostname.normalize(hostname);
    const base = Hostname.normalize(ltrim(trim(domain), '.'));

    if (host === '' || base === '') {
      return false;
    }

    return host === base || host.endsWith(`.${base}`);
  }
}
