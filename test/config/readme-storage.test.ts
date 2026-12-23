/*
 * The SQLite example of README.md "Choosing the storage", run as written:
 * only the database file, the secret, the import of the package and the
 * port differ. What the panel stores reaches its firewall.
 */
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { Database } from '../../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../../src/storage/sql/node-sqlite-connection.js';
import { SqlSettingsRepository } from '../../src/storage/sql/sql-settings-repository.js';

const root = resolve(import.meta.dirname, '../..');

/** The first ```ts block of the README's "Choosing the storage" section. */
function snippet(): string {
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const section = readme.slice(readme.indexOf('## Choosing the storage'));
  const found = /```ts\n([\s\S]*?)```/.exec(section);

  if (found?.[1] === undefined) {
    throw new Error('README.md "Choosing the storage" has no ```ts block.');
  }

  return found[1];
}

function swap(code: string, from: string, to: string): string {
  expect(code, `README.md "Choosing the storage" has ${from}`).toContain(from);

  return code.replace(from, to);
}

let directory: string | null = null;
let server: Server | null = null;

afterEach(async () => {
  if (server !== null) {
    server.close();
    server.closeAllConnections();
    await once(server, 'close');
    server = null;
  }

  if (directory !== null) {
    rmSync(directory, { recursive: true, force: true });
    directory = null;
  }
});

describe('the README example of the storage configuration', () => {
  it('creates every table in a SQLite file, and serves the site behind the firewall and the panel', async () => {
    directory = mkdtempSync(join(tmpdir(), 'shieldon-readme-storage-'));
    const file = join(directory, 'shieldon.sqlite');
    let code = snippet();
    code = swap(code, "from 'shieldon'", `from ${JSON.stringify(pathToFileURL(join(root, 'src/index.ts')).href)}`);
    code = swap(code, "'/var/lib/myapp/shieldon.sqlite'", JSON.stringify(file));
    code = swap(code, "process.env['SHIELDON_PANEL_SECRET_KEY'] ?? ''", JSON.stringify('x'.repeat(32)));
    code = swap(code, "process.env['SHIELDON_CAPTCHA_SECRET'] ?? ''", JSON.stringify('y'.repeat(32)));
    code = swap(code, 'createServer(shieldonPanelHandler', 'export const server = createServer(shieldonPanelHandler');
    code = swap(code, '.listen(3000)', ".listen(0, '127.0.0.1')");
    const module = join(directory, 'server.ts');
    writeFileSync(module, code);

    ({ server } = (await import(/* @vite-ignore */ pathToFileURL(module).href)) as { server: Server });

    if (!server.listening) {
      await once(server, 'listening');
    }

    const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    expect(await (await fetch(`${base}/`)).text()).toBe('Hello');
    expect((await fetch(`${base}/shieldon/login`)).status).toBe(200);

    const connection = await NodeSqliteConnection.open(file);

    // What the Rule components page stores, from another connection, is in
    // force on the next request: the allow list off, user agents denied.
    const stored = new SqlSettingsRepository(new Database(connection));
    await stored.put(
      new Map<string, unknown>([
        ['pipeline.disabled', ['ip']],
        ['rules.user_agent.deny', ['node']],
      ]),
    );
    expect((await fetch(`${base}/`)).status).toBe(403);
    await stored.forget('pipeline.disabled', 'rules.user_agent.deny');
    expect(await (await fetch(`${base}/`)).text()).toBe('Hello');

    expect(
      await connection.all("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name LIKE 'shieldon_%'"),
    ).toEqual([{ n: 12 }]);
    await connection.close();
  });
});
