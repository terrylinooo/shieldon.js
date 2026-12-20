import type { Stage } from './stage.js';
import { StageDescription } from './stage-description.js';

/**
 * A stage class that says what it is, so the panel's Rule components page
 * can show it with a name and an explanation, and the order judge
 * (OrderJudge) can check where it stands. Optional: a plain Stage still
 * runs and shows, under its class name, but the judge knows nothing
 * about it. A class name is a weak id in JavaScript: another class may
 * carry the same one (the layout then refuses the pair), and a minifier
 * changes it, so the stored order and switches lose the stage. A stage
 * meant for production should describe itself.
 *
 * describe() is static on purpose: the page describes a stage that is
 * switched off without building it, so a stage that is off never runs
 * its constructor, and a stage whose options are broken cannot break the
 * page. The id is how the stored order and the switch remember the
 * stage, so keep it once released: a new id is a new stage, placed where
 * the configuration puts it and switched on.
 *
 * What the description promises is relied on:
 *
 * - verdicts: every action inspect() can return. The judge reads them
 *   (a stage that can allow is held to coming before the filters and
 *   after the stored rules), so leaving one out hides a problem.
 * - cost: StageCost.Memory promises that inspect() reads the request
 *   only and has no side effect (no store, no counter, no network),
 *   because the panel's dry run then runs it on a made-up request. Say
 *   Database, Counters or Dns for anything else; the dry run skips it.
 * - translations: Shieldon's own stages are translated in the panel's
 *   language files; a stage of an app's or a package's gives its name
 *   and description in other languages here, by locale ("zh_TW"), and
 *   the page falls back to name and description.
 *
 *     class CountryRule implements Stage {
 *       static describe(): StageDescription {
 *         return new StageDescription({
 *           id: 'country',
 *           name: 'Countries',
 *           description: 'Denies requests from the countries listed in the configuration.',
 *           kind: StageKind.Rule,
 *           verdicts: [Action.Deny],
 *           cost: StageCost.Memory,
 *         });
 *       }
 *
 *       inspect(visitor: Visitor): Verdict | null { ... }
 *     }
 *
 * PHP's `DescribedStage` is an interface with a static method; TypeScript
 * puts static members on the class, so this is the type of the class.
 */
export interface DescribedStage {
  readonly prototype: Stage;
  describe(): StageDescription;
}

/** The class of a stage, when it describes itself (PHP `instanceof DescribedStage`), or null. */
export function describedStageOf(stage: Stage): DescribedStage | null {
  const constructor = (stage as { constructor?: Partial<DescribedStage> }).constructor;

  return typeof constructor?.describe === 'function' ? (constructor as DescribedStage) : null;
}

/** What a stage says it is, or what is known of a plain Stage: its class name (StageDescription.forClass()). */
export function describeStage(stage: Stage): StageDescription {
  return describedStageOf(stage)?.describe() ?? StageDescription.forClass(classNameOf(stage));
}

/** The class name of a stage, or "Stage" for an anonymous one. */
function classNameOf(stage: object): string {
  const name = (stage as { constructor?: { name?: string } }).constructor?.name;

  return name === undefined || name === '' ? 'Stage' : name;
}
