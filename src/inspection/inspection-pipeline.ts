import { isResettable } from './resettable.js';
import type { Stage } from './stage.js';
import { Verdict } from './verdict.js';
import type { Visitor } from './visitor.js';

/**
 * Runs stages in order until one returns a verdict.
 *
 * A visitor that passes every stage is allowed, undecided
 * (Verdict.undecided()): no stage said so. Each stage is awaited before
 * the next runs, so the stages keep the PHP order.
 */
export class InspectionPipeline {
  private readonly stages: readonly Stage[];

  constructor(stages: Iterable<Stage> = []) {
    this.stages = Object.freeze([...stages]);
    Object.freeze(this);
  }

  /**
   * A stage that returns null (or, from plain JavaScript, undefined)
   * passes the visitor on to the next stage.
   *
   * @throws {TypeError} when a stage returns something other than a
   *   Verdict or null, as PHP's `?Verdict` return type does.
   */
  async inspect(visitor: Visitor): Promise<Verdict> {
    for (const stage of this.stages) {
      const verdict: unknown = await stage.inspect(visitor);

      if (verdict instanceof Verdict) {
        return verdict;
      }

      if (verdict !== null && verdict !== undefined) {
        throw new TypeError(`${stage.constructor.name}.inspect() must return a Verdict or null.`);
      }
    }

    return Verdict.undecided();
  }

  /**
   * Reset the counts every Resettable stage keeps for the visitor, after
   * they passed a challenge. Other stages are left as they are.
   */
  async reset(visitor: Visitor): Promise<void> {
    for (const stage of this.stages) {
      if (isResettable(stage)) {
        await stage.reset(visitor);
      }
    }
  }
}
