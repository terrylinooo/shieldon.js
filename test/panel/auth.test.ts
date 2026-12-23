/*
 * Signing in, sudo mode and the account's own changes, past what the
 * contract's cases cover: the session ids and tokens, the audit trail,
 * the checks of Panel.handle() in their order, and the failures.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Totp } from '../../src/auth/totp.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { RouteThrottle, WindowCounter } from '../../src/panel/throttle.js';
import { Role } from '../../src/enums/role.js';
import { LogicError } from '../../src/errors.js';
import { signedIn, type PanelContext, type PanelHandler } from '../../src/panel/context.js';
import { InMemoryTwoFactorPolicyStore } from '../../src/panel/in-memory-two-factor-policy-store.js';
import { operation, type Operation } from '../../src/panel/operations.js';
import type { Panel } from '../../src/panel/panel.js';
import { json } from '../../src/panel/replies.js';
import { checkStrings } from '../../src/panel/input.js';
import { Client, type Answer } from './replay.js';
import { loadSeed, recorded, seconds, type SeededPanel } from './seed.js';
import { closeServers, seededPanel, servePanel } from './support.js';

afterEach(async () => {
  await closeServers();
});

const UA = 'ShieldonContract/1.0';

function body(answer: Answer): Record<string, unknown> {
  return JSON.parse(answer.text) as Record<string, unknown>;
}

async function client(panel: Panel): Promise<Client> {
  const browser = new Client(await servePanel(panel), UA);
  await browser.send({ method: 'GET', path: '/api/auth/session' });

  return browser;
}

/** A browser signed in as a seed account, through the API. */
async function signedInAs(seeded: SeededPanel, username: string): Promise<Client> {
  const browser = await client(seeded.panel);
  const user = seeded.seed.users.find((item) => item.username === username);
  const login = await browser.send({ method: 'POST', path: '/api/auth/login' }, { username, password: user?.password });

  if (body(login)['state'] === 'two_factor') {
    const now = seconds(seeded.seed.now);
    await browser.send({ method: 'POST', path: '/api/auth/two-factor' }, { code: Totp.code(user?.two_factor?.secret ?? '', now) });
  }

  return browser;
}

const POST = (path: string): { method: string; path: string } => ({ method: 'POST', path });

