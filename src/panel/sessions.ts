import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TLSSocket } from 'node:tls';
import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { SessionStore } from './session-store.js';
import { safeEqual, sha256Hex } from '../support/crypto.js';

/** A session id: 32 random bytes, base64url. */
const ID = /^[A-Za-z0-9_-]{43}$/;

/** 40 characters, as Laravel's CSRF token. */
const CSRF_BYTES = 30;

const ID_BYTES = 32;

/**
 * Seconds a session that did not change goes without being written back:
 * a request that only reads costs no write, and two requests at once do
 * not overwrite each other's changes with what they read. Its expiry
 * moves on at most this late.
 */
export const TOUCH_SECONDS = 60;

function random(bytes: number): string {
  return randomBytes(bytes).toString('base64url');
}

/** The value of one cookie of a request, or null. */
function cookie(req: IncomingMessage, name: string): string | null {
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const at = pair.indexOf('=');

    if (at !== -1 && pair.slice(0, at).trim() === name) {
      return pair.slice(at + 1).trim();
    }
  }

  return null;
}

/** An object of JSON, or an empty one. */
function object(json: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json);

    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function stateOf(accountId: number | null, data: Record<string, unknown>, csrf: string): string {
  return JSON.stringify([accountId, data, csrf]);
}

/** The key of the session's data that holds the fingerprint of its sign-in's password hash. */
const FINGERPRINT = 'fingerprint';

/** The key of the session's data that holds when the password or a code was last given (sudo mode). */
const CONFIRMED = 'confirmed';

/** The key of the session's data that holds a sign-in waiting for its second factor. */
const CHALLENGE = 'challenge';

/** A sign-in whose password was right, waiting for its code. */
export interface Challenge {
  accountId: number;
  /** The fingerprint of the account's password hash when the password was given. */
  fingerprint: string;
  /** Unix seconds when the password was given. */
  at: number;
}

/**
 * One request's session: who is signed in, the CSRF token and the rest
 * of its state. Sessions reads it at the start of the request and writes
 * it back at the end, when it changed or is due a touch.
 */
export class PanelSession {
  /** Whether the cookie must be sent: a new session, or a new id. */
  sendCookie: boolean;

  /** The key the store held the session under when it was read, if its id changed since. */
  replacedKey: string | null = null;

  /**
   * @param stored The session as the store held it when it was read (its
   *   state as Sessions writes it, and when it was last written); null for a new one.
   */
  constructor(
    public id: string,
    public csrfToken: string,
    public accountId: number | null,
    public data: Record<string, unknown>,
    isNew: boolean,
    readonly stored: { state: string; lastSeenAt: number } | null = null,
  ) {
    this.sendCookie = isNew;
  }

  /**
   * Sign `accountId` in on a new id and with a new CSRF token (as
   * Laravel's `Session::regenerate()`), keeping the fingerprint of its
   * password hash (Accounts.fingerprint()): the session ends once the
   * password changes. Signing in counts as giving the password (sudo
   * mode, from `now`), and ends a sign-in that waited for its code.
   */
  signIn(accountId: number, fingerprint: string, now: number): void {
    this.regenerate();
    this.regenerateCsrf();
    this.accountId = accountId;
    this.data = { ...this.without(CHALLENGE), [FINGERPRINT]: fingerprint, [CONFIRMED]: now };
  }

  /** Whether `fingerprint` is the one of the session's sign-in, compared in constant time. */
  matchesFingerprint(fingerprint: string): boolean {
    const kept = this.data[FINGERPRINT];

    return typeof kept === 'string' && safeEqual(fingerprint, kept);
  }

  /** Sign the account out of this session: it is a guest's again. */
  signOut(): void {
    this.accountId = null;
    this.data = this.without(FINGERPRINT, CONFIRMED);
  }

  /** Sign out (PHP `PanelAuth::logout()`): a guest's session on a new id, with a new CSRF token. */
  logout(): void {
    this.signOut();
    this.forgetChallenge();
    this.regenerate();
    this.regenerateCsrf();
  }

  /**
   * The password or a code was given again at `now` (sudo mode). The id
   * stays, as in PHP: who is signed in does not change, and a request
   * still on its way with the cookie is not turned into a guest's.
   */
  confirm(now: number): void {
    this.data = { ...this.data, [CONFIRMED]: now };
  }

  /** When the password or a code was last given; null when never. */
  confirmedAt(): number | null {
    const confirmed = this.data[CONFIRMED];

    return Number.isSafeInteger(confirmed) ? (confirmed as number) : null;
  }

  /** The password of `accountId` was right at `now`: a code comes next. On a new id, with a new CSRF token. */
  challenge(accountId: number, fingerprint: string, now: number): void {
    this.regenerate();
    this.regenerateCsrf();
    this.data = { ...this.data, [CHALLENGE]: { accountId, fingerprint, at: now } satisfies Challenge };
  }

