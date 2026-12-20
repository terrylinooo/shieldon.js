import { InvalidArgumentError } from '../errors.js';
import { RequestPath } from '../http/request-path.js';
import { IpAddress } from '../net/ip-address.js';
import { asciiLower, trim } from '../support/php.js';
import { entriesOf } from '../support/entries.js';
import { ReadonlyMapView } from '../support/readonly-map.js';

/** Header values by name: a plain object or a map. */
export type HeaderInput = Readonly<Record<string, string>> | ReadonlyMap<string, string>;

/** What a Visitor is built from besides its address (PHP named arguments). */
export interface VisitorOptions {
  userAgent?: string;
  /** Header values by name; names are compared without case. */
  headers?: HeaderInput;
  sessionId?: string | null;
  method?: string;
  /** The path as requested, still percent-encoded, without the query string. */
  path?: string;
  /** The host the app takes the request for (a trusted proxy's forwarded host, say), without the port; null when the adapter does not say. */
  host?: string | null;
  /** "http" or "https", as the app sees it; null when the adapter does not say. */
  scheme?: string | null;
}

/**
 * An immutable snapshot of the request the firewall inspects.
 *
 * Platform adapters build it (the middleware in src/middleware/, through
 * VisitorFactory). The core never reads the request itself.
 */
export class Visitor {
  /**
   * The client IP in canonical form (IpAddress.canonical()): IPv6 lower
   * case and compressed, IPv4-mapped IPv6 as plain IPv4. Every spelling of
   * one address therefore counts, matches and logs as the same visitor.
   */
  readonly ip: string;

  readonly userAgent: string;

  /** Header values keyed by lower-cased name; a read-only view, like the rest of the snapshot. */
  readonly headers: ReadonlyMap<string, string>;

  readonly sessionId: string | null;

  readonly method: string;

  /** The path as requested, still percent-encoded, without the query string. */
  readonly path: string;

  readonly host: string | null;

  readonly scheme: string | null;

  /**
   * `path` as a router matches it (RequestPath.routed()): its trailing
   * "/" trimmed, then decoded once; a leading "//", "." and ".."
   * segments and encoded "/" left as they are.
   */
  readonly routerPath: string;

  /**
   * `path` resolved (RequestPath.normalize()): decoded once, without
   * "//", "." and ".." segments or a trailing "/", so "/x/../admin" is
   * "/admin". Components compare both readings (Component.matches()).
   */
  readonly normalizedPath: string;

  /**
   * @throws {InvalidArgumentError} when `ip` is not a valid IP address.
   */
  constructor(ip: string, options: VisitorOptions = {}) {
    const canonical = IpAddress.canonical(ip);

    if (canonical === null) {
      throw new InvalidArgumentError(`"${ip}" is not a valid IP address.`);
    }

    this.ip = canonical;
    this.userAgent = options.userAgent ?? '';
    this.sessionId = options.sessionId ?? null;
    this.method = options.method ?? 'GET';
    this.path = options.path ?? '/';
    this.host = options.host ?? null;
    this.scheme = options.scheme ?? null;

    this.headers = new ReadonlyMapView(
      Array.from(entriesOf(options.headers ?? {}), ([name, value]) => [asciiLower(name), value] as const),
    );
    this.routerPath = RequestPath.routed(this.path);
    this.normalizedPath = RequestPath.normalize(this.path);
    Object.freeze(this);
  }

  header(name: string): string | null {
    return this.headers.get(asciiLower(name)) ?? null;
  }

  /**
   * Read a cookie from the raw Cookie header.
   *
   * The raw header is used on purpose: framework cookie handling (signed
   * or encrypted cookies, for instance) must not hide cookies set by
   * scripts. The first occurrence wins; values are returned as sent, not
   * decoded.
   */
  cookie(name: string): string | null {
    const header = this.header('cookie');

    if (header === null || name === '') {
      return null;
    }

    for (const pair of header.split(';')) {
      const separator = pair.indexOf('=');

      if (separator !== -1 && trim(pair.slice(0, separator)) === name) {
        return trim(pair.slice(separator + 1));
      }
    }

    return null;
  }
}
