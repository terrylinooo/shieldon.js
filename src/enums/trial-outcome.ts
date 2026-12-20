/**
 * What happened to one stage in a dry run of the pipeline (PipelineTrial).
 */
export const TrialOutcome = {
  /** Switched off: it does not run. */
  Off: 'off',
  /**
   * Not run: it counts, stores or looks something up (its cost is not
   * StageCost.Memory), or says nothing of its cost, so a dry run must
   * not run it. On a real request it might decide here.
   */
  Skipped: 'skipped',
  /** Run, and handed the request on. */
  Passed: 'passed',
  /** Run, and gave the verdict. */
  Decided: 'decided',
  /** After the stage that decided: never reached. */
  NotReached: 'not_reached',
} as const;

export type TrialOutcome = (typeof TrialOutcome)[keyof typeof TrialOutcome];