describe('signing in', () => {
  it('gives the session a new id and CSRF token at the password, and again at the code', async () => {
    const seeded = await loadSeed();
    const browser = await client(seeded.panel);
    const guest = browser.cookie;
    const guestToken = browser.csrf;

    const login = await browser.send(POST('/api/auth/login'), { username: 'ada', password: 'ada sample passphrase (fake)' });
    const challenged = browser.cookie;
    expect(challenged).not.toBe(guest);
    expect(body(login)['csrf_token']).toEqual(expect.any(String));
    expect(browser.csrf).not.toBe(guestToken);
    const challengedToken = browser.csrf;

    const code = Totp.code('KNUGSZLMMRXW4U3FMVSEMYLLMUYDAMBR', seconds(seeded.seed.now));
    const signed = await browser.send(POST('/api/auth/two-factor'), { code });
    expect(body(signed)['state']).toBe('signed_in');
    expect(browser.cookie).not.toBe(challenged);
    expect(browser.csrf).not.toBe(challengedToken);
    // A token planted or seen before the sign-in is refused after it.
    const planted = await browser.send({ method: 'POST', path: '/api/auth/confirm', headers: { 'x-csrf-token': guestToken ?? '' }, csrf: false }, {
      password: 'ada sample passphrase (fake)',
    });
    expect(planted.status).toBe(419);
    // The old ids open nothing.
    expect(await seeded.sessions.read(guest ?? '', seconds(seeded.seed.now))).toBeNull();

    // The same code twice: the step is used up.
    const again = await client(seeded.panel);
    await again.send(POST('/api/auth/login'), { username: 'ada', password: 'ada sample passphrase (fake)' });
    expect((await again.send(POST('/api/auth/two-factor'), { code })).status).toBe(422);
  });

  it('tells the audit trail every sign-in, failure and sign-out, with the address and User-Agent, never a secret', async () => {
    const seeded = await loadSeed();
    const browser = await client(seeded.panel);
    const password = 'ada sample passphrase (fake)';

    await browser.send(POST('/api/auth/login'), { username: 'ada', password: 'wrong wrong wrong' });
    await browser.send(POST('/api/auth/login'), { username: 'ada', password });
    await browser.send(POST('/api/auth/two-factor'), { code: '000000' });
    await browser.send(POST('/api/auth/two-factor'), { code: 'aaaaa-bbbb2' });
    await browser.send(POST('/api/auth/confirm'), { code: 'ccccc-dddd3' });
    await browser.send(POST('/api/auth/confirm'), { password: 'wrong wrong wrong' });
    await browser.send(POST('/api/auth/logout'));

    expect((await recorded(seeded)).map(({ id, event, actor, target, after, ip, userAgent }) => [id, event, actor.name, target, after, ip, userAgent])).toEqual([
      [28, 'session.login_failed', 'guest', 'ada', null, '127.0.0.1', UA],
      [29, 'session.two_factor_failed', 'ada', 'ada', null, '127.0.0.1', UA],
      [30, 'session.login', 'ada', 'ada', { two_factor: true, with: 'recovery_code', codes_left: 9 }, '127.0.0.1', UA],
      [31, 'session.confirm', 'ada', 'ada', { with: 'recovery_code', codes_left: 8 }, '127.0.0.1', UA],
      [32, 'session.confirm_failed', 'ada', 'ada', { with: 'password' }, '127.0.0.1', UA],
      [33, 'session.logout', 'ada', null, null, '127.0.0.1', UA],
    ]);
    expect(JSON.stringify((await recorded(seeded)))).not.toMatch(/wrong|passphrase|aaaaa|ccccc|000000/);
    expect((await recorded(seeded)).at(-1)).toMatchObject({ id: 33, resource: 'session', userAgent: UA, createdAt: seconds(seeded.seed.now) });
  });

  it('keeps the audit log in memory by default, and says an Owner is missing', async () => {
    const { panel, accounts } = await seededPanel();
    const browser = await client(panel);
    const ok = await browser.send(POST('/api/auth/login'), { username: 'vera', password: 'vera sample passphrase (fake)' });

    expect(body(ok)).toMatchObject({ state: 'signed_in', setup_required: false });

    // Without an Owner, a guest is told to create one.
    const ada = await accounts.findByUsername('ada');
    (accounts as unknown as { rows: Map<number, unknown> }).rows.delete(ada?.id ?? 0);
    const guest = await client(panel);
    expect(body(await guest.send({ method: 'GET', path: '/api/auth/session' }))).toMatchObject({ setup_required: true });
  });

  it('refuses inputs that are not strings or too long, and a body that is no JSON object', async () => {
    const seeded = await loadSeed();
    const browser = await client(seeded.panel);

    expect(body(await browser.send(POST('/api/auth/login'), { username: 5, password: 'x'.repeat(257) }))).toEqual({
      message: 'The username field must be a string. (and 1 more error)',
      errors: {
        username: ['The username field must be a string.'],
        password: ['The password field must not be greater than 256 characters.'],
      },
    });

    for (const raw of ['not json', '[1]', 'null']) {
      const answer = await browser.send(POST('/api/auth/login'), undefined, { type: 'application/json', bytes: Buffer.from(raw) });
      expect(answer.status, raw).toBe(422);
      expect(Object.keys(body(answer)['errors'] as object), raw).toEqual(['username', 'password']);
    }

    // Another type than JSON is no input at all.
    const form = await browser.send(POST('/api/auth/login'), undefined, {
      type: 'application/x-www-form-urlencoded',
      bytes: Buffer.from('username=vera'),
    });
    expect(form.status).toBe(422);

    const huge = await browser.send(POST('/api/auth/login'), undefined, {
      type: 'application/json',
      bytes: Buffer.alloc(1024 * 1024 + 1, 0x20),
    });
    expect(huge.status).toBe(413);
    expect(body(huge)).toEqual({ message: 'The request body is too large.' });
  });

  it('forgets a sign-in waiting for its code once the password changes', async () => {
    const seeded = await loadSeed();
    const browser = await client(seeded.panel);
    await browser.send(POST('/api/auth/login'), { username: 'ada', password: 'ada sample passphrase (fake)' });
    await seeded.panel.accounts.setPassword((await seeded.accounts.find(1)) ?? (null as never), 'another sample passphrase');

    const code = Totp.code('KNUGSZLMMRXW4U3FMVSEMYLLMUYDAMBR', seconds(seeded.seed.now));
    expect(body(await browser.send(POST('/api/auth/two-factor'), { code }))).toMatchObject({ reason: 'expired' });
    expect(body(await browser.send({ method: 'GET', path: '/api/auth/session' }))).toMatchObject({ state: 'guest' });
  });
});

