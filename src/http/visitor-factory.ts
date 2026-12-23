import { InvalidArgumentError } from '../errors.js';
import { type TrustedEdge, trustedEdgeHeader, trustedEdgeTrailingHops } from '../enums/trusted-edge.js';
import { Visitor } from '../inspection/visitor.js';
import { parseIp } from '../net/ip-text.js';
import { IpSet } from '../net/ip-set.js';
import { isMap } from '../support/entries.js';
import { asciiLower, asciiUpper, assertInt, trim } from '../support/php.js';
import { EdgeRanges } from './edge-ranges.js';
import type { ProxyRanges } from './proxy-ranges.js';

/** How the client's address is read (PHP named arguments). */
export interface VisitorFactoryOptions {
  /** Proxy addresses and CIDR ranges. */
  trustedProxies?: Iterable<string>;
  /** The header that carries the client's address. Default X-Forwarded-For. */
  forwardedHeader?: string;
  /**
   * Entries the proxies in `appendingProxies` append to the header after
   * the address they received the request from (Google's load balancer
   * appends its own address after the client's): skipped when the walk
   * passes such a proxy.
   */
  trailingHops?: number;
  /** The proxies that append `trailingHops` entries, among the trusted ones; all of them when empty. */
  appendingProxies?: Iterable<string>;
}

/** The edge each factory forEdge() built is for: a frozen factory keeps no field for it. */
const EDGES = new WeakMap<VisitorFactory, TrustedEdge>();

/** A site behind an edge network (VisitorFactory.forEdge()). */
export interface ForEdgeOptions {
  /** The edge's ranges; the ones Shieldon ships when left out (EdgeRanges.load() gives refreshed ones). */
  ranges?: ProxyRanges | null;
  /** More proxy addresses and CIDR ranges, such as the subnet of a load balancer between the edge and the server. */
  proxies?: Iterable<string>;
}

/** A header value as Node's IncomingMessage holds it, or as a plain description gives it. */
export type HeaderValue = string | readonly string[] | undefined;

/**
 * A request as an adapter describes it, the counterpart of PHP's PSR-7
 * server request: the stage 8 middleware builds it from Node's
 * IncomingMessage, and any other adapter can build it from its own.
 */
export interface RequestDescription {
  /** The address the connection came from (REMOTE_ADDR, `socket.remoteAddress`). */
  remoteAddress: string | undefined;
  /** The method; GET when empty or left out. */
  method?: string | undefined;
  /**
   * The request target as it came in (`req.url`): a path, still
   * percent-encoded, with its query string; an absolute-form target
   * ("http://example.com/path") is read for its path.
   */
  url?: string | undefined;
  /** Header values by name, as `req.headers` holds them; a list is joined with ", " ("; " for Cookie). */
  headers?: Readonly<Record<string, HeaderValue>> | Iterable<readonly [string, string]>;
  /** Cookies by name, for an adapter that parsed them away: used only when there is no Cookie header. */
  cookies?: Readonly<Record<string, string>>;
  sessionId?: string | null;
}

/**
 * Builds a Visitor from a request description or from a CGI-style
 * variable map (PHP's `$_SERVER`).
 *
 * The client IP is the remote address unless that address is one of the
 * trusted proxies. Only then is the forwarding header read, from right to
 * left: trusted proxies are skipped and the first address that is not
 * one is the client. A malformed entry stops the walk at the last trusted
 * hop, so a forged header can never inject an address. If every hop is
 * trusted, the left-most one is the client.
 *
 * Supported headers: X-Forwarded-For (the default), RFC 7239 Forwarded,
 * and any single-address header such as CF-Connecting-IP or X-Real-IP.
 *
 * forEdge() sets it up for a site behind Cloudflare, CloudFront, Google's
 * load balancer or Azure Front Door, with their published ranges.
 */
export class VisitorFactory {
  /** The most entries `trailingHops` may skip. */
  static readonly MAX_TRAILING_HOPS = 10;

  private readonly trustedProxies: IpSet;
  private readonly appendingProxies: IpSet;
  private readonly forwardedHeader: string;
  private readonly trailingHops: number;

