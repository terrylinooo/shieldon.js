import type { EdgeSyncRecord } from '../edge/edge-sync-record.js';
import type { EdgeSyncResult } from '../edge/edge-sync-result.js';

/**
 * What the edge sync last did, kept for an admin screen and health
 * checks: the last run of each provider (EdgeSyncRecord) and the entries
 * each provider held after it, so a ban can be shown as at the edge or
 * not yet.
 *
 * It is a record, never a source: EdgeSync always reads the provider
 * itself, so a store that lost this state only shows less until the next
 * run.
 */
export interface EdgeStateRepository {
  /**
   * Keep `result` as its provider's last run, at `at`, and, when
   * `result.held` is known, the entries it held after it in place of
   * those recorded before. A run whose list could not be read keeps the
   * entries recorded before: they are the last ones known. A dry run
   * changed nothing and is not recorded.
   *
   * @throws {InvalidArgumentError} (rejects) when the provider's name is empty or longer than EdgeStateValues.MAX_NAME bytes.
   */
  record(result: EdgeSyncResult, at: Date): Promise<void>;

  /** The last run of each provider, by name. */
  syncs(): Promise<EdgeSyncRecord[]>;

  /**
   * Which providers held each of `cidrs` (canonical, EdgeEntry.cidr)
   * after their last run. CIDRs no provider held are left out.
   *
   * @returns Provider names, sorted, keyed by CIDR, the CIDRs sorted.
   */
  holders(cidrs: readonly string[]): Promise<Map<string, string[]>>;

  /**
   * The entries the provider `name` held after its last run, sorted by
   * CIDR as text (byte order, so IPv4 and IPv6 interleave: a fixed order
   * that pages stably, not a numeric one), `limit` of them from `offset`,
   * for an admin screen that pages through them. `search` keeps those
   * whose CIDR contains it (case is ignored; a whole address is first
   * written the canonical way, so 2001:0db8::1 finds 2001:db8::1/128);
   * one with a character no CIDR has matches none.
   *
   * @returns Canonical CIDRs.
   */
  entries(name: string, search?: string, limit?: number, offset?: number): Promise<string[]>;

  /** How many entries entries() has for `name` and `search` in all. */
  countEntries(name: string, search?: string): Promise<number>;

  /** Forget every provider but `names`, such as one taken out of the configuration. */
  keepOnly(names: readonly string[]): Promise<void>;
}
