/**
 * What running a stage costs on each request it sees, from cheapest to
 * dearest. The order judge (OrderJudge) and the panel's dry run
 * (PipelineTrial) read it.
 */
export const StageCost = {
  /**
   * Reads the request only, in memory, and keeps nothing: no store, no
   * network. Such a stage has no side effect, so a dry run may run it.
   */
  Memory: 'memory',
  /** One lookup in the database per request (RuleListRule). */
  Database: 'database',
  /** Writes to the counter store per request (the filters). */
  Counters: 'counters',
  /** May make DNS lookups, which can wait for the resolver's timeout. */
  Dns: 'dns',
} as const;

export type StageCost = (typeof StageCost)[keyof typeof StageCost];

/**
 * How dear it is next to the others: a stage with a higher rank placed
 * before a cheaper one that could have decided first costs for nothing
 * (PHP `StageCost::rank()`).
 */
export function stageCostRank(cost: StageCost): number {
  switch (cost) {
    case StageCost.Memory:
      return 0;
    case StageCost.Database:
      return 1;
    case StageCost.Counters:
      return 2;
    case StageCost.Dns:
      return 3;
  }
}
