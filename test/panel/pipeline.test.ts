import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Accounts } from '../../src/panel/accounts.js';
import { allowHeader, dispatch, operation, pathMatcher, type Operation } from '../../src/panel/operations.js';
import { acceptableTypes } from '../../src/panel/panel.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { Sessions } from '../../src/panel/sessions.js';
import { contractOperations } from './schema.js';
import { closeServers, SEED_NOW, seededPanel, servePanel } from './support.js';

afterEach(async () => {
  await closeServers();
});

const BROWSER = { accept: 'text/html', 'user-agent': 'ShieldonContract/1.0' };

function request(cookie?: string): IncomingMessage {
  return { headers: cookie === undefined ? {} : { cookie }, socket: {} } as unknown as IncomingMessage;
}

const response = { appendHeader: () => undefined } as unknown as ServerResponse;

describe('the operations table', () => {
  it('names operations of the contract, with their method, path, auth, permissions, sudo and throttle; every other one is under /api/', async () => {
    const { panel } = await seededPanel();
    const contract = contractOperations();
    const served = panel.operations.map(({ method, path, operationId, auth, permissions, sudo, throttle }) => ({
      method,
      path,
      operationId,
      auth,
      permissions,
      sudo,
      throttle,
    }));

    expect(contract).toHaveLength(67);

    for (const operation of served) {
      expect(contract.find((other) => other.operationId === operation.operationId)).toMatchObject(operation);
    }

    // Not served yet: the JSON API of the later stages, and nothing else.
    const missing = contract.filter((operation) => !served.some((other) => other.operationId === operation.operationId));
    expect(missing.length).toBe(contract.length - served.length);
    expect(missing.filter((operation) => !operation.path.startsWith('/api/'))).toEqual([]);

    // getShellPage, the catch-all, last.
    expect(served.at(-1)?.operationId).toBe('getShellPage');
  });

  it('finds the first operation that matches, HEAD as GET, and the methods of a path for a 405', () => {
    const table: Operation<string>[] = [
      operation({ operationId: 'a', method: 'GET', path: '/a', auth: 'guest' }, 'get a'),
      operation({ operationId: 'b', method: 'POST', path: '/a', auth: 'guest' }, 'post a'),
      operation({ operationId: 'c', method: 'GET', path: '/{x}', auth: 'guest', where: { x: '.*' } }, 'any'),
    ];

    expect(dispatch(table, 'GET', 'a')).toEqual({ found: table[0], params: {} });
    expect(dispatch(table, 'HEAD', 'a')).toEqual({ found: table[0], params: {} });
    expect(dispatch(table, 'POST', 'a')).toEqual({ found: table[1], params: {} });
    expect(dispatch(table, 'DELETE', 'a')).toEqual({ allow: ['GET', 'POST'] });
    expect(dispatch(table, 'GET', 'z/y')).toEqual({ found: table[2], params: { x: 'z/y' } });
    expect(dispatch(table.slice(0, 2), 'GET', 'z')).toBeNull();
    expect(allowHeader(['GET', 'POST'])).toBe('GET, HEAD, POST');
    expect(allowHeader(['DELETE'])).toBe('DELETE');
  });

  it('matches a contract path: each {name} one segment or its where pattern, URL-decoded, the literals as they are', () => {
    const rule = pathMatcher('/api/rules/{ip}');
    expect(rule('api/rules/203.0.113.9')).toEqual({ ip: '203.0.113.9' });
    expect(rule('api/rules/2001%3Adb8%3A%3A1')).toEqual({ ip: '2001:db8::1' });
    expect(rule('api/rules/a/b')).toBeNull();
    expect(rule('api/rules/')).toBeNull();
    expect(rule('api/rules/%E0%A4%A')).toBeNull();
    expect(rule('apiXrules/1')).toBeNull();

    const approve = pathMatcher('/api/approvals/{id}/approve', { id: '[0-9]+' });
    expect(approve('api/approvals/12/approve')).toEqual({ id: '12' });
    expect(approve('api/approvals/x/approve')).toBeNull();

    const range = pathMatcher('/api/edge/ranges/{edge}/{list}', { edge: 'aws|gcp' });
    expect(range('api/edge/ranges/gcp/v4')).toEqual({ edge: 'gcp', list: 'v4' });
    expect(range('api/edge/ranges/azure/v4')).toBeNull();

    expect(pathMatcher('/')('')).toEqual({});
    expect(pathMatcher('/')('x')).toBeNull();
    expect(pathMatcher('/a.b')('aXb')).toBeNull();
  });
});