  /**
   * @throws {InvalidArgumentError} when a proxy entry, the header name or `trailingHops` is invalid.
   */
  constructor(options: VisitorFactoryOptions = {}) {
    const { forwardedHeader = 'X-Forwarded-For', trailingHops = 0 } = options;

    if (!/^[A-Za-z0-9-]+$/.test(forwardedHeader)) {
      throw new InvalidArgumentError(`"${forwardedHeader}" is not a valid header name.`);
    }

    assertInt(trailingHops, 'trailingHops');

    if (trailingHops < 0 || trailingHops > VisitorFactory.MAX_TRAILING_HOPS) {
      throw new InvalidArgumentError(
        `The trailing hops must be between 0 and ${String(VisitorFactory.MAX_TRAILING_HOPS)}, ${String(trailingHops)} given.`,
      );
    }

    this.trustedProxies = IpSet.from(options.trustedProxies ?? []);
    const appending = IpSet.from(options.appendingProxies ?? []);
    this.appendingProxies = appending.isEmpty() ? this.trustedProxies : appending;
    this.forwardedHeader = asciiLower(forwardedHeader);
    this.trailingHops = trailingHops;
    Object.freeze(this);
  }

  /**
   * A factory for a site behind `edge`: its ranges (the shipped ones, or
   * `ranges`, from EdgeRanges.load()) and `proxies` (your own load
   * balancer, say) are trusted, and the client's address is read from
   * the edge's header.
   *
   * @throws {InvalidArgumentError} when a proxy entry is invalid.
   */
  static forEdge(edge: TrustedEdge, options: ForEdgeOptions = {}): VisitorFactory {
    const ranges = options.ranges ?? EdgeRanges.shipped(edge);
    const factory = new VisitorFactory({
      trustedProxies: [...ranges.ranges, ...(options.proxies ?? [])],
      forwardedHeader: trustedEdgeHeader(edge),
      trailingHops: trustedEdgeTrailingHops(edge),
      appendingProxies: ranges.ranges,
    });

    EDGES.set(factory, edge);

    return factory;
  }

  /**
   * The edge network this factory was built for by forEdge(), the
   * trusted-proxy preset the admin panel shows; null for any other.
   */
  get edge(): TrustedEdge | null {
    return EDGES.get(this) ?? null;
  }

  /**
   * The client's address for a request that came from `remoteAddress`
   * with `headers` (lower-case names), as the Visitor would hold it.
   */
  clientIpFrom(remoteAddress: string, headers: Readonly<Record<string, string>> | ReadonlyMap<string, string>): string {
    const forwarded = isMap(headers)
      ? headers.get(this.forwardedHeader)
      : VisitorFactory.own(headers, this.forwardedHeader);

    return this.clientIp(trim(remoteAddress), forwarded ?? null);
  }

  /**
   * Build a Visitor from a request description: what the middleware
   * hands over (the counterpart of PHP's fromServerRequest()).
   *
   * @throws {InvalidArgumentError} when the remote address is missing or invalid.
   */
  fromRequest(request: RequestDescription): Visitor {
    const headers = new Map<string, string>();
    const entries: Iterable<readonly [string, HeaderValue]> =
      request.headers === undefined
        ? []
        : Symbol.iterator in request.headers
          ? request.headers
          : Object.entries(request.headers);

    for (const [rawName, value] of entries) {
      const name = asciiLower(rawName);

      if (value === undefined) {
        continue;
      }

      const values = typeof value === 'string' ? [value] : value;
      const separator = name === 'cookie' ? '; ' : ', ';
      const previous = headers.get(name);

      headers.set(name, [...(previous === undefined ? [] : [previous]), ...values].join(separator));
    }

    const cookies = Object.entries(request.cookies ?? {});

    if (!headers.has('cookie') && cookies.length > 0) {
      headers.set('cookie', cookies.map(([name, value]) => `${name}=${value}`).join('; '));
    }

    return this.build(
      request.remoteAddress ?? '',
      headers,
      request.sessionId ?? null,
      request.method ?? '',
      VisitorFactory.path(request.url ?? ''),
    );
  }

