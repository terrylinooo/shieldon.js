/*
 * One setting drives the firewall and the panel: the trusted-proxy preset
 * (trustedProxies) builds the VisitorFactory both read the client IP with,
 * and the edge settings the Edge page shows (edge.skip_trusted_bots,
 * edge.sync_on_change, edge.dry_run) decide what Shieldon.syncEdge() and
 * EdgeSyncOnChange do with real requests, bans and syncs.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BanIp } from '../../src/actions/ban-ip.js';
import { UnbanIp } from '../../src/actions/unban-ip.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Shieldon } from '../../src/config/shieldon.js';
import { EventDispatcher } from '../../src/dispatch/event-dispatcher.js';
import { EdgeExclusion } from '../../src/enums/edge-exclusion.js';
import { Reason } from '../../src/enums/reason.js';
import { Role, roleGrant } from '../../src/enums/role.js';
import { EdgeRanges } from '../../src/http/edge-ranges.js';
import { VisitorFactory } from '../../src/http/visitor-factory.js';
import { shieldonHandler } from '../../src/middleware/node-handler.js';
import { Panel } from '../../src/panel/panel.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { Rule } from '../../src/rules/rule.js';
import { FakeCloudflare } from '../fakes/fake-cloudflare.js';
import { FakeResolver } from '../fakes/fake-resolver.js';
import { Client } from '../panel/replay.js';
import { closeServers, serve, servePanel } from '../panel/support.js';

const NOW = 1_765_000_000;
const SECRET = 'a-secret-key-that-is-long-enough-0123456';
const CRAWLER = '66.249.66.1';
const HOST = 'crawl-66-249-66-1.googlebot.com';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

let clock: FrozenClock;
let dir: string;

beforeEach(() => {
  clock = new FrozenClock(NOW);
  dir = mkdtempSync(join(tmpdir(), 'shieldon-edge-'));
});

afterEach(async () => {
  vi.useRealTimers();
  await closeServers();
  rmSync(dir, { recursive: true, force: true });
});

/** A Shieldon on memory that pushes to the fake Cloudflare, with the trusted crawlers checked first. */
async function edgeShieldon(edge: Record<string, unknown> = {}): Promise<Shieldon> {
  return Shieldon.create(
    {
      database: { driver: 'memory' },
      clock,
      panel: { secretKey: SECRET },
      stages: { trusted_bots: true, rule_list: true },
      resolver: new FakeResolver({ [CRAWLER]: HOST }, { [HOST]: [CRAWLER] }),
      settings: {
        edge: {
          drivers: ['cloudflare'],
          providers: {
            cloudflare: {
              api_token: FakeCloudflare.TOKEN,
              account_id: FakeCloudflare.ACCOUNT,
              list_id: FakeCloudflare.LIST,
            },
          },
          ...edge,
        },
      },
    },
    {},
  );
}

/** Googlebot's request through the firewall's middleware, so its stage verifies it. */
async function crawl(shieldon: Shieldon): Promise<void> {
  const base = await serve(
    shieldonHandler(
      {
        ...shieldon.middleware(),
        // The crawler's address, as the edge in front of the site would give it.
        visitors: new VisitorFactory({ trustedProxies: ['127.0.0.1'] }),
      },
      (_req, res) => {
        res.end('ok');
      },
    ),
  );

  expect((await fetch(`${base}/`, { headers: { 'user-agent': GOOGLEBOT, 'x-forwarded-for': CRAWLER } })).status).toBe(
    200,
  );
}

