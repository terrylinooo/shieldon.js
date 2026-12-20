import type { OrderFinding } from '../pipeline/order-finding.js';
import { OrderJudge } from '../pipeline/order-judge.js';
import type { PipelineLayout } from '../pipeline/pipeline-layout.js';
import { PipelineRefusedError } from '../pipeline/pipeline-refused.js';
import type { UpdateSettings } from './update-settings.js';

/**
 * An administrator puts the stages of the pipeline in another order or
 * switches some on or off (a Rule components page).
 *
 * The new layout is judged first (OrderJudge): an order with an error is
 * refused and nothing is stored. Otherwise only what differs from the
 * configuration is stored, through UpdateSettings (PipelineLayout.
 * toSettings(): the order when it moved, the stages switched on or off
 * against the configuration), so every server reads it from the next
 * request on and the configuration still decides everything else.
 */
export class ArrangePipeline {
  constructor(
    private readonly settings: UpdateSettings,
    private readonly judge: OrderJudge = new OrderJudge(),
  ) {
    Object.freeze(this);
  }

  /**
   * @param order Every stage id, once, in the new order.
   * @param disabled The ids of the stages to switch off.
   * @param temporaryBans Whether temporary bans are on (for OrderProblem.StoredRulesOff).
   * @returns The layout now in force, and the judge's warnings.
   * @throws {PipelineRefusedError} (rejects) when the judge finds an error.
   * @throws {InvalidArgumentError} (rejects) when the order does not name every stage once, or a setting cannot be stored.
   */
  async run(
    current: PipelineLayout,
    order: readonly unknown[],
    disabled: readonly unknown[],
    temporaryBans = false,
  ): Promise<[PipelineLayout, OrderFinding[]]> {
    const next = current.rearranged(order, disabled);
    const findings = this.judge.judge(next, temporaryBans);

    if (findings.some((finding) => finding.isError())) {
      throw new PipelineRefusedError(findings);
    }

    const settings = next.toSettings();
    await this.settings.run(settings.values, settings.forget);

    return [next, findings];
  }
}
