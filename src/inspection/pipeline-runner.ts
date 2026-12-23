import type { Verdict } from './verdict.js';
import type { Visitor } from './visitor.js';

/**
 * What the Firewall and the challenge's check run a visitor through: an
 * InspectionPipeline built by hand, or the ArrangedPipeline, which runs
 * the stages the admin panel arranged.
 */
export interface PipelineRunner {
  /** The verdict of the first stage that decides; Verdict.undecided() when every stage passes. */
  inspect(visitor: Visitor): Promise<Verdict>;

  /** Reset the counts the stages keep for the visitor, after they passed a challenge. */
  reset(visitor: Visitor): Promise<void>;
}
