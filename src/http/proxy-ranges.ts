import type { TrustedEdge } from '../enums/trusted-edge.js';

/** The optional parts of ProxyRanges (PHP named arguments). */
export interface ProxyRangesOptions {
  /** Whether they come from a refreshed file rather than the ones Shieldon ships. */
  refreshed?: boolean;
  /** Why a refreshed file was not used, when there is one that could not be read. */
  problem?: string | null;
  /** When an administrator last changed the ranges by hand, as a date; null when they are the provider's list as it was taken. */
  edited?: string | null;
}

/**
 * The address ranges an edge network connects to the site from, as
 * EdgeRanges loaded them.
 */
export class ProxyRanges {
  readonly ranges: readonly string[];
  readonly refreshed: boolean;
  readonly problem: string | null;
  readonly edited: string | null;

  /**
   * @param ranges Canonical CIDR ranges.
   * @param updated When the provider published them, as a date ("2026-12-11").
   * @param source Where they were taken from: a URL.
   */
  constructor(
    readonly edge: TrustedEdge,
    ranges: readonly string[],
    readonly updated: string,
    readonly source: string,
    options: ProxyRangesOptions = {},
  ) {
    this.ranges = Object.freeze([...ranges]);
    this.refreshed = options.refreshed ?? false;
    this.problem = options.problem ?? null;
    this.edited = options.edited ?? null;
    Object.freeze(this);
  }
}
