import type { EdgeExclusion } from '../enums/edge-exclusion.js';
import type { EdgeEntry } from './edge-entry.js';

/** Bans left out, counted by why, in the order first met. */
export type EdgeExclusionCounts = Readonly<Partial<Record<EdgeExclusion, number>>>;

/**
 * What one edge firewall should hold, as DesiredBlocklist worked it out.
 */
export class DesiredSet {
  readonly entries: readonly EdgeEntry[];

  readonly excluded: EdgeExclusionCounts;

  /**
   * @param entries Most recent bans first, as the provider stores them, at most the cap.
   * @param excluded Bans left out, counted by EdgeExclusion value; once the cap is reached, of the bans examined only.
   * @param overCap The oldest bans, past the cap and not examined: an upper bound of those left out for the cap, as some would have been excluded anyway.
   */
  constructor(
    entries: readonly EdgeEntry[],
    excluded: EdgeExclusionCounts = {},
    readonly overCap = 0,
  ) {
    this.entries = Object.freeze([...entries]);
    this.excluded = Object.freeze({ ...excluded });
    Object.freeze(this);
  }
}
