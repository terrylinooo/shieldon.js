import type { Clock } from '../contracts/clock.js';
import type { EdgeStateRepository } from '../contracts/edge-state-repository.js';
import type { EventDispatcherInterface } from '../contracts/event-dispatcher.js';
import type { EdgeSync } from '../edge/edge-sync.js';
import { EdgeSyncResult } from '../edge/edge-sync-result.js';
import { EdgeSynced } from '../events/edge-synced.js';
import { entriesOf } from '../support/entries.js';

/** What SyncEdge takes besides the sync, the state store and the clock. */
export interface SyncEdgeOptions {
  events?: EventDispatcherInterface | null;
  /** Providers whose settings could not be built: a safe message (EdgeLog.describe()), keyed by name. */
  unbuilt?: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
  /** The service of an unbuilt provider ("Cloudflare"), keyed by name; the name stands in for it otherwise. */
  services?: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
}

/**
 * Push the permanent bans to the edge firewalls (EdgeSync) and keep what
 * each run did in an EdgeStateRepository, for the admin panel and health
 * checks. A dry run changes nothing and records nothing.
 *
 * It never rejects for a provider: a provider that failed, or whose
 * settings could not be built (`unbuilt`), has a result with its error.
 * Only a failure of the state store itself rejects, after every provider
 * has run.
 */
export class SyncEdge {
  private readonly events: EventDispatcherInterface | null;

  private readonly unbuilt: ReadonlyMap<string, string>;

  private readonly services: ReadonlyMap<string, string>;

  constructor(
    private readonly sync: EdgeSync,
    private readonly state: EdgeStateRepository,
    private readonly clock: Clock,
    options: SyncEdgeOptions = {},
  ) {
    this.events = options.events ?? null;
    this.unbuilt = new Map(entriesOf(options.unbuilt ?? {}));
    this.services = new Map(entriesOf(options.services ?? {}));
    Object.freeze(this);
  }

  /**
   * @returns The results keyed by the provider's name, the unbuilt ones first.
   */
  async run(dryRun = false): Promise<Map<string, EdgeSyncResult>> {
    const results = new Map<string, EdgeSyncResult>();

    for (const [name, error] of this.unbuilt) {
      results.set(name, new EdgeSyncResult(name, this.services.get(name) ?? name, dryRun, { error }));
    }

    for (const [name, result] of await this.sync.run(dryRun)) {
      // PHP's array union keeps the unbuilt provider's result.
      if (!results.has(name)) {
        results.set(name, result);
      }
    }

    if (!dryRun) {
      const now = this.clock.now();

      for (const result of results.values()) {
        await this.state.record(result, now);
      }

      await this.state.keepOnly([...results.keys()]);
    }

    await this.events?.dispatch(new EdgeSynced(results, dryRun));

    return results;
  }
}
