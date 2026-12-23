import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { InMemorySessionStore } from '../../src/panel/in-memory-session-store.js';
import { PanelSession, Sessions, TOUCH_SECONDS } from '../../src/panel/sessions.js';
import { sha256Hex } from '../../src/support/crypto.js';

const NOW = 1_700_000_000;

function setup(): { sessions: Sessions; store: InMemorySessionStore; res: ServerResponse; append: ReturnType<typeof vi.fn> } {
  const store = new InMemorySessionStore();
  const sessions = new Sessions({
    store,
    clock: new FrozenClock(NOW),
    cookieName: 'sid',
    path: '/shieldon',
    lifetimeMinutes: 30,
    secureCookie: false,
  });
  const append = vi.fn();

  return { sessions, store, res: { appendHeader: append } as unknown as ServerResponse, append };
}

function request(cookie?: string): IncomingMessage {
  return { headers: cookie === undefined ? {} : { cookie }, socket: {} } as unknown as IncomingMessage;
}

describe('Sessions', () => {
  it('keeps a session under the hash of its id, with its account and data, for the lifetime', async () => {
    const { sessions, store, res } = setup();
    const session = await sessions.start(request());

    session.accountId = 3;
    session.data = { confirmedAt: NOW };
    await sessions.save(session, request(), res);

    expect(await store.read(sha256Hex(session.id), NOW + 1799)).toEqual({
      key: sha256Hex(session.id),
      accountId: 3,
      data: JSON.stringify({ confirmedAt: NOW, csrf: session.csrfToken }),
      lastSeenAt: NOW,
    });
    expect(await store.read(sha256Hex(session.id), NOW + 1800)).toBeNull();

    const again = await sessions.start(request(`sid=${session.id}`));
    expect(again).toMatchObject({ id: session.id, csrfToken: session.csrfToken, accountId: 3, data: { confirmedAt: NOW } });
    expect(again.sendCookie).toBe(false);
  });

  it('checks the CSRF token in constant time, and makes a new one', async () => {
    const { sessions } = setup();
    const session = await sessions.start(request());
    const token = session.csrfToken;

    expect(session.checkCsrf(token)).toBe(true);
    expect(session.checkCsrf(`${token}x`)).toBe(false);
    expect(session.checkCsrf('')).toBe(false);
    expect(session.checkCsrf(null)).toBe(false);
    expect(session.checkCsrf(undefined)).toBe(false);

    session.regenerateCsrf();
    expect(session.csrfToken).not.toBe(token);
    expect(session.checkCsrf(token)).toBe(false);
  });

  it('gives a session a new id: the old one opens nothing, and the cookie goes out again', async () => {
    const { sessions, store, res, append } = setup();
    const session = await sessions.start(request());
    await sessions.save(session, request(), res);
    const old = session.id;

    expect(append).toHaveBeenCalledTimes(1);
    await sessions.save(session, request(), res);
    expect(append).toHaveBeenCalledTimes(1);

    session.accountId = 1;
    session.regenerate();
    session.regenerate();
    expect(session.id).not.toBe(old);
    expect(session.replacedKey).toBe(sha256Hex(old));
    await sessions.save(session, request(), res);

    expect(await store.read(sha256Hex(old), NOW)).toBeNull();
    expect((await store.read(sha256Hex(session.id), NOW))?.accountId).toBe(1);
    expect(store.size).toBe(1);
    expect(session.replacedKey).toBeNull();
    expect(append).toHaveBeenLastCalledWith('Set-Cookie', `sid=${session.id}; Path=/shieldon; HttpOnly; SameSite=Lax`);
  });

  it('starts a new session when the stored one has no CSRF token', async () => {
    const { sessions, store } = setup();
    const id = 'A'.repeat(43);
    await store.write({ key: sha256Hex(id), accountId: 2, data: '{"other": 1}', lastSeenAt: NOW }, NOW + 60);

    const session = await sessions.start(request(`sid=${id}`));

    expect(session.id).not.toBe(id);
    expect(session.accountId).toBeNull();
    expect(session.sendCookie).toBe(true);
  });

  it('is a plain holder of the state', () => {
    const session = new PanelSession('id', 'token', null, {}, false);

    expect(session.sendCookie).toBe(false);
    expect(session.replacedKey).toBeNull();
  });

  it('writes a session back only when it changed, or once TOUCH_SECONDS passed to move its expiry on', async () => {
    const store = new InMemorySessionStore();
    const clock = new FrozenClock(NOW);
    const sessions = new Sessions({ store, clock, cookieName: 'sid', path: '/shieldon', lifetimeMinutes: 30, secureCookie: false });
    const res = { appendHeader: vi.fn() } as unknown as ServerResponse;
    const write = vi.spyOn(store, 'write');

    const first = await sessions.start(request());
    await sessions.save(first, request(), res);
    expect(write).toHaveBeenCalledTimes(1);

    const cookie = `sid=${first.id}`;
    clock.advance(TOUCH_SECONDS - 1);
    await sessions.save(await sessions.start(request(cookie)), request(), res);
    expect(write).toHaveBeenCalledTimes(1);

    // A change is written at once: the data, the account, the CSRF token.
    for (const change of [
      (session: PanelSession) => {
        session.data['seen'] = 1;
      },
      (session: PanelSession) => {
        session.accountId = 7;
      },
      (session: PanelSession) => {
        session.regenerateCsrf();
      },
    ]) {
      const session = await sessions.start(request(cookie));
      const before = write.mock.calls.length;
      change(session);
      await sessions.save(session, request(), res);
      expect(write).toHaveBeenCalledTimes(before + 1);
    }

    // Unchanged, but due a touch.
    const touched = write.mock.calls.length;
    clock.advance(TOUCH_SECONDS);
    await sessions.save(await sessions.start(request(cookie)), request(), res);
    expect(write).toHaveBeenCalledTimes(touched + 1);
    expect((await store.read(sha256Hex(first.id), NOW))?.lastSeenAt).toBe(NOW + 2 * TOUCH_SECONDS - 1);
  });

  it('signs an account in on a new id and CSRF token with its fingerprint, and out again', async () => {
    const { sessions } = setup();
    const session = await sessions.start(request());
    const id = session.id;
    const token = session.csrfToken;

    session.data = { other: 1 };
    session.signIn(4, 'f'.repeat(64), NOW);
    expect(session.id).not.toBe(id);
    expect(session.csrfToken).not.toBe(token);
    expect(session.accountId).toBe(4);
    expect(session.data).toEqual({ other: 1, fingerprint: 'f'.repeat(64), confirmed: NOW });
    expect(session.matchesFingerprint('f'.repeat(64))).toBe(true);
    expect(session.matchesFingerprint('e'.repeat(64))).toBe(false);
    expect(session.matchesFingerprint('f')).toBe(false);

    session.signOut();
    expect(session.accountId).toBeNull();
    expect(session.data).toEqual({ other: 1 });
    expect(session.matchesFingerprint('f'.repeat(64))).toBe(false);
  });
});