describe('trustedProxies', () => {
  it('builds the VisitorFactory the firewall and the panel both read the client IP with', async () => {
    const shieldon = await Shieldon.create(
      {
        database: { driver: 'memory' },
        panel: { secretKey: SECRET },
        trustedProxies: { preset: 'cloudflare', proxies: ['10.0.0.0/8'] },
      },
      {},
    );
    const cloudflare = EdgeRanges.shipped('cloudflare').ranges[0]?.split('/')[0] ?? '';

    expect(shieldon.visitors.edge).toBe('cloudflare');
    expect(shieldon.middleware().visitors).toBe(shieldon.visitors);
    expect(shieldon.panelOptions().visitors).toBe(shieldon.visitors);
    // The edge's header, from the edge's ranges or the proxies only.
    expect(shieldon.visitors.clientIpFrom(cloudflare, { 'cf-connecting-ip': '203.0.113.7' })).toBe('203.0.113.7');
    expect(shieldon.visitors.clientIpFrom('10.1.2.3', { 'cf-connecting-ip': '203.0.113.7' })).toBe('203.0.113.7');
    expect(shieldon.visitors.clientIpFrom('198.51.100.1', { 'cf-connecting-ip': '203.0.113.7' })).toBe('198.51.100.1');

    // The panel shows that preset: the Edge page and the System page read it from the VisitorFactory.
    expect(new Panel(shieldon.panelOptions()).path).toBe('/shieldon');
  });

  it('reads the preset from SHIELDON_TRUSTED_PROXY_PRESET and the refreshed ranges from rangesDirectory', async () => {
    await EdgeRanges.write('google', ['192.0.2.0/24'], '2026-12-01T00:00:00Z', 'test', dir);
    const shieldon = await Shieldon.create(
      { database: { driver: 'memory' }, panel: { secretKey: SECRET }, trustedProxies: { rangesDirectory: dir } },
      { SHIELDON_TRUSTED_PROXY_PRESET: 'gcp' },
    );

    expect(shieldon.visitors.edge).toBe('google');
    // Google's load balancer appends its own address after the client's.
    expect(shieldon.visitors.clientIpFrom('192.0.2.9', { 'x-forwarded-for': '203.0.113.7, 192.0.2.9' })).toBe(
      '203.0.113.7',
    );
    expect((await shieldon.panelOptions().edgeRanges?.ranges('google'))?.ranges).toEqual(['192.0.2.0/24']);
    expect(
      shieldon.panelOptions().system?.variables?.find((variable) => variable.name === 'SHIELDON_TRUSTED_PROXY_PRESET'),
    ).toEqual({ name: 'SHIELDON_TRUSTED_PROXY_PRESET', config: 'trustedProxies.preset', value: 'gcp', secret: false });
  });

  it('trusts the proxies alone over X-Forwarded-For without a preset, and nothing by default', async () => {
    const proxied = await Shieldon.create(
      { database: { driver: 'memory' }, trustedProxies: { proxies: ['10.0.0.1'] } },
      {},
    );
    const plain = await Shieldon.create({ database: { driver: 'memory' } }, {});

    expect(proxied.visitors.edge).toBeNull();
    expect(proxied.visitors.clientIpFrom('10.0.0.1', { 'x-forwarded-for': '203.0.113.7' })).toBe('203.0.113.7');
    expect(plain.visitors.clientIpFrom('10.0.0.1', { 'x-forwarded-for': '203.0.113.7' })).toBe('10.0.0.1');
  });
});

