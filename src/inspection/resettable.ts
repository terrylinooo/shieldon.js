import type { Visitor } from './visitor.js';

/**
 * A stage that keeps counts per visitor and can start them over.
 *
 * When a visitor proves to be a person (they pass a challenge), the
 * pipeline resets every such stage for them, so the counts that tripped
 * the challenge do not trip it again on the next request. Counting goes
 * on afterwards: a client that keeps over a limit is challenged again.
 */
export interface Resettable {
  /** Forget what this stage counted for the visitor in its current windows. */
  reset(visitor: Visitor): void | Promise<void>;
}

/** Whether a stage is Resettable: it has a reset() method (PHP `instanceof Resettable`). */
export function isResettable(stage: object): stage is Resettable {
  return typeof (stage as Partial<Resettable>).reset === 'function';
}
