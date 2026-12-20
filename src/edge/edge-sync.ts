import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import { entriesOf } from '../support/entries.js';
import { isPhpIntKey } from '../support/php.js';
import type { DesiredBlocklist } from './desired-blocklist.js';
import type { DesiredSet } from './desired-set.js';
import type { EdgeEntry } from './edge-entry.js';
import { EdgeLog } from './edge-log.js';
import { EdgeSet } from './edge-set.js';
import { EdgeSyncResult } from './edge-sync-result.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

function chunks<T>(items: readonly T[], size: number): T[][] {
  const chunked: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    chunked.push(items.slice(i, i + size));
  }

  return chunked;
}

/**
 * Makes each edge firewall's list hold the site's permanent bans, and
 * nothing else: reconciliation, not a stream of changes.
 *
 * Each run works out what a provider should hold (DesiredBlocklist),
 * reads what it holds, and applies the difference in batches, removals
 * first so a full list has room (duplicate items the provider holds for
 * one entry, then entries that should not be there). Whatever went wrong
 * last time (a failed batch, an outage, a ban lifted or expired
 * meanwhile, an entry added or deleted by hand at the provider) is
 * therefore put right by the next run. Run it from a scheduled job, and
 * after bans if you want them at the edge sooner; one run at a time per
 * list. Providers are synced one after another, in their order.
 *
 * run() never rejects: every failure is in its provider's result, and
 * stops that provider for this run only. It is not meant for the request
 * path, which an edge outage then never reaches.
 */
export class EdgeSync {
  private readonly edges: ReadonlyMap<string, EdgeBlocklist>;

  /**
   * @param edges Keyed by a name of your choice, such as "cloudflare"
   *   (EdgeProviders.fromSettings() gives them): a Map, or a plain object.
   * @throws {InvalidEdgeSettingError} when a name is empty or a number.
   */
  constructor(
    private readonly desired: DesiredBlocklist,
    edges: ReadonlyMap<string, EdgeBlocklist> | Readonly<Record<string, EdgeBlocklist>>,
  ) {
    const keyed = new Map<string, EdgeBlocklist>();

    for (const [name, edge] of entriesOf(edges)) {
      // PHP keys an array by the integer for a name such as "123".
      if (isPhpIntKey(name) || name === '') {
        throw new InvalidEdgeSettingError("An edge provider's name must not be empty or a number.");
      }

      keyed.set(name, edge);
    }

    this.edges = keyed;
    Object.freeze(this);
  }

  names(): string[] {
    return [...this.edges.keys()];
  }

  /**
   * Sync every provider; with `dryRun`, only work out and report the
   * difference, changing nothing.
   *
   * @returns The results keyed by the provider's name, in their order.
   */
  async run(dryRun = false): Promise<Map<string, EdgeSyncResult>> {
    const results = new Map<string, EdgeSyncResult>();

    for (const [name, edge] of this.edges) {
      results.set(name, await this.sync(name, edge, dryRun));
    }

    return results;
  }

  private async sync(name: string, edge: EdgeBlocklist, dryRun: boolean): Promise<EdgeSyncResult> {
    let provider = 'unknown';
    let desired: DesiredSet;
    let current: EdgeSet;

    try {
      provider = edge.provider();
      desired = await this.desired.for(edge);
      current = await edge.read();
    } catch (error) {
      return new EdgeSyncResult(name, provider, dryRun, { error: EdgeLog.describe(error) });
    }

    const wanted = new EdgeSet(desired.entries);
    const toAdd = desired.entries.filter((entry) => !current.has(entry));
    const toRemove = current.entries().filter((entry) => !wanted.has(entry));
    const unchanged = current.count() - toRemove.length;
    const duplicates = current.duplicates();

    const result = (added: number, removed: number, held: EdgeSet, error: string | null = null): EdgeSyncResult =>
      new EdgeSyncResult(name, provider, dryRun, {
        toAdd,
        toRemove,
        added,
        removed,
        unchanged,
        excluded: desired.excluded,
        overCap: desired.overCap,
        duplicates: duplicates.length,
        error,
        held: held.entries().map((entry: EdgeEntry) => entry.cidr),
      });

    if (dryRun) {
      return result(0, 0, current);
    }

    let added = 0;
    let removed = 0;

    try {
      // A batch size below one (or not a number) is taken as one.
      const batch = Math.max(1, Math.floor(edge.batchSize()) || 1);

      for (const chunk of chunks(duplicates, batch)) {
        current = await edge.apply(current.withDuplicates(chunk), [], []);
        removed += chunk.length;
      }

      for (const chunk of chunks(toRemove, batch)) {
        current = await edge.apply(current, [], chunk);
        removed += chunk.length;
      }

      for (const chunk of chunks(toAdd, batch)) {
        current = await edge.apply(current, chunk, []);
        added += chunk.length;
      }
    } catch (error) {
      return result(added, removed, current, EdgeLog.describe(error));
    }

    return result(added, removed, current);
  }
}
