import { SystemClock } from '../clock/system-clock.js';
import { Timestamp } from '../clock/timestamp.js';
import type { Cache } from '../contracts/cache.js';
import type { Clock } from '../contracts/clock.js';
import { InvalidArgumentError } from '../errors.js';
import { sha256Hex } from '../support/crypto.js';
import type { SessionStore, StoredSession } from './session-store.js';

const PREFIX = /^[A-Za-z0-9_.]{0,16}$/;

/** What CacheSessionStore is built with besides its cache. */
export interface CacheSessionStoreOptions {
  /** Up to 16 of `[A-Za-z0-9_.]`. Default `shieldon.`. */
  prefix?: string;
  /** Reads the time destroyForAccount() keeps an index until. Default SystemClock. */
  clock?: Clock;
}

/** A session as the cache holds it. */
interface Entry {
  key: string;
  accountId: number | null;
  data: string;
  lastSeenAt: number;
  expiresAt: number;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The entry `value` is, or null for anything else (another program's value, or a damaged one). */
function entryOf(value: unknown): Entry | null {
  if (!isRecord(value)) {
    return null;
  }

  const { key, accountId, data, lastSeenAt, expiresAt } = value;

  return typeof key === 'string' &&
    (accountId === null || Number.isSafeInteger(accountId)) &&
    typeof data === 'string' &&
    Number.isSafeInteger(lastSeenAt) &&
    Number.isSafeInteger(expiresAt)
    ? { key, accountId: accountId as number | null, data, lastSeenAt: lastSeenAt as number, expiresAt: expiresAt as number }
    : null;
}

/**
 * A SessionStore in any Cache: FileCache keeps the sessions in files that
 * outlive a restart, and a cache every process shares (an adapter over
 * Redis or Memcached) lets any of them answer a signed-in request.
 *
 * The cache sees the SHA-256 of a session's id (the store's key), never
 * the id. Each signed-in account also has an index of its sessions, so
 * destroyForAccount() can find them; a cache has no atomic update, so two
 * sign-ins of one account at the same instant may leave one out of the
 * index, and that session then ends on its own (the panel's password
 * fingerprint check still ends it at once after a new password). Cache
 * keys are the prefix and 40 hex digits of a SHA-256, within the 64 bytes
 * every cache accepts.
 */
export class CacheSessionStore implements SessionStore {
  private readonly prefix: string;

  private readonly clock: Clock;

  /**
   * @throws {InvalidArgumentError} when the prefix is longer than 16 or has characters other than [A-Za-z0-9_.].
   */
  constructor(
    private readonly cache: Cache,
    options: CacheSessionStoreOptions = {},
  ) {
    const prefix = options.prefix ?? 'shieldon.';

    if (!PREFIX.test(prefix)) {
      throw new InvalidArgumentError(`The cache key prefix must be up to 16 of [A-Za-z0-9_.], "${prefix}" given.`);
    }

    this.prefix = prefix;
    this.clock = options.clock ?? new SystemClock();
  }

  async read(key: string, now: number): Promise<StoredSession | null> {
    const entry = entryOf(await this.cache.get(this.sessionKey(key)));

    // Checked here as well as by the cache, which may keep an entry a little longer.
    return entry?.key !== key || entry.expiresAt <= now
      ? null
      : { key: entry.key, accountId: entry.accountId, data: entry.data, lastSeenAt: entry.lastSeenAt };
  }

  async write(session: StoredSession, expiresAt: number): Promise<void> {
    const ttl = Math.max(1, expiresAt - session.lastSeenAt);
    const entry: Entry = { ...session, expiresAt };

    await this.cache.set(this.sessionKey(session.key), entry, ttl);

    if (session.accountId !== null) {
      const index = await this.index(session.accountId);
      const kept = Object.fromEntries(
        Object.entries(index).filter(([key, until]) => key !== session.key && until > session.lastSeenAt),
      );
      kept[session.key] = expiresAt;
      const last = Math.max(...Object.values(kept));

      await this.cache.set(this.indexKey(session.accountId), kept, Math.max(1, last - session.lastSeenAt));
    }
  }

  async destroy(key: string): Promise<void> {
    await this.cache.delete(this.sessionKey(key));
  }

  async destroyForAccount(accountId: number, exceptKey: string | null = null): Promise<void> {
    const index = await this.index(accountId);
    const kept: Record<string, number> = {};

    for (const [key, until] of Object.entries(index)) {
      if (key === exceptKey) {
        kept[key] = until;
        continue;
      }

      // An index may name a session that has since changed hands: only the account's own end.
      const entry = entryOf(await this.cache.get(this.sessionKey(key)));

      if (entry?.accountId === accountId) {
        await this.cache.delete(this.sessionKey(key));
      }
    }

    const until = Object.values(kept)[0];

    if (until === undefined) {
      await this.cache.delete(this.indexKey(accountId));
    } else {
      await this.cache.set(this.indexKey(accountId), kept, Math.max(1, until - Timestamp.of(this.clock.now())));
    }
  }

  /** The sessions an account's index names, with when each expires. */
  private async index(accountId: number): Promise<Record<string, number>> {
    const stored = await this.cache.get(this.indexKey(accountId));

    return isRecord(stored)
      ? Object.fromEntries(
          Object.entries(stored).filter((pair): pair is [string, number] => Number.isSafeInteger(pair[1])),
        )
      : {};
  }

  private sessionKey(key: string): string {
    return `${this.prefix}ps.${sha256Hex(key).slice(0, 40)}`;
  }

  private indexKey(accountId: number): string {
    return `${this.prefix}pa.${sha256Hex(String(accountId)).slice(0, 40)}`;
  }
}
