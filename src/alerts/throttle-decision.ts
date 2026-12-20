import type { Suppressed } from './suppressed.js';

/**
 * What AlertThrottle.hit() allows: whether to send this alert, and the
 * summary of earlier windows to send first, if one is due.
 */
export class ThrottleDecision {
  constructor(
    readonly send: boolean,
    readonly summary: Suppressed | null = null,
  ) {
    Object.freeze(this);
  }
}
