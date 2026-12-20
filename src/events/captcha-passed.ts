import type { Visitor } from '../inspection/visitor.js';

/** Dispatched when a visitor solves a challenge's CAPTCHA. */
export class CaptchaPassed {
  /**
   * @param visitor The visitor who solved it.
   * @param banLifted Whether a temporary ban of the visitor was deleted.
   */
  constructor(
    readonly visitor: Visitor,
    readonly banLifted: boolean,
  ) {
    Object.freeze(this);
  }
}
