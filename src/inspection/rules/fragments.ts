import { InvalidArgumentError } from '../../errors.js';
import { containsIgnoringCase, trim } from '../../support/php.js';

/**
 * Case-insensitive substring lists shared by the rules.
 *
 * @internal Not exported from the package root.
 */
export class Fragments {
  /**
   * @throws {InvalidArgumentError} when a fragment is not a non-blank string.
   */
  static from(fragments: Iterable<unknown>, what: string): string[] {
    const list: string[] = [];

    for (const fragment of fragments) {
      if (typeof fragment !== 'string' || trim(fragment) === '') {
        throw new InvalidArgumentError(`Every ${what} fragment must be a non-blank string.`);
      }

      list.push(fragment);
    }

    return list;
  }

  /** The first fragment found in `subject`, ASCII letters compared without case, or null. */
  static find(subject: string, fragments: readonly string[]): string | null {
    return fragments.find((fragment) => containsIgnoringCase(subject, fragment)) ?? null;
  }
}
