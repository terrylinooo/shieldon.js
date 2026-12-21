import type * as FsPromises from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TrustedEdge,
  trustedEdgeFromName,
  trustedEdgeHeader,
  trustedEdgeLabel,
  trustedEdgeTrailingHops,
} from '../../src/enums/trusted-edge.js';
import { InvalidArgumentError, RuntimeError } from '../../src/errors.js';
import { EdgeRanges } from '../../src/http/edge-ranges.js';
import { ProxyRanges } from '../../src/http/proxy-ranges.js';
import { VisitorFactory } from '../../src/http/visitor-factory.js';
import { enumCases } from '../../src/support/enum.js';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();

  return { ...actual, unlink: vi.fn(actual.unlink) };
});

const root = fileURLToPath(new URL('../../', import.meta.url));
const phpRoot = resolve(root, process.env['SHIELDON_PHP_DIR'] ?? '../shieldon');
const phpRanges = join(phpRoot, 'src/Core/Http/EdgeRanges');
const EDGES = enumCases(TrustedEdge);

/** The PHP data file of an edge, read as data: `return ['updated' => ..., 'source' => ..., 'ranges' => [...]];`. */
async function phpData(edge: TrustedEdge): Promise<{ updated: string; source: string; ranges: string[] }> {
  const php = await readFile(join(phpRanges, `${edge}.php`), 'utf8');
  const quoted = (key: string): string => new RegExp(`'${key}' => '([^']*)'`).exec(php)?.[1] ?? '';
  const list = php.slice(php.indexOf("'ranges' => [") + 13);

  return {
    updated: quoted('updated'),
    source: quoted('source'),
    ranges: [...list.slice(0, list.indexOf(']')).matchAll(/'([^']+)'/g)].map((match) => match[1] ?? ''),
  };
}

let dir: string;

