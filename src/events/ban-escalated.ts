import type { Reason } from '../enums/reason.js';
import type { Visitor } from '../inspection/visitor.js';

/**
 * Dispatched when a temporarily banned visitor kept sending requests and
 * their ban became permanent (2.x notified on this "failed attempts in a
 * row" event). The address stays banned until an administrator lifts it.
 */
export class BanEscalated {
  /** The time, in epoch milliseconds: a Date would be mutable on the frozen event. */
  readonly #occurredAt: number;

  /**
   * @param reason Why the visitor was banned in the first place.
   * @param attempts The quick attempts that made the ban permanent.
   */
  constructor(
    readonly visitor: Visitor,
    readonly reason: Reason,
    readonly attempts: number,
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
