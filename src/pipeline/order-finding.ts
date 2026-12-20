import { FindingSeverity } from '../enums/finding-severity.js';
import { orderProblemSeverity, type OrderProblem } from '../enums/order-problem.js';

/**
 * One thing the order judge found: the problem, the stage it is about
 * and, when another stage causes it, that one.
 */
export class OrderFinding {
  constructor(
    readonly problem: OrderProblem,
    readonly stage: string | null = null,
    readonly other: string | null = null,
  ) {
    Object.freeze(this);
  }

  severity(): FindingSeverity {
    return orderProblemSeverity(this.problem);
  }

  isError(): boolean {
    return this.severity() === FindingSeverity.Error;
  }
}
