import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { sep } from 'node:path';
import { TrustedEdge, trustedEdgeLabel } from '../enums/trusted-edge.js';
import { InvalidArgumentError, RuntimeError } from '../errors.js';
import { IpAddress } from '../net/ip-address.js';
import { IpRange } from '../net/ip-range.js';
import { RESERVED_RANGES } from '../net/special-purpose.js';
import { isPhpArray, jsonText, phpGet, phpValues, rtrim, trim } from '../support/php.js';
import { shipped as aws } from './edge-ranges/aws.js';
import { shipped as azure } from './edge-ranges/azure.js';
import { shipped as cloudflare } from './edge-ranges/cloudflare.js';
import { shipped as google } from './edge-ranges/google.js';
import { ProxyRanges } from './proxy-ranges.js';

/** The ranges of one edge as Shieldon ships them (src/http/edge-ranges/<edge>.ts). */
export interface ShippedRanges {
  readonly updated: string;
  readonly source: string;
  readonly ranges: readonly string[];
}

/** Refreshed ranges as toArray() gives them, for a shared store. */
export interface EdgeRangesData {
  updated: string;
  source: string;
  ranges: string[];
  edited?: string;
}

const SHIPPED: Readonly<Record<TrustedEdge, ShippedRanges>> = { aws, azure, cloudflare, google };

/** The shipped ranges of each edge once checked and canonicalised: they never change, so it is done once. */
const CHECKED = new Map<TrustedEdge, ProxyRanges>();

/** PHP preg_split('/\s+/'): the ASCII whitespace PCRE's \s matches. */
const WHITESPACE = /[ \t\n\v\f\r]+/;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Whether `path` is a file (PHP is_file()). */
async function isFile(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null))?.isFile() ?? false;
}

/**
 * The published address ranges of the edge networks, which
 * VisitorFactory.forEdge() trusts as proxies.
 *
 * Shieldon ships them as data (src/http/edge-ranges/<edge>.ts) and never
 * fetches them on a request. They change from time to time, so a site
 * refreshes them into a directory of its own (load() prefers a JSON file
 * there, written by write()), or into a store every server shares
 * (toArray() and fromArray()), from:
 *
 * - Cloudflare: https://api.cloudflare.com/client/v4/ips
 *   (https://developers.cloudflare.com/api/resources/ips/methods/list/);
 * - AWS: the CLOUDFRONT_ORIGIN_FACING ranges of
 *   https://ip-ranges.amazonaws.com/ip-ranges.json, the servers CloudFront
 *   reaches origins from
 *   (https://docs.aws.amazon.com/vpc/latest/userguide/aws-ip-syntax.html);
 * - Azure: the AzureFrontDoor.Backend service tag of the weekly
 *   "Azure IP Ranges and Service Tags" file, whose URL changes every
 *   week, so it is downloaded by hand
 *   (https://www.microsoft.com/download/details.aspx?id=56519,
 *   https://learn.microsoft.com/en-us/azure/frontdoor/origin-security);
 * - Google publishes no feed: its load balancers connect from the ranges
 *   its documentation names (130.211.0.0/22, 35.191.0.0/16 and
 *   2600:2d00:1:1::/64,
 *   https://docs.cloud.google.com/load-balancing/docs/https), shipped as
 *   they are.
 */
export class EdgeRanges {
  /** Where the published ranges are fetched from, for the edges that publish them at a fixed address. */
  static readonly SOURCES: Readonly<Partial<Record<TrustedEdge, string>>> = Object.freeze({
    cloudflare: 'https://api.cloudflare.com/client/v4/ips',
    aws: 'https://ip-ranges.amazonaws.com/ip-ranges.json',
  });

  /** The page the Azure file is downloaded from. */
  static readonly AZURE_DOWNLOAD = 'https://www.microsoft.com/download/details.aspx?id=56519';

  /**
   * The most ranges one edge may have: far above any provider's list,
   * so a wrong file is refused rather than trusted.
   */
  static readonly MAX_RANGES = 10_000;

  /**
   * The ranges for `edge`: those refreshed into `directory` when it has a
   * readable file for it, the shipped ones otherwise (with the problem
   * when a file there could not be used).
   */
  static async load(edge: TrustedEdge, directory: string | null = null): Promise<ProxyRanges> {
    let problem: string | null = null;

    if (directory !== null && directory !== '') {
      const file = EdgeRanges.file(edge, directory);

      if (await isFile(file)) {
        try {
          return await EdgeRanges.read(edge, file);
        } catch (error) {
          problem = `${file} could not be used (${message(error)}); the ranges Shieldon ships are used instead`;
        }
      }
    }

    return EdgeRanges.shipped(edge, problem);
  }

