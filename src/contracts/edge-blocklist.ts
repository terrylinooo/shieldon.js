import type { EdgeEntry } from '../edge/edge-entry.js';
import type { EdgeSet } from '../edge/edge-set.js';

/**
 * An edge firewall's list of blocked addresses (a Cloudflare IP list, an
 * AWS WAF IP set, ...), which Shieldon owns: EdgeSync makes it hold the
 * site's bans and nothing else, so give it a list of its own.
 *
 * A driver only reads and changes the list. What goes on it, the safety
 * exclusions, the cap and the batching are EdgeSync's. provider(),
 * batchSize() and normalize() are pure; read() and apply() do I/O.
 */
export interface EdgeBlocklist {
  /** The service, for messages: "Cloudflare". */
  provider(): string;

  /** The most entries one apply() call may add and remove together, at least one. */
  batchSize(): number;

  /**
   * `entry` as the provider stores it, or null when it cannot hold it (a
   * range wider than the provider allows). Entries that come out the
   * same are merged; the result is checked against the safety exclusions
   * again, so a driver that widens an address to a range never blocks a
   * protected address with it.
   */
  normalize(entry: EdgeEntry): EdgeEntry | null;

  /**
   * Everything the list holds now. An item that comes out as an entry
   * already read goes to EdgeSet.duplicates() by its id, so it can be
   * removed.
   *
   * @throws {EdgeSyncFailedError} (rejects)
   */
  read(): Promise<EdgeSet>;

  /**
   * Add `add`, remove `remove` (entries of `current`) and the items of
   * `current.duplicates()`, at most batchSize() together, and resolve to
   * the set after the change (EdgeSet.with(), which drops the
   * duplicates). EdgeSync sends duplicates in batches of their own.
   *
   * @throws {EdgeSyncFailedError} (rejects)
   */
  apply(current: EdgeSet, add: readonly EdgeEntry[], remove: readonly EdgeEntry[]): Promise<EdgeSet>;
}