describe('sudo mode', () => {
  it('confirms on the same session id and token, as PHP, for 15 minutes', async () => {
    const seeded = await loadSeed();
    const browser = await signedInAs(seeded, 'vera');
    const before = browser.cookie;
    const token = browser.csrf;

    seeded.clock.advance(16 * 60);
    expect((await browser.send(POST('/api/account/two-factor'))).status).toBe(423);
    expect(body(await browser.send(POST('/api/auth/confirm'), { password: 'vera sample passphrase (fake)' }))).toEqual({ confirmed: true });
    expect(browser.cookie).toBe(before);
    expect(browser.csrf).toBe(token);
    const begun = await browser.send(POST('/api/account/two-factor'));
    expect(begun.status).toBe(200);
    // The secret is in no cache.
    expect(begun.headers.get('cache-control')).toBe('no-cache, private');
  });

  it('takes no code from an account without a second factor in force, or one sealed under another key', async () => {
    const seeded = await loadSeed();

    for (const username of ['vera', 'otto']) {
      const browser = await signedInAs(seeded, username);
      expect((await browser.send(POST('/api/auth/confirm'), { code: '123456' })).status, username).toBe(422);
    }

    const ada = await signedInAs(seeded, 'ada');
    await seeded.accounts.setTwoFactor(1, { secret: 'v1.sealed-elsewhere' }, 0);
    const code = Totp.code('KNUGSZLMMRXW4U3FMVSEMYLLMUYDAMBR', seconds(seeded.seed.now) + 30);
    expect((await ada.send(POST('/api/auth/confirm'), { code })).status).toBe(422);
  });

  it('counts the route limit by address: the 21st confirmation in a minute is refused', async () => {
    const seeded = await loadSeed();
    const browser = await signedInAs(seeded, 'vera');
    const confirm = (): Promise<Answer> => browser.send(POST('/api/auth/confirm'), { password: 'vera sample passphrase (fake)' });

    for (let i = 1; i <= 20; i++) {
      const answer = await confirm();
      expect(answer.status).toBe(200);
      expect(answer.headers.get('x-ratelimit-remaining')).toBe(String(20 - i));
    }

    const refused = await confirm();
    expect(refused.status).toBe(429);
    expect(body(refused)).toEqual({ message: 'Too Many Attempts.' });
    expect(refused.headers.get('x-ratelimit-limit')).toBe('20');
    expect(refused.headers.get('x-ratelimit-remaining')).toBe('0');
    expect(refused.headers.get('retry-after')).toBe('60');

    seeded.clock.advance(60);
    expect((await confirm()).status).toBe(200);
  });

  it('lets no more than the limit through when the requests come at once', async () => {
    const clock = new FrozenClock(1_700_000_040);
    const throttle = new RouteThrottle(new WindowCounter(new InMemoryCounterStore(clock), clock));
    const limit = { limit: 20, minutes: 1, bucket: 'confirm' };
    const counts = await Promise.all(Array.from({ length: 30 }, () => throttle.count(limit, '192.0.2.1')));

    expect(counts.filter((count) => !count.refused)).toHaveLength(20);
    expect(counts.filter((count) => count.refused).map((count) => count.headers['Retry-After'])).toEqual(Array(10).fill('60'));
  });
});

