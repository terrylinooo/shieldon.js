import { InvalidArgumentError } from '../errors.js';
import { IpAddress } from '../net/ip-address.js';
import { asciiLower, byteLength, byteOrder, isPhpArray, isPhpIntKey, phpValues, trim } from '../support/php.js';

/** The deepest arrays and objects nest in stored exclusions (PHP json_decode() depth 4). */
const MAX_DEPTH = 4;

/** How deeply arrays and objects nest in a decoded value: 0 for a scalar. */
function depthOf(value: unknown): number {
  return isPhpArray(value) ? 1 + Math.max(0, ...phpValues(value).map(depthOf)) : 0;
}

/**
 * Checks and encodings the EdgeStateRepository implementations share, so
 * every store keeps the same values.
 *
 * @internal Not exported from the package root.
 */
export class EdgeStateValues {
  /** The longest provider name kept, in bytes. */
  static readonly MAX_NAME = 64;

  /** Rows read or written per statement. */
  static readonly CHUNK = 500;

  /**
   * @throws {InvalidArgumentError} when `name` is empty or longer than MAX_NAME bytes.
   */
  static assertName(name: string): string {
    if (name === '' || byteLength(name) > EdgeStateValues.MAX_NAME) {
      throw new InvalidArgumentError(
        `An edge provider's name must be 1 to ${String(EdgeStateValues.MAX_NAME)} bytes long to be recorded.`,
      );
    }

    return name;
  }

  /**
   * `search` as entries() compares it: lower case and trimmed, a whole
   * address in its canonical form, or null when it holds a character no
   * canonical CIDR has (so it matches nothing; LIKE wildcards never get
   * through).
   */
  static search(search: string): string | null {
    const lowered = asciiLower(trim(search));
    const canonical = IpAddress.canonical(lowered) ?? lowered;

    return /^[0-9a-f:./]*$/.test(canonical) ? canonical : null;
  }

  /** The exclusion counts as JSON, sorted by key. */
  static encodeExcluded(excluded: Readonly<Record<string, number>>): string {
    const pairs = Object.entries(excluded)
      .sort(([a], [b]) => byteOrder(a, b))
      .map(([why, count]) => `${JSON.stringify(why)}:${JSON.stringify(count)}`);

    return `{${pairs.join(',')}}`;
  }

  /** The exclusion counts stored as JSON: whole counts by name, anything else left out. */
  static decodeExcluded(json: string): Record<string, number> {
    let decoded: unknown;

    try {
      decoded = JSON.parse(json);
    } catch {
      return {};
    }

    const excluded: Record<string, number> = {};

    // A JSON array has integer keys, which PHP leaves out as it does "0".
    if (depthOf(decoded) > MAX_DEPTH || !isPhpArray(decoded) || Array.isArray(decoded)) {
      return excluded;
    }

    for (const [why, count] of Object.entries(decoded)) {
      if (!isPhpIntKey(why) && typeof count === 'number' && Number.isSafeInteger(count)) {
        excluded[why] = count;
      }
    }

    return excluded;
  }

  /**
   * What to delete from and add to `stored` to make it `held`.
   *
   * @returns [to delete, to insert]
   */
  static diff(stored: readonly string[], held: readonly string[]): [string[], string[]] {
    const storedSet = new Set(stored);
    const heldSet = new Set(held);

    return [[...storedSet].filter((cidr) => !heldSet.has(cidr)), [...heldSet].filter((cidr) => !storedSet.has(cidr))];
  }

  /** `holders` with each list sorted and the CIDRs sorted, byte by byte. */
  static sorted(holders: ReadonlyMap<string, readonly string[]>): Map<string, string[]> {
    return new Map(
      [...holders.entries()]
        .sort(([a], [b]) => byteOrder(a, b))
        .map(([cidr, names]) => [cidr, [...names].sort(byteOrder)]),
    );
  }
}
