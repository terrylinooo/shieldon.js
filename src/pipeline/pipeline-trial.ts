import { StageCost } from '../enums/stage-cost.js';
import { TrialOutcome } from '../enums/trial-outcome.js';
import { runStage } from '../inspection/inspection-pipeline.js';
import type { Stage } from '../inspection/stage.js';
import { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import type { PipelineEntry } from './pipeline-entry.js';
import type { PipelineLayout } from './pipeline-layout.js';
import { TrialStep } from './trial-step.js';

/** The outcome of a dry run. */
export interface TrialResult {
  /** The step of every stage, in order. */
  steps: TrialStep[];
  /** The verdict; undecided when every stage passed. */
  verdict: Verdict;
  /** The stage that gave the verdict, or null when every stage passed. */
  stage: string | null;
  /** The stages skipped before the verdict. */
  skipped: string[];
}

/**
 * A dry run of the pipeline for a sample request, for the Components
 * page's tester: which stage would decide, and why.
 *
 * Only the stages checked in memory run (StageCost.Memory: the IP, user
 * agent and header rules, the components built in the panel, and an
 * app's stage that says so), since they read the request alone and keep
 * nothing. Every other stage is skipped rather than run: it would count
 * the sample as a request, store a ban, or look up DNS. The result says
 * which were skipped before the decision, as a real request could have
 * been decided there.
 */
export class PipelineTrial {
  /**
   * @param build Builds the stage of an entry that may run (PipelineCatalog.build(), so the trial runs the stages the firewall would).
   */
  constructor(private readonly build: (entry: PipelineEntry) => Stage | Promise<Stage>) {
    Object.freeze(this);
  }

  /**
   * The step of every stage in order, the verdict, the stage that gave
   * it (null when every stage passed), and the stages skipped before it.
   * A stage that returns a promise (a honeypot on a trap file) is awaited.
   */
  async run(layout: PipelineLayout, visitor: Visitor): Promise<TrialResult> {
    const steps: TrialStep[] = [];
    let verdict: Verdict | null = null;
    let decidedBy: string | null = null;
    const skipped: string[] = [];

    for (const entry of layout.entries) {
      const id = entry.id();

      if (verdict !== null) {
        steps.push(new TrialStep(id, entry.enabled ? TrialOutcome.NotReached : TrialOutcome.Off));

        continue;
      }

      if (!entry.enabled) {
        steps.push(new TrialStep(id, TrialOutcome.Off));

        continue;
      }

      if (entry.stage.cost !== StageCost.Memory) {
        steps.push(new TrialStep(id, TrialOutcome.Skipped));
        skipped.push(id);

        continue;
      }

      verdict = await runStage(await this.build(entry), visitor);

      if (verdict === null) {
        steps.push(new TrialStep(id, TrialOutcome.Passed));
      } else {
        steps.push(new TrialStep(id, TrialOutcome.Decided, verdict));
        decidedBy = id;
      }
    }

    return { steps, verdict: verdict ?? Verdict.undecided(), stage: decidedBy, skipped };
  }
}
