import { Timestamp } from '../clock/timestamp.js';
import type { EdgeSyncResult } from './edge-sync-result.js';

/** What an EdgeSyncRecord holds besides the provider's names and the time. */
export interface EdgeSyncRecordOptions {
  added?: number;
  removed?: number;
  unchanged?: number;
  duplicates?: number;
  /**
   * Bans left out, by EdgeExclusion value. Any name, as PHP's
   * `array<string, int>`: a record read back from a store holds what was
   * stored, which another version may have written.
   */
  excluded?: Readonly<Record<string, number>>;
  overCap?: number;
  /** Safe to show (EdgeLog.describe()); null when the run succeeded. */
  error?: string | null;
  /** Entries the provider holds after the run, or null when its list could not be read. */
  held?: number | null;
}

/**
 * The last sync of one edge provider, as an EdgeStateRepository keeps it
 * for an admin screen or a health check: when it ran, what it changed and
 * whether it failed. The difference itself is not kept.
 */
export class EdgeSyncRecord {
  readonly syncedAt: Date;

  readonly added: number;

  readonly removed: number;

  readonly unchanged: number;

  readonly duplicates: number;

  /** Bans left out, by name (an EdgeExclusion value, or whatever the store holds). */
  readonly excluded: Readonly<Record<string, number>>;

  readonly overCap: number;

  readonly error: string | null;

  readonly held: number | null;

  /**
   * @param name The provider's name in EdgeSync ("cloudflare").
   * @param provider The service ("Cloudflare").
   */
  constructor(
    readonly name: string,
    readonly provider: string,
    syncedAt: Date,
    options: EdgeSyncRecordOptions = {},
  ) {
    this.syncedAt = Timestamp.truncate(syncedAt);
    this.added = options.added ?? 0;
    this.removed = options.removed ?? 0;
    this.unchanged = options.unchanged ?? 0;
    this.duplicates = options.duplicates ?? 0;
    this.excluded = Object.freeze({ ...(options.excluded ?? {}) });
    this.overCap = options.overCap ?? 0;
    this.error = options.error ?? null;
    this.held = options.held ?? null;
    Object.freeze(this);
  }

  static fromResult(result: EdgeSyncResult, at: Date): EdgeSyncRecord {
    return new EdgeSyncRecord(result.name, result.provider, at, {
      added: result.added,
      removed: result.removed,
      unchanged: result.unchanged,
      duplicates: result.duplicates,
      excluded: result.excluded,
      overCap: result.overCap,
      error: result.error,
      held: result.held === null ? null : result.held.length,
    });
  }

  succeeded(): boolean {
    return this.error === null;
  }
}
