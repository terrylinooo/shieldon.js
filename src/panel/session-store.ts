/** A panel session as a SessionStore keeps it. */
export interface StoredSession {
  /**
   * The SHA-256 (hex) of the session's id: the cookie's value never
   * reaches the store, so a copy of the store opens no session.
   */
  key: string;
  /** The signed-in account; null for a guest. */
  accountId: number | null;
  /** The rest of the session (the CSRF token, the sign-in's state), as JSON. */
  data: string;
  /** Unix seconds of the last request. */
  lastSeenAt: number;
}

/**
 * Where the admin panel keeps its sessions, server side: the cookie holds
 * only a random id. InMemorySessionStore keeps them in this process,
 * SqlSessionStore in a SQL database (for several processes, or sessions
 * that outlive a restart).
 */
export interface SessionStore {
  /** The session `key` names, unless it expired by `now` (Unix seconds). */
  read(key: string, now: number): Promise<StoredSession | null>;

  /** Store or replace the session, until `expiresAt` (Unix seconds). */
  write(session: StoredSession, expiresAt: number): Promise<void>;

  destroy(key: string): Promise<void>;

  /** End every session of an account, but the one `exceptKey` names. */
  destroyForAccount(accountId: number, exceptKey?: string | null): Promise<void>;
}
