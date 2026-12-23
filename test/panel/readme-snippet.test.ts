/*
 * The server of README.md "Admin panel (preview)", run as written: only
 * the database file, the secret, the import of the package and the port
 * differ. An Owner made as `shieldon admin create` makes one signs in
 * through it, so the example cannot lose a table or an option unseen.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Role } from '../../src/enums/role.js';
import { Accounts } from '../../src/panel/accounts.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { SqlAccountStore } from '../../src/panel/sql-account-store.js';
import { SystemClock } from '../../src/clock/system-clock.js';
import { Database } from '../../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../../src/storage/sql/node-sqlite-connection.js';

const root = resolve(import.meta.dirname, '../..');

/** The first ```ts block of the README's "Admin panel (preview)" section. */
function snippet(): string {
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const section = readme.slice(readme.indexOf('## Admin panel (preview)'));
  const found = /```ts\n([\s\S]*?)```/.exec(section);

  if (found?.[1] === undefined) {
    throw new Error('README.md "Admin panel (preview)" has no ```ts block.');
  }

  return found[1];
}

/** Replace `from` in `code`, failing when the README no longer has it. */
function swap(code: string, from: string, to: string): string {
  expect(code, `README.md "Admin panel (preview)" has ${from}`).toContain(from);

  return code.replace(from, to);
}

let directory: string | null = null;
let server: Server | null = null;

afterEach(async () => {
  if (server !== null) {
    server.close();
    await once(server, 'close');
    server = null;
  }

  if (directory !== null) {
    rmSync(directory, { recursive: true, force: true });
    directory = null;
  }
});

describe('the README example of the admin panel', () => {
  it('serves a panel an Owner signs in to, from an empty SQLite file', async () => {
    directory = mkdtempSync(join(tmpdir(), 'shieldon-readme-'));
    const file = join(directory, 'shieldon.sqlite');
    let code = snippet();
    code = swap(code, "from 'shieldon'", `from ${JSON.stringify(pathToFileURL(join(root, 'src/index.ts')).href)}`);
    code = swap(code, "'/var/lib/myapp/shieldon.sqlite'", JSON.stringify(file));
    code = swap(code, "process.env['SHIELDON_PANEL_SECRET'] ?? ''", JSON.stringify('x'.repeat(32)));
    code = swap(code, 'createServer(', 'export const server = createServer(');
    code = swap(code, '.listen(3000)', ".listen(0, '127.0.0.1')");
    const module = join(directory, 'server.ts');
    writeFileSync(module, code);

    ({ server } = (await import(/* @vite-ignore */ pathToFileURL(module).href)) as { server: Server });

    if (!server.listening) {
      await once(server, 'listening');
    }

    // As `npx shieldon admin create ada --sqlite <file>` does it (fewer iterations: the test's speed).
    const connection = await NodeSqliteConnection.open(file);
    const accounts = new Accounts(
      new SqlAccountStore(new Database(connection)),
      new PasswordHasher({ iterations: 1000 }),
      new SystemClock(),
    );
    await accounts.create('ada', 'Ada', 'a sample passphrase (fake)', Role.Owner);
    await connection.close();

    const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/shieldon`;
    const headers = { accept: 'application/json', 'x-requested-with': 'XMLHttpRequest' };
    const guest = await fetch(`${base}/api/auth/session`, { headers });
    const { csrf_token: token } = (await guest.json()) as { csrf_token: string };
    const cookie = (guest.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const login = (password: string): Promise<Response> =>
      fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { ...headers, cookie, 'content-type': 'application/json', 'x-csrf-token': token },
        body: JSON.stringify({ username: 'ada', password }),
      });

    expect((await login('not the passphrase')).status).toBe(422);
    const signedIn = await login('a sample passphrase (fake)');
    expect(signedIn.status).toBe(200);
    expect(await signedIn.json()).toMatchObject({ state: 'signed_in', user: { username: 'ada', role: 'owner' } });

    // Everything outside the panel goes to the app.
    const outside = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
    expect(await (await fetch(outside)).text()).toBe('Hello');
  });
});
