import { describe, expect, it } from 'vitest';
import { Timestamp } from '../../src/clock/timestamp.js';
import type { EdgeStateRepository } from '../../src/contracts/edge-state-repository.js';
import { EdgeSyncRecord } from '../../src/edge/edge-sync-record.js';
import { EdgeSyncResult } from '../../src/edge/edge-sync-result.js';
import { InvalidArgumentError } from '../../src/errors.js';

export interface EdgeStateRepositoryFixture {
  edgeState: EdgeStateRepository;
}

function result(
  name: string,
  provider: string,
  options: ConstructorParameters<typeof EdgeSyncResult>[3] = {},
  dryRun = false,
): EdgeSyncResult {
  return new EdgeSyncResult(name, provider, dryRun, options);
}

/**
 * The tests every EdgeStateRepository passes (PHP edgeStateRepositoryContract()).
 *
 * `fixture` gives the repository under test, set up afresh before each
 * test by the caller.
 */
export function edgeStateRepositoryContract(fixture: () => EdgeStateRepositoryFixture): void {
  describe('EdgeStateRepository contract', () => {
    it('starts empty', async () => {
      const { edgeState } = fixture();

      expect(await edgeState.syncs()).toEqual([]);
      expect(await edgeState.holders(['192.0.2.1/32'])).toEqual(new Map());
    });

    it('keeps the last run of each provider, by name', async () => {
      const { edgeState } = fixture();
      const at = Timestamp.at(1_700_000_000);
      const later = Timestamp.at(1_700_000_060);
      await edgeState.record(result('cloudflare', 'Cloudflare', { added: 9, held: [] }), at);
      await edgeState.record(
        result('cloudflare', 'Cloudflare', {
          added: 2,
          removed: 1,
          unchanged: 40,
          excluded: { reserved: 1, allowed: 2 },
          overCap: 3,
          duplicates: 4,
          held: ['198.51.100.7/32', '2001:db8::/48'],
        }),
        later,
      );
      await edgeState.record(result('aws', 'AWS WAF', { error: 'AWS WAF could not be reached.' }), at);

      const syncs = await edgeState.syncs();

      expect(syncs).toEqual([
        new EdgeSyncRecord('aws', 'AWS WAF', at, { error: 'AWS WAF could not be reached.' }),
        new EdgeSyncRecord('cloudflare', 'Cloudflare', later, {
          added: 2,
          removed: 1,
          unchanged: 40,
          duplicates: 4,
          excluded: { allowed: 2, reserved: 1 },
          overCap: 3,
          error: null,
          held: 2,
        }),
      ]);
      expect(Object.keys(syncs[1]?.excluded ?? {})).toEqual(['allowed', 'reserved']);
    });

    it('does not record a dry run', async () => {
      const { edgeState } = fixture();
      await edgeState.record(result('cloudflare', 'Cloudflare', { held: ['198.51.100.7/32'] }, true), Timestamp.at(1));

      expect(await edgeState.syncs()).toEqual([]);
      expect(await edgeState.holders(['198.51.100.7/32'])).toEqual(new Map());
    });

    it('tells which providers hold each entry', async () => {
      const { edgeState } = fixture();
      const at = Timestamp.at(1_700_000_000);
      await edgeState.record(result('cloudflare', 'Cloudflare', { held: ['198.51.100.7/32', '203.0.113.0/24'] }), at);
      await edgeState.record(result('aws', 'AWS WAF', { held: ['198.51.100.7/32'] }), at);

      const holders = await edgeState.holders(['203.0.113.0/24', '198.51.100.7/32', '192.0.2.1/32', '198.51.100.7/32']);

      expect([...holders]).toEqual([
        ['198.51.100.7/32', ['aws', 'cloudflare']],
        ['203.0.113.0/24', ['cloudflare']],
      ]);
      expect(await edgeState.holders([])).toEqual(new Map());
    });

    it('replaces the entries a provider holds with those of its last run', async () => {
      const { edgeState } = fixture();
      const at = Timestamp.at(1_700_000_000);
      await edgeState.record(result('cloudflare', 'Cloudflare', { held: ['198.51.100.7/32', '198.51.100.8/32'] }), at);
      await edgeState.record(result('cloudflare', 'Cloudflare', { held: ['198.51.100.8/32', '198.51.100.9/32'] }), at);

      expect([...(await edgeState.holders(['198.51.100.7/32', '198.51.100.8/32', '198.51.100.9/32']))]).toEqual([
        ['198.51.100.8/32', ['cloudflare']],
        ['198.51.100.9/32', ['cloudflare']],
      ]);
    });

    it('keeps the entries known before when a run could not read the list', async () => {
      const { edgeState } = fixture();
      const at = Timestamp.at(1_700_000_000);
      await edgeState.record(result('cloudflare', 'Cloudflare', { held: ['198.51.100.7/32'] }), at);
      await edgeState.record(result('cloudflare', 'Cloudflare', { error: 'down' }), at);

      expect([...(await edgeState.holders(['198.51.100.7/32']))]).toEqual([['198.51.100.7/32', ['cloudflare']]]);
      expect((await edgeState.syncs())[0]?.held).toBeNull();
      expect((await edgeState.syncs())[0]?.succeeded()).toBe(false);
    });

    it('holds more entries than one statement takes', async () => {
      const { edgeState } = fixture();
      const held = Array.from(
        { length: 1200 },
        (_, i) => `198.51.${String(Math.trunc(i / 250))}.${String(i % 250)}/32`,
      );
      await edgeState.record(result('cloudflare', 'Cloudflare', { held }), Timestamp.at(1));

      expect((await edgeState.holders(held)).size).toBe(1200);
      expect((await edgeState.syncs())[0]?.held).toBe(1200);

      await edgeState.record(result('cloudflare', 'Cloudflare', { held: held.slice(600) }), Timestamp.at(2));

      expect((await edgeState.holders(held)).size).toBe(600);
    });

    it('pages through the entries a provider holds, with a search', async () => {
      const { edgeState } = fixture();
      const at = Timestamp.at(1_700_000_000);
      await edgeState.record(
        result('cloudflare', 'Cloudflare', {
          held: ['198.51.100.9/32', '198.51.100.7/32', '198.51.100.8/32', '2001:db8::/48'],
        }),
        at,
      );
      await edgeState.record(result('aws', 'AWS WAF', { held: ['198.51.100.7/32'] }), at);

      expect(await edgeState.entries('cloudflare')).toEqual([
        '198.51.100.7/32',
        '198.51.100.8/32',
        '198.51.100.9/32',
        '2001:db8::/48',
      ]);
      expect(await edgeState.countEntries('cloudflare')).toBe(4);
      expect(await edgeState.entries('cloudflare', '', 2, 1)).toEqual(['198.51.100.8/32', '198.51.100.9/32']);
      expect(await edgeState.entries('cloudflare', ' 198.51 ', 2)).toEqual(['198.51.100.7/32', '198.51.100.8/32']);
      expect(await edgeState.countEntries('cloudflare', '198.51')).toBe(3);
      expect(await edgeState.entries('cloudflare', '2001:DB8')).toEqual(['2001:db8::/48']);
      expect(await edgeState.entries('cloudflare', ' 2001:0DB8:0:0:: ')).toEqual(['2001:db8::/48']);
      expect(await edgeState.entries('cloudflare', '%')).toEqual([]);
      expect(await edgeState.countEntries('cloudflare', '_')).toBe(0);
      expect(await edgeState.entries('aws')).toEqual(['198.51.100.7/32']);
      expect(await edgeState.entries('google')).toEqual([]);
      expect(await edgeState.countEntries('google')).toBe(0);
    });

    it('forgets the providers no longer configured', async () => {
      const { edgeState } = fixture();
      const at = Timestamp.at(1_700_000_000);
      await edgeState.record(result('cloudflare', 'Cloudflare', { held: ['198.51.100.7/32'] }), at);
      await edgeState.record(result('aws', 'AWS WAF', { held: ['198.51.100.7/32'] }), at);

      await edgeState.keepOnly(['aws', 'google']);

      expect((await edgeState.syncs()).map((record) => record.name)).toEqual(['aws']);
      expect([...(await edgeState.holders(['198.51.100.7/32']))]).toEqual([['198.51.100.7/32', ['aws']]]);

      await edgeState.keepOnly([]);

      expect(await edgeState.syncs()).toEqual([]);
      expect(await edgeState.holders(['198.51.100.7/32'])).toEqual(new Map());
    });

    it.each(['', 'n'.repeat(65), 'é'.repeat(33)])('refuses a name it cannot keep (%j)', async (name) => {
      const { edgeState } = fixture();

      await expect(edgeState.record(result(name, 'Cloudflare'), Timestamp.at(1))).rejects.toThrow(InvalidArgumentError);
    });

    it('refuses a page size or start that is not an integer', async () => {
      const { edgeState } = fixture();

      await expect(edgeState.entries('cloudflare', '', 1.5)).rejects.toThrow(TypeError);
      await expect(edgeState.entries('cloudflare', '', 10, Number.NaN)).rejects.toThrow(TypeError);
      expect(await edgeState.entries('cloudflare', '', -1, -1)).toEqual([]);
    });
  });
}