  /**
   * Build a Visitor from a CGI-style variable map (PHP's `$_SERVER`):
   * REMOTE_ADDR, REQUEST_METHOD, REQUEST_URI, HTTP_* headers and
   * CONTENT_TYPE / CONTENT_LENGTH.
   *
   * @throws {InvalidArgumentError} when REMOTE_ADDR is missing or invalid.
   */
  fromServerParams(server: Readonly<Record<string, unknown>>, sessionId: string | null = null): Visitor {
    const headers = new Map<string, string>();

    for (const [key, value] of Object.entries(server)) {
      if (typeof value !== 'string') {
        continue;
      }

      if (key.startsWith('HTTP_')) {
        headers.set(asciiLower(key.slice(5).replaceAll('_', '-')), value);
      } else if (key === 'CONTENT_TYPE' || key === 'CONTENT_LENGTH') {
        headers.set(asciiLower(key.replaceAll('_', '-')), value);
      }
    }

    return this.build(
      VisitorFactory.string(server, 'REMOTE_ADDR'),
      headers,
      sessionId,
      VisitorFactory.string(server, 'REQUEST_METHOD'),
      VisitorFactory.path(VisitorFactory.string(server, 'REQUEST_URI')),
    );
  }

  private build(
    remoteAddress: string,
    headers: ReadonlyMap<string, string>,
    sessionId: string | null,
    method: string,
    path: string,
  ): Visitor {
    return new Visitor(this.clientIpFrom(remoteAddress, headers), {
      userAgent: headers.get('user-agent') ?? '',
      headers,
      sessionId,
      method: method === '' ? 'GET' : asciiUpper(method),
      path: path === '' ? '/' : path.startsWith('/') ? path : `/${path}`,
    });
  }

  private clientIp(remoteAddress: string, forwarded: string | null): string {
    if (forwarded === null || !this.trustedProxies.contains(remoteAddress)) {
      return remoteAddress;
    }

    let client = remoteAddress;
    const hops = this.hops(forwarded).reverse();
    let i = 0;

    for (;;) {
      // The proxy that sent the request on appended entries of its
      // own after the address it received it from.
      if (this.trailingHops > 0 && this.appendingProxies.contains(client)) {
        i += this.trailingHops;
      }

      const hop = hops[i++] ?? null;

      if (hop === null) {
        return client;
      }

      client = hop;

      if (!this.trustedProxies.contains(hop)) {
        return hop;
      }
    }
  }

  /**
   * The addresses in a forwarding header, left to right; null marks an
   * entry that is not a valid address.
   */
  private hops(value: string): (string | null)[] {
    return value.split(',').map((raw) => {
      const element = this.forwardedHeader === 'forwarded' ? VisitorFactory.forwardedFor(trim(raw)) : trim(raw);

      return element === null ? null : VisitorFactory.address(element);
    });
  }

  /** The `for` parameter of one RFC 7239 element, unquoted. */
  private static forwardedFor(element: string): string | null {
    for (const pair of element.split(';')) {
      const separator = pair.indexOf('=');

      if (separator !== -1 && asciiLower(trim(pair.slice(0, separator))) === 'for') {
        return trim(trim(pair.slice(separator + 1)), '"');
      }
    }

    return null;
  }

  /**
   * A bare IP address from "192.0.2.1", "192.0.2.1:8080", "2001:db8::1"
   * or "[2001:db8::1]:8080", or null.
   */
  private static address(value: string): string | null {
    const match = /^\[([^\]]+)\](?::\d+)?$/.exec(value) ?? /^([0-9.]+):\d+$/.exec(value);
    const address = match?.[1] ?? value;

    return parseIp(address) === null ? null : address;
  }

  /**
   * The path of a request target: without its fragment and query string;
   * an absolute-form target ("http://example.com/path") is read for its
   * path, "/" when it has none.
   */
  private static path(uri: string): string {
    const path = uri.split('#', 1)[0]?.split('?', 1)[0] ?? '';

    if (path !== '' && !path.startsWith('/')) {
      // Absolute-form request target: http://example.com/path
      const absolute = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/]*(\/.*)?$/.exec(path);

      return absolute === null ? path : (absolute[1] ?? '/');
    }

    return path;
  }

  private static own(values: Readonly<Record<string, unknown>>, key: string): string | undefined {
    const value = Object.hasOwn(values, key) ? values[key] : undefined;

    return typeof value === 'string' ? value : undefined;
  }

  private static string(values: Readonly<Record<string, unknown>>, key: string): string {
    return VisitorFactory.own(values, key) ?? '';
  }
}
