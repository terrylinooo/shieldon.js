import { InvalidArgumentError } from '../errors.js';
import type { OrderFinding } from './order-finding.js';

/**
 * An order of the pipeline the order judge refuses: it holds at least one
 * error. `findings` has every finding, the warnings too.
 */
export class PipelineRefusedError extends InvalidArgumentError {
  readonly findings: readonly OrderFinding[];

  constructor(findings: Iterable<OrderFinding>) {
    const all = Object.freeze([...findings]);
    const problems = all
      .filter((finding) => finding.isError())
      .map((finding) => finding.problem + (finding.stage === null ? '' : ` (${finding.stage})`));

    super(`This order of the pipeline is refused: ${problems.join(', ')}.`);
    this.findings = all;
  }
}
