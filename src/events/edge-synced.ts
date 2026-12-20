import type { EdgeSyncResult } from '../edge/edge-sync-result.js';

/**
 * Dispatched after the bans were pushed to the edge firewalls (SyncEdge),
 * or a dry run worked out what would be pushed.
 */
export class EdgeSynced {
  /**
   * @param results Keyed by the provider's name.
   */
  constructor(
    readonly results: ReadonlyMap<string, EdgeSyncResult>,
    readonly dryRun: boolean,
  ) {
    Object.freeze(this);
  }

  succeeded(): boolean {
    return [...this.results.values()].every((result) => result.succeeded());
  }
}
