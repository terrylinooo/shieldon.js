import type { Verdict } from './verdict.js';
import type { Visitor } from './visitor.js';

/**
 * One step of the inspection pipeline: a rule or a filter.
 *
 * A stage that does I/O (DNS, the counter store, the rule repository)
 * returns a Promise; one that decides in memory returns the verdict
 * directly. InspectionPipeline awaits either.
 */
export interface Stage {
  /**
   * Return a verdict to stop the pipeline, or null to hand the visitor
   * to the next stage.
   */
  inspect(visitor: Visitor): Verdict | null | Promise<Verdict | null>;
}