describe('the edge settings, end to end', () => {
  it('keeps a crawler the trusted-crawler stage verified off the edge while edge.skip_trusted_bots is on', async () => {
    const shieldon = await edgeShieldon();
    const cloudflare = new FakeCloudflare();
    cloudflare.pendingPolls = 0;

    await crawl(shieldon);
    await shieldon.stores.rules.save(Rule.deny(CRAWLER, Reason.ManualBan, clock.now()));
    await shieldon.stores.rules.save(Rule.deny('1.1.1.9', Reason.ManualBan, clock.now()));

    const results = await shieldon.runEdgeSync({ http: cloudflare });

    expect(cloudflare.ips()).toEqual(['1.1.1.9']);
    expect(results.get('cloudflare')?.excluded).toEqual({ [EdgeExclusion.TrustedBot]: 1 });
    // What the sync did is kept for the Edge pages.
    expect((await shieldon.stores.edgeState.syncs()).map((sync) => sync.name)).toEqual(['cloudflare']);

    // The panel's rules list says why, as the sync decided.
    const browser = await signedIn(shieldon, cloudflare);
    const rules = JSON.parse((await browser.send({ method: 'GET', path: '/api/rules' })).text) as {
      data: { ip: string; edge: { state: string; reason: string | null } | null }[];
    };
    expect(rules.data.find((rule) => rule.ip === CRAWLER)?.edge).toMatchObject({
      state: 'excluded',
      reason: 'trusted_bot',
    });
    expect(rules.data.find((rule) => rule.ip === '1.1.1.9')?.edge).toMatchObject({ state: 'synced' });

    // Switched off, the crawler is pushed like any other ban.
    await shieldon.stores.settings.put(new Map([['edge.skip_trusted_bots', false]]));
    await shieldon.runEdgeSync({ http: cloudflare });
    expect(cloudflare.ips().sort()).toEqual(['1.1.1.9', CRAWLER]);
  });

  it('pushes a crawler when its stage is switched off: nothing verified it', async () => {
    const shieldon = await edgeShieldon();
    const cloudflare = new FakeCloudflare();
    cloudflare.pendingPolls = 0;

    await crawl(shieldon);
    await shieldon.stores.rules.save(Rule.deny(CRAWLER, Reason.ManualBan, clock.now()));
    await shieldon.stores.settings.put(new Map([['pipeline.disabled', ['trusted_bots']]]));

    await shieldon.runEdgeSync({ http: cloudflare });
    expect(cloudflare.ips()).toEqual([CRAWLER]);
    expect(await shieldon.desiredBlocklist()).toBeDefined();
  });

  it('runs a dry run while edge.dry_run is on, nothing while no driver is listed, and says what could not be built', async () => {
    const dry = await edgeShieldon({ dry_run: true });
    const cloudflare = new FakeCloudflare();
    cloudflare.pendingPolls = 0;
    await dry.stores.rules.save(Rule.deny('1.1.1.9', Reason.ManualBan, clock.now()));

    expect((await dry.runEdgeSync({ http: cloudflare })).get('cloudflare')?.dryRun).toBe(true);
    expect(cloudflare.ips()).toEqual([]);

    const none = await edgeShieldon({ drivers: [] });
    expect(await none.runEdgeSync({ http: cloudflare })).toEqual(new Map());

    const broken = await edgeShieldon({ drivers: ['cloudflare', 'fastly'], providers: {} });
    const results = await (await broken.syncEdge({ http: cloudflare })).run();
    expect(results.get('fastly')?.error).toBe('"fastly" is not an edge driver; use cloudflare, aws, google, azure.');
    expect(results.get('fastly')?.provider).toBe('fastly');
    // Built with the default FetchEdgeHttp, the sync still lists every driver.
    expect([...(await (await broken.syncEdge()).run(true)).keys()]).toEqual(['fastly']);
  });

  it('opens a credential stored from the panel only with the panel secret key', async () => {
    const keyless = await Shieldon.create(
      { database: { driver: 'memory' }, settings: { edge: { drivers: ['cloudflare'] } } },
      {},
    );
    await keyless.stores.settings.put(new Map([['edge.providers.cloudflare.api_token', 'sealed']]));

    const results = await keyless.runEdgeSync({ http: new FakeCloudflare() });
    // The sync says so, and the rest of the run goes on.
    expect(results.get('cloudflare')?.error).toBe('UnreadableSecretError');
    expect(results.get('cloudflare')?.provider).toBe('Cloudflare');
  });

  it('syncs soon after a ban or an unban while edge.sync_on_change is on, once for a burst', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const shieldon = await edgeShieldon();
    const cloudflare = new FakeCloudflare();
    cloudflare.pendingPolls = 0;
    const onChange = shieldon.edgeSyncOnChange({ http: cloudflare }, { delay: 5 });
    const events = new EventDispatcher(onChange.listeners());
    const ban = new BanIp(shieldon.stores.rules, clock, events);

    await ban.run('1.1.1.9');
    await ban.run('1.1.1.10');
    expect(onChange.pending()).toBe(true);
    expect(cloudflare.ips()).toEqual([]);

    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => {
      expect(cloudflare.ips().sort()).toEqual(['1.1.1.10', '1.1.1.9']);
    });
    expect(onChange.pending()).toBe(false);

    await new UnbanIp(shieldon.stores.rules, events).run('1.1.1.9');
    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => {
      expect(cloudflare.ips()).toEqual(['1.1.1.10']);
    });

    // Switched off on the Edge page: a ban waits for the scheduled sync.
    await shieldon.stores.settings.put(new Map([['edge.sync_on_change', false]]));
    await ban.run('1.1.1.11');
    expect(onChange.pending()).toBe(false);
  });
});

/** A browser signed in to the panel Shieldon's options give, as an Owner. */
async function signedIn(shieldon: Shieldon, http: FakeCloudflare): Promise<Client> {
  const hasher = new PasswordHasher({ iterations: 10 });
  await shieldon.stores.accounts.insert(
    {
      username: 'ada',
      name: 'Ada',
      passwordHash: await hasher.hash('a long enough password'),
      role: Role.Owner,
      permissions: roleGrant(Role.Owner),
    },
    NOW,
  );
  const browser = new Client(
    await servePanel(new Panel({ ...shieldon.panelOptions(), hasher, edgeHttp: http })),
    'Test/1.0',
  );
  await browser.send({ method: 'GET', path: '/api/auth/session' });
  await browser.send(
    { method: 'POST', path: '/api/auth/login' },
    { username: 'ada', password: 'a long enough password' },
  );

  return browser;
}
