import type { EdgeStateRepository } from '../contracts/edge-state-repository.js';
import { EdgeSyncRecord } from '../edge/edge-sync-record.js';
import type { EdgeSyncResult } from '../edge/edge-sync-result.js';
import { assertInt, byteOrder } from '../support/php.js';
import { EdgeStateValues } from './edge-state-values.js';

/**
 * An EdgeStateRepository that lives in the current process. Meant for
 * tests and for a sync whose state nothing else reads.
 */
export class InMemoryEdgeStateRepository implements EdgeStateRepository {
  private syncsByName = new Map<string, EdgeSyncRecord>();

  /** CIDRs held, by provider name. */
  private held = new Map<string, Set<string>>();

  record(result: EdgeSyncResult, at: Date): Promise<void> {
    try {
      const name = EdgeStateValues.assertName(result.name);

      if (result.dryRun) {
        return Promise.resolve();
      }

      const record = EdgeSyncRecord.fromResult(result, at);
      // Read back as a store would: the exclusions sorted by key.
      this.syncsByName.set(
        name,
        new EdgeSyncRecord(record.name, record.provider, record.syncedAt, {
          added: record.added,
          removed: record.removed,
          unchanged: record.unchanged,
          duplicates: record.duplicates,
          excluded: EdgeStateValues.decodeExcluded(EdgeStateValues.encodeExcluded(record.excluded)),
          overCap: record.overCap,
          error: record.error,
          held: record.held,
        }),
      );

      if (result.held !== null) {
        this.held.set(name, new Set(result.held));
      }

      return Promise.resolve();
    } catch (error) {
      return Promise.reject(error as Error);
    }
  }

  syncs(): Promise<EdgeSyncRecord[]> {
    return Promise.resolve(
      [...this.syncsByName.entries()].sort(([a], [b]) => byteOrder(a, b)).map(([, record]) => record),
    );
  }

  holders(cidrs: readonly string[]): Promise<Map<string, string[]>> {
    const holders = new Map<string, string[]>();

    for (const cidr of new Set(cidrs)) {
      for (const [name, held] of this.held) {
        if (held.has(cidr)) {
          holders.set(cidr, [...(holders.get(cidr) ?? []), name]);
        }
      }
    }

    return Promise.resolve(EdgeStateValues.sorted(holders));
  }

  entries(name: string, search = '', limit = 100, offset = 0): Promise<string[]> {
    try {
      assertInt(limit, 'limit');
      assertInt(offset, 'offset');
    } catch (error) {
      return Promise.reject(error as Error);
    }

    const start = Math.max(0, offset);

    return Promise.resolve(this.matching(name, search).slice(start, start + Math.max(0, limit)));
  }

  countEntries(name: string, search = ''): Promise<number> {
    return Promise.resolve(this.matching(name, search).length);
  }

  keepOnly(names: readonly string[]): Promise<void> {
    const keep = new Set(names);

    for (const name of [...this.syncsByName.keys(), ...this.held.keys()]) {
      if (!keep.has(name)) {
        this.syncsByName.delete(name);
        this.held.delete(name);
      }
    }

    return Promise.resolve();
  }

  private matching(name: string, search: string): string[] {
    const needle = EdgeStateValues.search(search);

    if (needle === null) {
      return [];
    }

    return [...(this.held.get(name) ?? [])].filter((cidr) => needle === '' || cidr.includes(needle)).sort(byteOrder);
  }
}
