import type { EdgeExclusionCounts } from './desired-set.js';
import type { EdgeEntry } from './edge-entry.js';

/** What an EdgeSyncResult holds besides the provider's names and the run's kind. */
export interface EdgeSyncResultOptions {
  toAdd?: readonly EdgeEntry[];
  toRemove?: readonly EdgeEntry[];
  added?: number;
  removed?: number;
  /** Entries the provider held already and keeps. */
  unchanged?: number;
  /** Bans left out, by EdgeExclusion value. */
  excluded?: EdgeExclusionCounts;
  /** Bans past the cap, not examined: at most this many were left out for the cap. */
  overCap?: number;
  /** Items the provider held twice for one entry. */
  duplicates?: number;
  error?: string | null;
  /** The canonical CIDRs (EdgeEntry.cidr) the provider holds after the run, or null when unknown. */
  held?: readonly string[] | null;
}

/**
 * How one provider's sync went, or would go in a dry run.
 *
 * `toAdd` and `toRemove` are the difference found between what the
 * provider should hold and what it held, and `duplicates` the items it
 * held twice for one entry, which are removed too; `added` and `removed`
 * (duplicates included) count what was applied, in batches, before any
 * failure. `error` is safe to log and to show (EdgeLog.describe()); a
 * provider that failed is left as the applied batches made it, and the
 * next run carries on from there.
 *
 * Once the cap is reached the older bans are not examined, so `excluded`
 * counts only the bans examined, and `overCap` is an upper bound: some of
 * those bans would have been left out anyway (reserved, allowed, ...).
 *
 * `held` is what the provider holds after the run as far as the sync
 * knows: what it read, with the batches that went through applied (a dry
 * run applies none). It is null when the list could not be read.
 */
export class EdgeSyncResult {
  readonly toAdd: readonly EdgeEntry[];

  readonly toRemove: readonly EdgeEntry[];

  readonly added: number;

  readonly removed: number;

  readonly unchanged: number;

  readonly excluded: EdgeExclusionCounts;

  readonly overCap: number;

  readonly duplicates: number;

  readonly error: string | null;

  readonly held: readonly string[] | null;

  /**
   * @param name The provider's name in EdgeSync ("cloudflare").
   * @param provider The service ("Cloudflare").
   */
  constructor(
    readonly name: string,
    readonly provider: string,
    readonly dryRun: boolean,
    options: EdgeSyncResultOptions = {},
  ) {
    this.toAdd = Object.freeze([...(options.toAdd ?? [])]);
    this.toRemove = Object.freeze([...(options.toRemove ?? [])]);
    this.added = options.added ?? 0;
    this.removed = options.removed ?? 0;
    this.unchanged = options.unchanged ?? 0;
    this.excluded = Object.freeze({ ...(options.excluded ?? {}) });
    this.overCap = options.overCap ?? 0;
    this.duplicates = options.duplicates ?? 0;
    this.error = options.error ?? null;
    this.held = options.held === undefined || options.held === null ? null : Object.freeze([...options.held]);
    Object.freeze(this);
  }

  succeeded(): boolean {
    return this.error === null;
  }

  /**
   * One line for a log or a console: "cloudflare (Cloudflare): 2 added,
   * 1 removed, 40 unchanged; 2 duplicate items; left out: 1 reserved;
   * at most 3 over the cap".
   */
  summary(): string {
    let counts = this.dryRun
      ? `dry run, would add ${String(this.toAdd.length)} and remove ${String(this.toRemove.length)}, ${String(this.unchanged)} unchanged`
      : `${String(this.added)} added, ${String(this.removed)} removed, ${String(this.unchanged)} unchanged`;

    if (this.duplicates > 0) {
      counts += `; ${String(this.duplicates)} duplicate items`;
    }

    const excluded = Object.entries(this.excluded);

    if (excluded.length > 0) {
      counts += `; left out: ${excluded.map(([why, count]) => `${String(count)} ${why}`).join(', ')}`;
    }

    if (this.overCap > 0) {
      counts += `; at most ${String(this.overCap)} over the cap`;
    }

    if (this.error !== null) {
      counts += `; failed: ${this.error}`;
    }

    return `${this.name} (${this.provider}): ${counts}`;
  }
}
