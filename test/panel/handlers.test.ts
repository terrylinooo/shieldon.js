import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountStore } from '../../src/panel/account-store.js';
import { shieldonPanelHandler, shieldonPanelMiddleware } from '../../src/panel/handlers.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { closeServers, SECRET, serve } from './support.js';

afterEach(async () => {
  await closeServers();
  vi.restoreAllMocks();
});

const BROWSER = { accept: 'text/html' };

/** An account store whose every read fails. */
function failing(): AccountStore {
  const store = new InMemoryAccountStore();
  vi.spyOn(store, 'find').mockRejectedValue(new Error('the database is down'));

  return store;
}

describe('shieldonPanelHandler', () => {
  it('answers the panel and hands the rest to the listener, or 404 without one', async () => {
    const app = vi.fn((_req: IncomingMessage, res: ServerResponse) => {
      res.end('the app');
    });
    const base = await serve(shieldonPanelHandler({ secretKey: SECRET, accounts: new InMemoryAccountStore() }, app));

    expect((await fetch(`${base}/shieldon/login`, { headers: BROWSER })).status).toBe(200);
    expect(app).not.toHaveBeenCalled();
    expect(await (await fetch(`${base}/shop`)).text()).toBe('the app');

    const alone = await serve(shieldonPanelHandler({ secretKey: SECRET, accounts: new InMemoryAccountStore() }));
    const missing = await fetch(`${alone}/shop`);
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe('Not Found');
  });
});

describe('failures', () => {
  /** A panel whose sessions all name account 1, which the store fails to read. */
  function brokenHandlerOptions(): { secretKey: string; accounts: AccountStore; sessions: never } {
    const sessions = {
      read: () => Promise.resolve({ key: 'k', accountId: 1, data: '{"csrf":"t"}', lastSeenAt: 0 }),
      write: () => Promise.resolve(),
      destroy: () => Promise.resolve(),
      destroyForAccount: () => Promise.resolve(),
    };

    return { secretKey: SECRET, accounts: failing(), sessions: sessions as never };
  }

  const cookie = `shieldon_panel_session=${'A'.repeat(43)}`;

  it('the handler answers 500 and writes the error to standard error', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const base = await serve(shieldonPanelHandler(brokenHandlerOptions()));
    const response = await fetch(`${base}/shieldon/rules`, { headers: { ...BROWSER, cookie } });

    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store, private');
    expect(await response.text()).toBe('Internal Server Error');
    expect(stderr).toHaveBeenCalledWith('The Shieldon panel could not answer a request: Error: the database is down\n');
  });

  it('the handler calls onError, and falls back to 500 when it fails', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const onError = vi.fn((_error: unknown, _req: IncomingMessage, res: ServerResponse) => {
      res.statusCode = 503;
      res.end('later');
    });
    const handled = await serve(shieldonPanelHandler({ ...brokenHandlerOptions(), onError }));
    const response = await fetch(`${handled}/shieldon/rules`, { headers: { ...BROWSER, cookie } });

    expect(response.status).toBe(503);
    expect(onError).toHaveBeenCalledOnce();

    const throwing = await serve(
      shieldonPanelHandler({
        ...brokenHandlerOptions(),
        onError: () => {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- a value that is not an Error, on purpose
          throw 'not an Error';
        },
      }),
    );
    expect((await fetch(`${throwing}/shieldon/rules`, { headers: { ...BROWSER, cookie } })).status).toBe(500);
    expect(stderr).toHaveBeenCalledWith(
      'The Shieldon panel could not answer a request: a value that is not an Error was thrown\n',
    );
  });

  it('the handler ends an answer already started', async () => {
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const base = await serve(
      shieldonPanelHandler({
        ...brokenHandlerOptions(),
        onError: (_error, _req, res) => {
          res.writeHead(202);
          res.write('partial');
          throw new Error('and then it failed');
        },
      }),
    );
    const response = await fetch(`${base}/shieldon/rules`, { headers: { ...BROWSER, cookie } });

    expect(response.status).toBe(202);
    expect(await response.text()).toBe('partialInternal Server Error');
  });

  it('the middleware passes the error to next()', async () => {
    const middleware = shieldonPanelMiddleware(brokenHandlerOptions());
    const next = vi.fn();
    const base = await serve((req, res) => {
      middleware(req, res, (error?: unknown) => {
        next(error);
        res.statusCode = error === undefined ? 404 : 500;
        res.end();
      });
    });

    expect((await fetch(`${base}/shieldon/rules`, { headers: { ...BROWSER, cookie } })).status).toBe(500);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: 'the database is down' }));
  });
});

describe('shieldonPanelMiddleware', () => {
  it('answers the panel, passes the rest on, and works mounted under the panel path', async () => {
    const middleware = shieldonPanelMiddleware({ secretKey: SECRET, accounts: new InMemoryAccountStore() });
    const base = await serve((req, res) => {
      // As Express's app.use('/shieldon', ...) hands it over.
      const original = req.url ?? '/';
      if (original.startsWith('/shieldon')) {
        Object.assign(req, { originalUrl: original, url: original.slice('/shieldon'.length) || '/' });
      }

      middleware(req, res, () => {
        res.end('next');
      });
    });

    expect((await fetch(`${base}/shieldon/login`, { headers: BROWSER })).status).toBe(200);
    expect((await fetch(`${base}/shieldon/rules`, { headers: BROWSER, redirect: 'manual' })).status).toBe(302);
    expect(await (await fetch(`${base}/elsewhere`)).text()).toBe('next');
  });
});