describe('the account', () => {
  it('ends the other sessions of a new password, and keeps this one on a new id and token', async () => {
    const seeded = await loadSeed();
    const browser = await signedInAs(seeded, 'vera');
    const other = await signedInAs(seeded, 'vera');
    const token = browser.csrf;
    const password = 'vera sample passphrase (fake)';

    const changed = await browser.send(
      { method: 'PUT', path: '/api/account/password' },
      { current_password: password, password: 'a new sample passphrase', password_confirmation: 'a new sample passphrase' },
    );
    expect(changed.status).toBe(200);
    expect(browser.csrf).not.toBe(token);
    expect(seeded.sessions.size).toBe(1);
    expect(body(await other.send({ method: 'GET', path: '/api/auth/session' }))).toMatchObject({ state: 'guest' });
    expect(body(await browser.send({ method: 'GET', path: '/api/auth/session' }))).toMatchObject({ state: 'signed_in' });
    expect((await recorded(seeded)).at(-1)).toMatchObject({ event: 'account.password', target: 'vera' });
  });

  it('refuses a new password too short, and fails with the store', async () => {
    const seeded = await loadSeed();
    const browser = await signedInAs(seeded, 'vera');
    const change = (): Promise<Answer> =>
      browser.send(
        { method: 'PUT', path: '/api/account/password' },
        { current_password: 'vera sample passphrase (fake)', password: 'short', password_confirmation: 'short' },
      );

    expect(body(await change())).toEqual({
      message: 'A password has at least 12 characters.',
      errors: { password: ['A password has at least 12 characters.'] },
    });

    seeded.accounts.setPassword = () => Promise.reject(new Error('the store is down'));
    const failed = await browser.send(
      { method: 'PUT', path: '/api/account/password' },
      { current_password: 'vera sample passphrase (fake)', password: 'a new sample passphrase', password_confirmation: 'a new sample passphrase' },
    );
    expect(failed.status).toBe(500);
  });

  it('keeps a second factor on that the role requires, and takes no code for one in force or never begun', async () => {
    const seeded = await loadSeed({ twoFactorPolicy: new InMemoryTwoFactorPolicyStore([Role.Owner]) });
    const ada = await signedInAs(seeded, 'ada');

    expect(body(await ada.send({ method: 'DELETE', path: '/api/account/two-factor' }))).toMatchObject({
      errors: { two_factor: ['Two-factor authentication is required for your role.'] },
    });
    expect((await ada.send(POST('/api/account/two-factor/confirm'), { code: '123456' })).status).toBe(422);

    const vera = await signedInAs(seeded, 'vera');
    expect((await vera.send(POST('/api/account/two-factor/confirm'), { code: '123456' })).status).toBe(422);
    expect((await recorded(seeded)).at(-1)).toMatchObject({ event: 'account.two_factor_setup_failed', target: 'vera' });
  });

  it('records each change of the second factor', async () => {
    const seeded = await loadSeed();
    const ada = await signedInAs(seeded, 'ada');

    await ada.send(POST('/api/account/two-factor/recovery-codes'));
    await ada.send({ method: 'DELETE', path: '/api/account/two-factor' });
    const begun = body(await ada.send(POST('/api/account/two-factor')));
    expect(begun['uri']).toBe(
      `otpauth://totp/Shieldon:ada?secret=${String(begun['secret'])}&issuer=Shieldon&algorithm=SHA1&digits=6&period=30`,
    );
    await ada.send(POST('/api/account/two-factor/confirm'), { code: Totp.code(String(begun['secret']), seconds(seeded.seed.now)) });

    expect((await recorded(seeded)).slice(-3).map((entry) => entry.event)).toEqual([
      'account.recovery_codes',
      'account.two_factor_disabled',
      'account.two_factor_enabled',
    ]);
  });
});

describe('the checks of an operation', () => {
  /** A made-up operation that needs two permissions, as a later stage's will. */
  function guarded(panel: Panel): void {
    const row = operation<PanelHandler>(
      {
        operationId: 'testGuarded',
        method: 'GET',
        path: '/api/test-guarded/{id}',
        auth: 'signed_in',
        permissions: ['rules:view', 'users:view'],
        where: { id: '[0-9]+' },
      },
      ({ params }) => Promise.resolve(json(200, { ok: true, params })),
    );
    (panel.operations as Operation<PanelHandler>[]).unshift(row);
  }

  it('refuses a missing permission with 403, naming the first one missing', async () => {
    const seeded = await loadSeed();
    guarded(seeded.panel);
    const vera = await signedInAs(seeded, 'vera');
    const ada = await signedInAs(seeded, 'ada');

    expect(body(await vera.send({ method: 'GET', path: '/api/test-guarded/7' }))).toEqual({
      message: 'You do not have permission to do this.',
      reason: 'forbidden',
      permission: 'users:view',
    });
    expect(body(await ada.send({ method: 'GET', path: '/api/test-guarded/7' }))).toEqual({ ok: true, params: { id: '7' } });
    expect((await ada.send({ method: 'GET', path: '/api/test-guarded/x' })).status).toBe(404);
  });

  it('checks the CSRF token before who is signed in, and gives a page to a browser', async () => {
    const seeded = await loadSeed();
    const browser = await client(seeded.panel);
    const json419 = await browser.send({ method: 'POST', path: '/api/account/two-factor', csrf: false });

    expect(json419.status).toBe(419);
    expect(body(json419)).toEqual({ message: 'CSRF token mismatch.' });

    const page = await browser.send({ method: 'POST', path: '/api/auth/logout', csrf: false, headers: { Accept: 'text/html' } });
    expect(page.status).toBe(419);
    expect(page.text).toContain('419 Page Expired');
  });

  it('knows whom an operation runs for', () => {
    expect(() => signedIn({ actor: null } as PanelContext)).toThrow(LogicError);
  });

  it('checks strings as Laravel does', () => {
    expect(checkStrings({ a: ' ' }, { a: {} })).toEqual({ values: {}, errors: null });
    expect(checkStrings({}, { a: { requiredWithout: 'b' }, b: { requiredWithout: 'a' } })).toEqual({
      values: null,
      errors: {
        a: ['The a field is required when b is not present.'],
        b: ['The b field is required when a is not present.'],
      },
    });
    expect(checkStrings({ a: 'x', a_confirmation: 'y' }, { a: { confirmed: true } }).errors).toEqual({
      a: ['The a field confirmation does not match.'],
    });
  });
});
