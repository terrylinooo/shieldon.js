import type { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';

/**
 * Dispatched when a visitor receives any verdict other than allow.
 *
 * Listeners that log it should keep `occurredAt`: a queued listener runs
 * later than the request it records.
 */
export class VisitorBlocked {
  /** The time, in epoch milliseconds: a Date would be mutable on the frozen event. */
  readonly #occurredAt: number;

  constructor(
    readonly visitor: Visitor,
    readonly verdict: Verdict,
    occurredAt: Date,
  ) {
    this.#occurredAt = occurredAt.getTime();
    Object.freeze(this);
  }

  /** When it happened: a new Date on each read, so no listener can change it for the next (PHP DateTimeImmutable). */
  get occurredAt(): Date {
    return new Date(this.#occurredAt);
  }
}
