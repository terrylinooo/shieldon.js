/**
 * Dispatched after a clean-up (PruneExpired).
 */
export class ExpiredPruned {
  /**
   * @param rules Expired rules deleted.
   * @param logs Log entries deleted for being older than the retention.
   */
  constructor(
    readonly rules: number,
    readonly logs: number,
  ) {
    Object.freeze(this);
  }
}