beforeEach(() => {
  dir = join(tmpdir(), `shieldon-ranges-${randomBytes(6).toString('hex')}`);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('EdgeRanges', () => {
  it('names the edges, Google also as gcp', () => {
    expect(trustedEdgeFromName(' Cloudflare ')).toBe(TrustedEdge.Cloudflare);
    expect(trustedEdgeFromName('gcp')).toBe(TrustedEdge.Google);
    expect(trustedEdgeHeader(TrustedEdge.Cloudflare)).toBe('CF-Connecting-IP');
    expect(trustedEdgeHeader(TrustedEdge.Azure)).toBe('X-Azure-SocketIP');
    expect(trustedEdgeHeader(TrustedEdge.Aws)).toBe('X-Forwarded-For');
    expect(trustedEdgeTrailingHops(TrustedEdge.Google)).toBe(1);
    expect(trustedEdgeTrailingHops(TrustedEdge.Aws)).toBe(0);
    expect(EDGES.map(trustedEdgeLabel)).toEqual([
      'Cloudflare',
      'Amazon CloudFront',
      'Google Cloud Load Balancing',
      'Azure Front Door',
    ]);
  });

  it('refuses an unknown edge', () => {
    expect(() => trustedEdgeFromName('akamai')).toThrow('cloudflare, aws, google (or gcp) or azure, "akamai" given');
  });

  it.each(EDGES)("ships every edge's ranges, written as export() writes them (%s)", async (edge) => {
    const ranges = await EdgeRanges.load(edge);
    const file = await EdgeRanges.write(edge, ranges.ranges, ranges.updated, ranges.source, dir);

    expect(ranges.ranges).not.toEqual([]);
    expect(ranges.refreshed).toBe(false);
    expect(ranges.problem).toBeNull();
    expect(ranges.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Shipped as export() would write them: in canonical order already.
    expect(EdgeRanges.toArray(edge, ranges.ranges, ranges.updated, ranges.source).ranges).toEqual(ranges.ranges);
    expect(EdgeRanges.export(edge, ranges.ranges, ranges.updated, ranges.source)).toBe(await readFile(file, 'utf8'));
  });

  it.skipIf(!existsSync(phpRanges)).each(EDGES)('ships the very ranges of the PHP data files (%s)', async (edge) => {
    const ranges = await EdgeRanges.load(edge);

    expect({ updated: ranges.updated, source: ranges.source, ranges: [...ranges.ranges] }).toEqual(await phpData(edge));
  });

  it('ships the ranges Google documents for its load balancers', async () => {
    expect((await EdgeRanges.load(TrustedEdge.Google)).ranges).toEqual([
      '35.191.0.0/16',
      '130.211.0.0/22',
      '2600:2d00:1:1::/64',
    ]);
  });

  it("reads Cloudflare's API answer and its plain list", () => {
    const api = JSON.stringify({
      result: { ipv4_cidrs: ['173.245.48.0/20', '103.21.244.0/22'], ipv6_cidrs: ['2400:cb00::/32'] },
      success: true,
    });

    expect(EdgeRanges.parse(TrustedEdge.Cloudflare, api)).toEqual([
      '103.21.244.0/22',
      '173.245.48.0/20',
      '2400:cb00::/32',
    ]);
    expect(EdgeRanges.parse(TrustedEdge.Cloudflare, '173.245.48.0/20\n2400:cb00::/32\n')).toEqual([
      '173.245.48.0/20',
      '2400:cb00::/32',
    ]);
  });

  it('reads the CloudFront origin-facing ranges of ip-ranges.json', () => {
    const json = JSON.stringify({
      syncToken: '1',
      createDate: '2026-12-11-04-37-05',
      prefixes: [
        { ip_prefix: '13.32.0.0/15', service: 'CLOUDFRONT' },
        { ip_prefix: '15.158.0.0/16', service: 'CLOUDFRONT_ORIGIN_FACING' },
        { ip_prefix: '15.158.0.0/16', service: 'CLOUDFRONT_ORIGIN_FACING' },
        'odd',
      ],
      ipv6_prefixes: [{ ipv6_prefix: '2600:9000:2000::/38', service: 'CLOUDFRONT_ORIGIN_FACING' }],
    });

    expect(EdgeRanges.parse(TrustedEdge.Aws, json)).toEqual(['15.158.0.0/16', '2600:9000:2000::/38']);
  });

  it('reads the AzureFrontDoor.Backend tag of the service tags file', () => {
    const json = JSON.stringify({
      changeNumber: 430,
      values: [
        { name: 'AzureFrontDoor.Frontend', properties: { addressPrefixes: ['4.0.0.0/24'] } },
        { name: 'AzureFrontDoor.Backend', properties: { addressPrefixes: ['13.73.248.8/29', '2603:1000:4::600/123'] } },
      ],
    });

    expect(EdgeRanges.parse(TrustedEdge.Azure, json)).toEqual(['13.73.248.8/29', '2603:1000:4::600/123']);
  });

  it.each([
    ['nothing', TrustedEdge.Aws, '{}', 'No Amazon CloudFront range was found.'],
    ['no Azure tag', TrustedEdge.Azure, '{"values":[]}', 'No Azure Front Door range was found.'],
    ['empty', TrustedEdge.Cloudflare, '  ', 'No Cloudflare range was found.'],
    ['not a range', TrustedEdge.Cloudflare, 'html', 'not a valid IP address or CIDR range'],
    ['too wide', TrustedEdge.Cloudflare, '0.0.0.0/0', '"0.0.0.0/0" is wider than any Cloudflare range.'],
    ['too wide v6', TrustedEdge.Cloudflare, '2000::/3', 'wider than any'],
    ['Google', TrustedEdge.Google, '{}', 'Google publishes no list'],
  ])(
    "refuses a file that is not the provider's, or a range it would never publish (%s)",
    (_name, edge, body, message) => {
      expect(() => EdgeRanges.parse(edge, body)).toThrow(InvalidArgumentError);
      expect(() => EdgeRanges.parse(edge, body)).toThrow(message);
    },
  );

  it('refuses more ranges than any provider has', () => {
    const lines = Array.from(
      { length: EdgeRanges.MAX_RANGES + 1 },
      (_, i) => `10.${String(Math.floor(i / 256))}.${String(i % 256)}.0/24`,
    ).join('\n');

    expect(() => EdgeRanges.parse(TrustedEdge.Cloudflare, lines)).toThrow('More than 10000 Cloudflare ranges');
  });

  it('writes refreshed ranges that load() prefers', async () => {
    const file = await EdgeRanges.write(
      TrustedEdge.Cloudflare,
      ['198.41.128.0/17', '173.245.48.0/20'],
      '2026-12-12',
      'https://api.cloudflare.com/client/v4/ips',
      dir,
    );
    const ranges = await EdgeRanges.load(TrustedEdge.Cloudflare, dir);

    expect(file).toBe(`${dir}/cloudflare.json`);
    expect((await stat(file)).mode & 0o777).toBe(0o640);
    expect(ranges.ranges).toEqual(['173.245.48.0/20', '198.41.128.0/17']);
    expect(ranges.updated).toBe('2026-12-12');
    expect(ranges.refreshed).toBe(true);
    expect((await EdgeRanges.load(TrustedEdge.Aws, dir)).refreshed).toBe(false);
    expect((await EdgeRanges.load(TrustedEdge.Aws, '')).refreshed).toBe(false);
    expect((await readdir(dir)).filter((name) => name.startsWith('.edge-ranges-'))).toEqual([]);
  });

  it('still says the file cannot be written when the temporary file cannot be removed', async () => {
    await mkdir(join(dir, 'cloudflare.json'), { recursive: true });
    vi.mocked(unlink).mockRejectedValueOnce(new Error('EBUSY'));

    await expect(EdgeRanges.write(TrustedEdge.Cloudflare, ['173.245.48.0/20'], 'x', 'y', dir)).rejects.toThrow(
      'cloudflare.json could not be written.',
    );
  });

  it.each<[string, string | Buffer]>([
    ['not a list', '7'],
    ['not JSON', '<?php return 7;'],
    [
      'not UTF-8',
      Buffer.concat([
        Buffer.from('{"updated":"'),
        Buffer.from([0xff]),
        Buffer.from('","source":"y","ranges":["173.245.48.0/20"]}'),
      ]),
    ],
    ['a bad range', JSON.stringify({ updated: 'x', source: 'y', ranges: ['nope'] })],
    ['no ranges', JSON.stringify({ updated: 'x', source: 'y' })],
  ])(
    'falls back to the shipped ranges, and says why, when a refreshed file is broken (%s)',
    async (_name, contents) => {
      await mkdir(dir);
      await writeFile(join(dir, 'aws.json'), contents);

      const ranges = await EdgeRanges.load(TrustedEdge.Aws, dir);

      expect(ranges.refreshed).toBe(false);
      expect(ranges.ranges).toEqual((await EdgeRanges.load(TrustedEdge.Aws)).ranges);
      expect(ranges.problem).toContain(`${dir}/aws.json could not be used (`);
      expect(ranges.problem).toContain('the ranges Shieldon ships are used instead');
    },
  );

  it('keeps refreshed ranges as an array for a shared store, checked again as they are read', async () => {
    const data = EdgeRanges.toArray(
      TrustedEdge.Cloudflare,
      ['198.41.128.0/17', '173.245.48.0/20'],
      '2026-12-12',
      'https://api.cloudflare.com/client/v4/ips',
    );
    const ranges = EdgeRanges.fromArray(TrustedEdge.Cloudflare, data);

    expect(data).toEqual({
      updated: '2026-12-12',
      source: 'https://api.cloudflare.com/client/v4/ips',
      ranges: ['173.245.48.0/20', '198.41.128.0/17'],
    });
    expect(ranges.ranges).toEqual(data.ranges);
    expect(ranges.refreshed).toBe(true);
    expect(EdgeRanges.shipped(TrustedEdge.Aws, 'why').problem).toBe('why');
    expect(EdgeRanges.shipped(TrustedEdge.Aws)).toEqual(await EdgeRanges.load(TrustedEdge.Aws));
  });

  it('checks the shipped ranges of an edge once, not on every call', () => {
    const first = EdgeRanges.shipped(TrustedEdge.Azure);
    const fromArray = vi.spyOn(EdgeRanges, 'fromArray');

    try {
      const again = EdgeRanges.shipped(TrustedEdge.Azure, 'stale');

      expect(fromArray).not.toHaveBeenCalled();
      expect(again.ranges).toEqual(first.ranges);
      expect(again.problem).toBe('stale');
      expect(first.problem).toBeNull();
    } finally {
      fromArray.mockRestore();
    }
  });

  it('keeps when an administrator edited the ranges', () => {
    const data = EdgeRanges.toArray(
      TrustedEdge.Cloudflare,
      ['173.245.48.0/20'],
      '2026-12-12',
      'https://api.cloudflare.com/client/v4/ips',
      '2026-12-13',
    );
    const ranges = EdgeRanges.fromArray(TrustedEdge.Cloudflare, data);

    expect(data.edited).toBe('2026-12-13');
    expect(ranges.edited).toBe('2026-12-13');
    expect(EdgeRanges.fromArray(TrustedEdge.Cloudflare, { ...data, edited: 7 }).edited).toBeNull();
    expect(EdgeRanges.shipped(TrustedEdge.Cloudflare).edited).toBeNull();
  });

  it('takes a public range added by hand, in canonical form', () => {
    expect(EdgeRanges.manual(TrustedEdge.Cloudflare, ' 104.16.0.1/13 ')).toBe('104.16.0.0/13');
    expect(EdgeRanges.manual(TrustedEdge.Aws, '2600:9000::1')).toBe('2600:9000::1/128');
  });

  it.each([
    ['every address', '0.0.0.0/0', 'is wider than any Cloudflare range'],
    ['too wide', '8.0.0.0/7', 'is wider than any Cloudflare range'],
    ['private', '10.1.0.0/16', '"10.1.0.0/16" is a private or special-purpose range (10.0.0.0/8)'],
    ['loopback', '::1', 'is a private or special-purpose range (::1/128)'],
    ['covers a private range', '172.0.0.0/8', 'is a private or special-purpose range (172.16.0.0/12)'],
    ['not a range', 'nope', 'is not a valid IP address or CIDR range'],
  ])('refuses a range added by hand that no edge connects from (%s)', (_name, range, message) => {
    expect(() => EdgeRanges.manual(TrustedEdge.Cloudflare, range)).toThrow(InvalidArgumentError);
    expect(() => EdgeRanges.manual(TrustedEdge.Cloudflare, range)).toThrow(message);
  });

  it.each([
    ['not an array', false],
    ['no date', { source: 'y', ranges: ['173.245.48.0/20'] }],
    ['no ranges', { updated: 'x', source: 'y', ranges: [] }],
  ])('refuses an array that does not hold valid ranges (%s)', (_name, data) => {
    expect(() => EdgeRanges.fromArray(TrustedEdge.Cloudflare, data)).toThrow(InvalidArgumentError);
  });

  it('says when the ranges cannot be written', async () => {
    await writeFile(dir, 'a file, not a directory');

    await expect(EdgeRanges.write(TrustedEdge.Cloudflare, ['173.245.48.0/20'], 'x', 'y', dir)).rejects.toThrow(
      new RuntimeError(`The directory ${dir} could not be created.`),
    );
    // A directory that cannot be made (its parent is a file).
    await expect(
      EdgeRanges.write(TrustedEdge.Cloudflare, ['173.245.48.0/20'], 'x', 'y', join(dir, 'below')),
    ).rejects.toThrow('could not be created');
  });

  it('creates the directory it writes to', async () => {
    const file = await EdgeRanges.write(TrustedEdge.Cloudflare, ['173.245.48.0/20'], 'x', 'y', join(dir, 'a', 'b'));

    expect(file).toBe(join(dir, 'a', 'b', 'cloudflare.json'));
  });

  it('says when the file cannot be written', async () => {
    await mkdir(join(dir, 'cloudflare.json'), { recursive: true });

    await expect(EdgeRanges.write(TrustedEdge.Cloudflare, ['173.245.48.0/20'], 'x', 'y', dir)).rejects.toThrow(
      'cloudflare.json could not be written.',
    );
    expect((await readdir(dir)).filter((name) => name.startsWith('.edge-ranges-'))).toEqual([]);
  });

  it("reads the client from each edge's header, only from the edge's own ranges", async () => {
    const cloudflare = VisitorFactory.forEdge(TrustedEdge.Cloudflare);
    const azure = VisitorFactory.forEdge(TrustedEdge.Azure);
    const frontDoor = ((await EdgeRanges.load(TrustedEdge.Azure)).ranges[0] ?? '').split('/')[0] ?? '';

    expect(
      cloudflare.clientIpFrom('173.245.48.1', { 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': '1.1.1.1' }),
    ).toBe('8.8.8.8');
    expect(cloudflare.clientIpFrom('8.8.4.4', { 'cf-connecting-ip': '1.1.1.1' })).toBe('8.8.4.4');
    expect(azure.clientIpFrom(frontDoor, { 'x-azure-socketip': '8.8.8.8', 'x-azure-clientip': '1.1.1.1' })).toBe(
      '8.8.8.8',
    );
  });

  it('walks CloudFront and a load balancer of your own', async () => {
    const aws = VisitorFactory.forEdge(TrustedEdge.Aws, { proxies: ['10.0.0.0/16'] });
    const edgeIp = ((await EdgeRanges.load(TrustedEdge.Aws)).ranges[0] ?? '').split('/')[0] ?? '';

    expect(aws.clientIpFrom('10.0.3.7', { 'x-forwarded-for': `6.6.6.6, 8.8.8.8, ${edgeIp}` })).toBe('8.8.8.8');
    expect(aws.clientIpFrom(edgeIp, { 'x-forwarded-for': '6.6.6.6, 8.8.8.8' })).toBe('8.8.8.8');
  });

  it("skips the address Google's load balancer appends", () => {
    const google = VisitorFactory.forEdge(TrustedEdge.Google, {
      ranges: new ProxyRanges(TrustedEdge.Google, ['35.191.0.0/16'], 'x', 'y'),
    });

    expect(google.clientIpFrom('35.191.1.2', { 'x-forwarded-for': '6.6.6.6, 8.8.8.8, 34.120.0.9' })).toBe('8.8.8.8');
    expect(google.clientIpFrom('35.191.1.2', { 'x-forwarded-for': '34.120.0.9' })).toBe('35.191.1.2');
    expect(google.clientIpFrom('9.9.9.9', { 'x-forwarded-for': '8.8.8.8, 34.120.0.9' })).toBe('9.9.9.9');
  });

  it('skips the trailing entries only after a proxy that appends them', () => {
    const factory = new VisitorFactory({
      trustedProxies: ['10.0.0.0/8', '35.191.0.0/16'],
      trailingHops: 1,
      appendingProxies: ['35.191.0.0/16'],
    });
    const everyProxy = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'], trailingHops: 1 });

    expect(factory.clientIpFrom('10.1.2.3', { 'x-forwarded-for': '6.6.6.6, 8.8.8.8, 34.1.1.1, 35.191.0.9' })).toBe(
      '8.8.8.8',
    );
    expect(factory.clientIpFrom('10.1.2.3', { 'x-forwarded-for': '8.8.8.8' })).toBe('8.8.8.8');
    expect(everyProxy.clientIpFrom('10.1.2.3', { 'x-forwarded-for': '8.8.8.8, 10.9.9.9' })).toBe('8.8.8.8');
  });

  it.each([-1, 11])('refuses trailing hops out of range (%i)', (hops) => {
    expect(() => new VisitorFactory({ trailingHops: hops })).toThrow('between 0 and 10');
  });
});