  /**
   * The ranges Shieldon ships for `edge`, with `problem` saying why a
   * refreshed copy was not used, when there is one.
   */
  static shipped(edge: TrustedEdge, problem: string | null = null): ProxyRanges {
    let data = CHECKED.get(edge);

    if (data === undefined) {
      data = EdgeRanges.fromArray(edge, SHIPPED[edge]);
      CHECKED.set(edge, data);
    }

    return new ProxyRanges(edge, data.ranges, data.updated, data.source, { problem });
  }

  /**
   * Refreshed ranges kept as toArray() gave them (in a database row or a
   * cache entry, say), checked again as they are read.
   *
   * @throws {InvalidArgumentError} when `data` is not such a list, or holds an invalid range.
   */
  static fromArray(edge: TrustedEdge, data: unknown): ProxyRanges {
    const updated = phpGet(data, 'updated');
    const source = phpGet(data, 'source');

    if (!isPhpArray(data) || typeof updated !== 'string' || typeof source !== 'string') {
      throw new InvalidArgumentError('not a list of ranges written by Shieldon');
    }

    const edited = phpGet(data, 'edited');

    return new ProxyRanges(edge, EdgeRanges.canonical(edge, EdgeRanges.list(phpGet(data, 'ranges'))), updated, source, {
      refreshed: true,
      edited: typeof edited === 'string' ? edited : null,
    });
  }

  /**
   * `ranges` for fromArray(), canonical and sorted; `edited` is when an
   * administrator last changed them by hand, if ever.
   *
   * @throws {InvalidArgumentError} when there is no range, too many, or an invalid one.
   */
  static toArray(
    edge: TrustedEdge,
    ranges: readonly string[],
    updated: string,
    source: string,
    edited: string | null = null,
  ): EdgeRangesData {
    const data = { updated, source, ranges: EdgeRanges.canonical(edge, ranges) };

    return edited === null ? data : { ...data, edited };
  }

  /**
   * A range an administrator adds to `edge`'s list by hand, in canonical
   * form. Held to more than a provider's list is: besides the width
   * canonical() refuses, a private, loopback, documentation or other
   * special-purpose range (EdgeSafety.RESERVED) is refused, since no
   * edge network connects from one; a load balancer of your own belongs
   * in the trusted proxies of the configuration instead.
   *
   * @throws {InvalidArgumentError} when `range` is not a valid, public range an edge could connect from.
   */
  static manual(edge: TrustedEdge, range: string): string {
    const [cidr = ''] = EdgeRanges.canonical(edge, [range]);
    const parsed = IpRange.parse(cidr);

    for (const reserved of RESERVED_RANGES) {
      if (parsed.overlaps(IpRange.parse(reserved))) {
        throw new InvalidArgumentError(
          `"${trim(range)}" is a private or special-purpose range (${reserved}), not an address ${trustedEdgeLabel(edge)} connects from; list a load balancer of your own in shieldon.trusted_proxies.proxies instead.`,
        );
      }
    }

    return cidr;
  }

  /**
   * The ranges in a file the provider publishes: Cloudflare's API
   * answer (or its plain list, one range a line), AWS's ip-ranges.json,
   * Azure's service tags file.
   *
   * @returns Canonical CIDR ranges, sorted.
   * @throws {InvalidArgumentError} when the file is not what `edge` publishes, holds no range or an invalid one, or Google is asked for.
   */
  static parse(edge: TrustedEdge, body: string): string[] {
    let json: unknown;

    try {
      json = JSON.parse(body);
    } catch {
      json = null;
    }

    const decoded = isPhpArray(json) ? json : {};
    let ranges: readonly string[];

    switch (edge) {
      case TrustedEdge.Cloudflare:
        ranges =
          phpValues(decoded).length === 0
            ? trim(body)
                .split(WHITESPACE)
                .filter((range) => range !== '')
            : [
                ...EdgeRanges.list(phpGet(phpGet(decoded, 'result'), 'ipv4_cidrs')),
                ...EdgeRanges.list(phpGet(phpGet(decoded, 'result'), 'ipv6_cidrs')),
              ];
        break;
      case TrustedEdge.Aws:
        ranges = EdgeRanges.aws(decoded);
        break;
      case TrustedEdge.Azure:
        ranges = EdgeRanges.azure(decoded);
        break;
      case TrustedEdge.Google:
        throw new InvalidArgumentError(
          "Google publishes no list of its load balancers' ranges; the ones in its documentation are shipped.",
        );
    }

    return EdgeRanges.canonical(edge, ranges);
  }

