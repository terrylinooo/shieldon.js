/**
 * Dispatched when an administrator starts the filter counts of an address
 * over (ResetCounters).
 */
export class CountersReset {
  constructor(readonly ip: string) {
    Object.freeze(this);
  }
}
