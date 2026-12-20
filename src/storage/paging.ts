import { InvalidArgumentError } from '../errors.js';
import { assertInt } from '../support/php.js';

/**
 * Bounds for the limit and offset of list methods.
 *
 * Public API for store implementations (Shieldon's own and third-party
 * ones), covered by semantic versioning.
 */
export class Paging {
  static readonly MAX_LIMIT = 1000;

  /**
   * @throws {InvalidArgumentError} when the limit is not between 1 and
   *   MAX_LIMIT or the offset is negative.
   */
  static assert(limit: number, offset: number): void {
    assertInt(limit, 'limit');
    assertInt(offset, 'offset');

    if (limit < 1 || limit > Paging.MAX_LIMIT) {
      throw new InvalidArgumentError(
        `The limit must be between 1 and ${String(Paging.MAX_LIMIT)}, ${String(limit)} given.`,
      );
    }

    if (offset < 0) {
      throw new InvalidArgumentError(`The offset cannot be negative, ${String(offset)} given.`);
    }
  }
}