  /**
   * Write `ranges` as `edge`'s file in `directory`, atomically (a
   * temporary file renamed over the old one), readable by its owner and
   * group only.
   *
   * @returns The file written.
   * @throws {InvalidArgumentError} when a range is invalid.
   * @throws {RuntimeError} when the file cannot be written.
   */
  static async write(
    edge: TrustedEdge,
    ranges: readonly string[],
    updated: string,
    source: string,
    directory: string,
  ): Promise<string> {
    const contents = EdgeRanges.export(edge, EdgeRanges.canonical(edge, ranges), updated, source);
    const file = EdgeRanges.file(edge, directory);
    const existing = await stat(directory).catch(() => null);

    if (existing?.isDirectory() !== true) {
      const created =
        existing === null &&
        (await mkdir(directory, { recursive: true, mode: 0o755 }).then(
          () => true,
          () => false,
        ));

      if (!created) {
        throw new RuntimeError(`The directory ${directory} could not be created.`);
      }
    }

    const temporary = `${rtrim(directory, '/\\')}${sep}.edge-ranges-${randomBytes(6).toString('hex')}`;

    try {
      await writeFile(temporary, contents, { flag: 'wx', mode: 0o640 });
      await chmod(temporary, 0o640);
      await rename(temporary, file);
    } catch (error) {
      // Leave no temporary file behind.
      await unlink(temporary).catch(() => undefined);

      throw new RuntimeError(`${file} could not be written.`, { cause: error });
    }

    return file;
  }

  /**
   * The file that holds `ranges`, as write() writes it: JSON with the
   * date, the source and the ranges (PHP writes a PHP file to require).
   *
   * @param ranges Canonical and sorted (parse()).
   */
  static export(_edge: TrustedEdge, ranges: readonly string[], updated: string, source: string): string {
    return `${JSON.stringify({ updated, source, ranges }, null, 2)}\n`;
  }

  static file(edge: TrustedEdge, directory: string): string {
    return `${rtrim(directory, '/\\')}${sep}${edge}.json`;
  }

  /**
   * @throws {InvalidArgumentError} when the file does not hold a valid list.
   */
  private static async read(edge: TrustedEdge, file: string): Promise<ProxyRanges> {
    let data: unknown = null;

    try {
      data = JSON.parse(jsonText(await readFile(file)) ?? '');
    } catch {
      // Unreadable or not JSON (or not UTF-8): not a list of ranges, as fromArray() says.
    }

    return EdgeRanges.fromArray(edge, data);
  }

  private static aws(json: unknown): string[] {
    const ranges: string[] = [];

    for (const [list, key] of [
      ['prefixes', 'ip_prefix'],
      ['ipv6_prefixes', 'ipv6_prefix'],
    ] as const) {
      for (const prefix of phpValues(phpGet(json, list))) {
        const range = phpGet(prefix, key);

        if (phpGet(prefix, 'service') === 'CLOUDFRONT_ORIGIN_FACING' && typeof range === 'string') {
          ranges.push(range);
        }
      }
    }

    return ranges;
  }

  private static azure(json: unknown): string[] {
    for (const tag of phpValues(phpGet(json, 'values'))) {
      if (phpGet(tag, 'name') === 'AzureFrontDoor.Backend') {
        return EdgeRanges.list(phpGet(phpGet(tag, 'properties'), 'addressPrefixes'));
      }
    }

    return [];
  }

  private static list(values: unknown): string[] {
    return phpValues(values).filter((value): value is string => typeof value === 'string');
  }

  /**
   * `ranges` in canonical CIDR form, without repeats, sorted by address
   * version, address and prefix.
   *
   * @throws {InvalidArgumentError} when there is none, too many, or an invalid or too wide one.
   */
  private static canonical(edge: TrustedEdge, ranges: readonly string[]): string[] {
    if (ranges.length === 0) {
      throw new InvalidArgumentError(`No ${trustedEdgeLabel(edge)} range was found.`);
    }

    if (ranges.length > EdgeRanges.MAX_RANGES) {
      throw new InvalidArgumentError(
        `More than ${String(EdgeRanges.MAX_RANGES)} ${trustedEdgeLabel(edge)} ranges were given.`,
      );
    }

    const parsed = new Map<string, IpRange>();

    for (const range of ranges) {
      const ip = IpRange.parse(trim(range));

      // A provider's range is never this wide; trusting one would
      // let a large part of the internet name its own address.
      if (ip.prefix() < (ip.isIpv4() ? 8 : 16)) {
        throw new InvalidArgumentError(`"${range}" is wider than any ${trustedEdgeLabel(edge)} range.`);
      }

      parsed.set(ip.cidr(), ip);
    }

    return [...parsed.values()].sort((a, b) => EdgeRanges.compare(a, b)).map((range) => range.cidr());
  }

  /** PHP `[version, inet_pton(address), prefix] <=> [...]`. */
  private static compare(a: IpRange, b: IpRange): number {
    const version = (a.isIpv4() ? 0 : 1) - (b.isIpv4() ? 0 : 1);

    if (version !== 0) {
      return version;
    }

    const bytesA = IpAddress.pack(a.cidr().split('/', 1)[0] ?? '') ?? new Uint8Array();
    const bytesB = IpAddress.pack(b.cidr().split('/', 1)[0] ?? '') ?? new Uint8Array();

    return Buffer.compare(bytesA, bytesB) || a.prefix() - b.prefix();
  }
}