  /** The sign-in waiting for its code, if any. */
  challenged(): Challenge | null {
    const value = this.data[CHALLENGE];
    const challenge = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof Challenge, unknown>>;
    const { accountId, fingerprint, at } = challenge;

    return Number.isSafeInteger(accountId) && typeof fingerprint === 'string' && Number.isSafeInteger(at)
      ? { accountId: accountId as number, fingerprint, at: at as number }
      : null;
  }

  forgetChallenge(): void {
    this.data = this.without(CHALLENGE);
  }

  /** The session's account, data and CSRF token, to tell whether they changed. */
  state(): string {
    return stateOf(this.accountId, this.data, this.csrfToken);
  }

  /** Whether `token` is this session's CSRF token, compared in constant time. */
  checkCsrf(token: string | null | undefined): boolean {
    return typeof token === 'string' && safeEqual(this.csrfToken, token);
  }

  /**
   * Give the session a new id (signing in, signing out): an id an attacker
   * planted or saw before is worth nothing afterwards.
   */
  regenerate(): void {
    this.replacedKey ??= sha256Hex(this.id);
    this.id = random(ID_BYTES);
    this.sendCookie = true;
  }

  /** A new CSRF token (signing in, signing out): a token an attacker planted or saw before is worth nothing afterwards. */
  regenerateCsrf(): void {
    this.csrfToken = random(CSRF_BYTES);
  }

  private without(...keys: string[]): Record<string, unknown> {
    return Object.fromEntries(Object.entries(this.data).filter(([key]) => !keys.includes(key)));
  }
}

/** How Sessions keeps the panel's sessions. */
export interface SessionsOptions {
  store: SessionStore;
  clock: Clock;
  cookieName: string;
  /** The cookie's Path: the panel's path. */
  path: string;
  /** Minutes a session lasts without a request. */
  lifetimeMinutes: number;
  /** Whether the cookie is Secure; by default when the request came over TLS. */
  secureCookie: boolean | null;
}

/**
 * The panel's sessions: kept server side in a SessionStore, under the
 * SHA-256 of a random id the HttpOnly cookie holds. A request without a
 * valid cookie gets a new session, with a CSRF token of its own.
 *
 * @internal Not exported from the package root.
 */
export class Sessions {
  constructor(private readonly options: SessionsOptions) {}

  async start(req: IncomingMessage): Promise<PanelSession> {
    const id = cookie(req, this.options.cookieName);
    const stored = id !== null && ID.test(id) ? await this.options.store.read(sha256Hex(id), this.now()) : null;

    if (id === null || stored === null) {
      return new PanelSession(random(ID_BYTES), random(CSRF_BYTES), null, {}, true);
    }

    const { csrf, ...data } = object(stored.data);

    if (typeof csrf !== 'string') {
      return new PanelSession(random(ID_BYTES), random(CSRF_BYTES), null, {}, true);
    }

    return new PanelSession(id, csrf, stored.accountId, data, false, {
      state: stateOf(stored.accountId, data, csrf),
      lastSeenAt: stored.lastSeenAt,
    });
  }

  /**
   * Write the session back, and send its cookie when it is new or has a
   * new id. A session that did not change is written again only once
   * TOUCH_SECONDS passed since it last was, to move its expiry on.
   */
  async save(session: PanelSession, req: IncomingMessage, res: ServerResponse): Promise<void> {
    const now = this.now();
    const key = sha256Hex(session.id);

    if (session.replacedKey !== null) {
      await this.options.store.destroy(session.replacedKey);
      session.replacedKey = null;
    }

    const unchanged =
      session.stored !== null &&
      !session.sendCookie &&
      session.stored.state === session.state() &&
      now - session.stored.lastSeenAt < TOUCH_SECONDS;

    if (!unchanged) {
      await this.options.store.write(
        {
          key,
          accountId: session.accountId,
          data: JSON.stringify({ ...session.data, csrf: session.csrfToken }),
          lastSeenAt: now,
        },
        now + this.options.lifetimeMinutes * 60,
      );
    }

    if (session.sendCookie) {
      const secure = this.options.secureCookie ?? (req.socket as Partial<TLSSocket>).encrypted === true;
      const attributes = [`Path=${this.options.path}`, 'HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])];

      res.appendHeader('Set-Cookie', `${this.options.cookieName}=${session.id}; ${attributes.join('; ')}`);
      session.sendCookie = false;
    }
  }

  /** End every other session of the session's account (a new password): the store's, whichever process wrote them. */
  async endOthers(session: PanelSession): Promise<void> {
    if (session.accountId !== null) {
      await this.options.store.destroyForAccount(session.accountId, sha256Hex(session.id));
    }
  }

  private now(): number {
    return Timestamp.of(this.options.clock.now());
  }
}
