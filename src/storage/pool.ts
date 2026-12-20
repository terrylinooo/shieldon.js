import { sha256Hex } from '../support/crypto.js';
import { entriesOf } from '../support/entries.js';

/**
 * The pool arithmetic of CounterStore.touch() for stores that keep a pool
 * as one map of members in the order they joined, mapped to when they
 * were last seen (Unix seconds).
 *
 * Members are kept as SHA-256 hashes of the ids given, so the session ids
 * of a session limit never reach the cache, as SqlCounterStore never
 * writes them to its database.
 *
 * Public API for store implementations (Shieldon's own and third-party
 * ones), covered by semantic versioning.
 */
export class Pool {
  /**
   * Drop members idle longer than `ttl`, mark `member` (by its hash) as
   * seen at `now`, and return the updated pool with `member`'s 1-based
   * position.
   *
   * Entries that are not timestamps (a corrupt cache entry) are dropped.
   */
  static touch(
    members: ReadonlyMap<string, unknown> | Readonly<Record<string, unknown>>,
    member: string,
    now: number,
    ttl: number,
  ): [Map<string, number>, number] {
    const hashed = sha256Hex(member);
    const kept = new Map<string, number>();
    let position = 0;
    let found = 0;

    for (const [id, seen] of entriesOf(members)) {
      if (!Number.isSafeInteger(seen) || now - (seen as number) > ttl) {
        continue;
      }

      kept.set(id, seen as number);
      position++;

      if (id === hashed) {
        found = position;
      }
    }

    // Updating an existing key keeps its place, so order stays by arrival.
    kept.set(hashed, now);

    return [kept, found > 0 ? found : position + 1];
  }
}
