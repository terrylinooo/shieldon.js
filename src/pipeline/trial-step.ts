import type { TrialOutcome } from '../enums/trial-outcome.js';
import type { Verdict } from '../inspection/verdict.js';

/**
 * What one stage did in a dry run of the pipeline.
 */
export class TrialStep {
  constructor(
    readonly stage: string,
    readonly outcome: TrialOutcome,
    readonly verdict: Verdict | null = null,
  ) {
    Object.freeze(this);
  }
}