describe('the Accept header', () => {
  it('lists its types as Symfony does: by q, the header order among equals, a repeated type where it was last', () => {
    expect(acceptableTypes('')).toEqual([]);
    expect(acceptableTypes('text/html, */*; q=0.01')).toEqual(['text/html', '*/*']);
    expect(acceptableTypes('a;q=0.1, b, c;q=0.5, d;q=0.5')).toEqual(['b', 'c', 'd', 'a']);
    expect(acceptableTypes('a;level=1;q=0.2, b;q=bad, a')).toEqual(['a', 'b']);
    expect(acceptableTypes('a, b, a;q=0.1')).toEqual(['b', 'a']);
  });
});

describe('a session after a password change', () => {
  it('is a guest once the password changed elsewhere, though the in-memory store still holds it', async () => {
    const { panel, accounts, sessions, signIn } = await seededPanel();
    const base = await servePanel(panel);
    const cookie = await signIn('ada');
    const page = (): Promise<Response> =>
      fetch(`${base}/shieldon/rules`, { headers: { ...BROWSER, cookie }, redirect: 'manual' });

    expect((await page()).status).toBe(200);

    // Another process (the CLI) with its own Accounts on the same account store.
    const elsewhere = new Accounts(accounts, new PasswordHasher({ iterations: 10 }), new FrozenClock(SEED_NOW));
    const ada = await elsewhere.findByUsername('ada');
    await elsewhere.setPassword(ada ?? (null as never), 'an entirely new passphrase');

    expect(sessions.size).toBe(1);
    const after = await page();
    expect(after.status).toBe(302);
    expect(after.headers.get('location')).toBe('/shieldon/login');

    // The session goes on as a guest's: signed out, its fingerprint gone.
    const key = [...(sessions as unknown as { sessions: Map<string, { session: { data: string } }> }).sessions.keys()][0];
    const stored = await sessions.read(key ?? '', SEED_NOW);
    expect(stored?.accountId).toBeNull();
    expect(JSON.parse(stored?.data ?? '{}')).not.toHaveProperty('fingerprint');
    expect((await page()).status).toBe(302);
  });

  it('is a guest without a fingerprint, or with another one', async () => {
    const { panel, accounts, sessions } = await seededPanel();
    const base = await servePanel(panel);
    const store = new Sessions({
      store: sessions,
      clock: new FrozenClock(SEED_NOW),
      cookieName: 'shieldon_panel_session',
      path: '/shieldon',
      lifetimeMinutes: 30,
      secureCookie: false,
    });
    const ada = await accounts.findByUsername('ada');

    const statusWith = async (data: Record<string, unknown>): Promise<number> => {
      const session = await store.start(request());
      session.accountId = ada?.id ?? null;
      session.data = data;
      await store.save(session, request(), response);

      return (
        await fetch(`${base}/shieldon/rules`, {
          headers: { ...BROWSER, cookie: `shieldon_panel_session=${session.id}` },
          redirect: 'manual',
        })
      ).status;
    };

    expect(await statusWith({})).toBe(302);
    expect(await statusWith({ fingerprint: 'f'.repeat(64) })).toBe(302);
    expect(await statusWith({ fingerprint: 12 })).toBe(302);
    expect(await statusWith({ fingerprint: await panel.accounts.fingerprint(ada ?? (null as never)) })).toBe(200);

    // PanelSession.signIn() leaves what the panel checks.
    const session = await store.start(request());
    session.signIn(ada?.id ?? 0, await panel.accounts.fingerprint(ada ?? (null as never)), SEED_NOW);
    await store.save(session, request(), response);
    const signedIn = await fetch(`${base}/shieldon/rules`, {
      headers: { ...BROWSER, cookie: `shieldon_panel_session=${session.id}` },
      redirect: 'manual',
    });
    expect(signedIn.status).toBe(200);
  });
});
