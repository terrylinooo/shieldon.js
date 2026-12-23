import { InvalidArgumentError } from '../errors.js';
import type { SessionStore, StoredSession } from './session-store.js';

/** How an InMemorySessionStore is bounded. */
export interface InMemorySessionStoreOptions {
  /**
   * The most guest sessions it holds (10000 by default): past it, the
   * guests' sessions written longest ago go first, so a flood of requests
   * without a cookie cannot grow the process's memory without bound.
   * Signed-in sessions are never dropped for room: only a right password
   * makes one.
   */
  maxGuests?: number;
}

/**
 * A SessionStore in this process's memory: sessions end when the process
 * does, and are not shared between processes. Expired sessions are
 * dropped as new ones are written, and the oldest guest sessions past
 * `maxGuests`.
 */
export class InMemorySessionStore implements SessionStore {
  /** By key, in the order they were last written: the soonest to expire first. */
  private readonly sessions = new Map<string, { session: StoredSession; expiresAt: number }>();

  private guests = 0;

  private readonly maxGuests: number;

  /**
   * @throws {InvalidArgumentError} when `maxGuests` is not a whole number of at least 1.
   */
  constructor(options: InMemorySessionStoreOptions = {}) {
    this.maxGuests = options.maxGuests ?? 10_000;

    if (!Number.isSafeInteger(this.maxGuests) || this.maxGuests < 1) {
      throw new InvalidArgumentError('maxGuests must be a whole number of at least 1.');
    }
  }

  read(key: string, now: number): Promise<StoredSession | null> {
    const entry = this.sessions.get(key);

    return Promise.resolve(entry === undefined || entry.expiresAt <= now ? null : { ...entry.session });
  }

  write(session: StoredSession, expiresAt: number): Promise<void> {
    this.remove(session.key);
    this.sessions.set(session.key, { session: { ...session }, expiresAt });
    this.guests += session.accountId === null ? 1 : 0;

    // Every session lasts as long, so the first ones written expire first.
    for (const [key, entry] of this.sessions) {
      if (entry.expiresAt > session.lastSeenAt) {
        break;
      }

      this.remove(key);
    }

    // The oldest guests, past the bound.
    for (const [key, entry] of this.sessions) {
      if (this.guests <= this.maxGuests) {
        break;
      }

      if (entry.session.accountId === null) {
        this.remove(key);
      }
    }

    return Promise.resolve();
  }

  destroy(key: string): Promise<void> {
    this.remove(key);

    return Promise.resolve();
  }

  destroyForAccount(accountId: number, exceptKey: string | null = null): Promise<void> {
    for (const [key, { session }] of this.sessions) {
      if (session.accountId === accountId && key !== exceptKey) {
        this.remove(key);
      }
    }

    return Promise.resolve();
  }

  /** How many sessions it holds, expired ones not dropped yet included. */
  get size(): number {
    return this.sessions.size;
  }

  private remove(key: string): void {
    const entry = this.sessions.get(key);

    if (entry !== undefined) {
      this.sessions.delete(key);
      this.guests -= entry.session.accountId === null ? 1 : 0;
    }
  }
}
