import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Permissions } from '../../src/access/permissions.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Role, roleGrant } from '../../src/enums/role.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { InMemorySessionStore } from '../../src/panel/in-memory-session-store.js';
import { Panel, type PanelOptions } from '../../src/panel/panel.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { sha256Hex } from '../../src/support/crypto.js';
import { enumTryFrom } from '../../src/support/enum.js';

export const root = fileURLToPath(new URL('../../', import.meta.url));

export const contract = join(root, 'contracts/panel');

export const SECRET = 'test-secret-key-that-is-long-enough-0123';

interface SeedUser {
  id: number;
  username: string;
  name: string;
  password: string;
  role: string;
  permissions: string[] | null;
  created_at: string;
}

export const seed = JSON.parse(readFileSync(join(contract, 'seed.json'), 'utf8')) as {
  now: string;
  users: SeedUser[];
};

export const SEED_NOW = Date.parse(seed.now) / 1000;

/** Servers a test started, closed after it. */
const servers: Server[] = [];

/** Serve a listener on the loopback address; resolves to its base URL. */
export async function serve(listener: (req: IncomingMessage, res: ServerResponse) => unknown): Promise<string> {
  const server = createServer((req, res) => {
    void listener(req, res);
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

export async function closeServers(): Promise<void> {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve();
          });
          server.closeAllConnections();
        }),
    ),
  );
}

/** The panel of the seed: its five accounts (cheap hashes), in-memory sessions, the clock at the seed's `now`. */
export async function seededPanel(options: Partial<PanelOptions> = {}): Promise<{
  panel: Panel;
  accounts: InMemoryAccountStore;
  sessions: InMemorySessionStore;
  clock: FrozenClock;
  /** A cookie of a session signed in as `username`. */
  signIn: (username: string) => Promise<string>;
}> {
  const accounts = new InMemoryAccountStore();
  const sessions = new InMemorySessionStore();
  const clock = new FrozenClock(SEED_NOW);
  const hasher = new PasswordHasher({ iterations: 10 });

  for (const user of seed.users) {
    const role = enumTryFrom(Role, user.role) ?? Role.Viewer;
    await accounts.insert(
      {
        username: user.username,
        name: user.name,
        passwordHash: await hasher.hash(user.password),
        role,
        permissions: roleGrant(role, user.permissions === null ? null : Permissions.of(user.permissions)),
      },
      Date.parse(user.created_at) / 1000,
    );
  }

  const panel = new Panel({ secretKey: SECRET, accounts, sessions, clock, hasher, ...options });

  return {
    panel,
    accounts,
    sessions,
    clock,
    signIn: async (username) => {
      const account = await accounts.findByUsername(username);
      const id = randomBytes(32).toString('base64url');
      // As a sign-in leaves it: the account, and the fingerprint of its password hash.
      const fingerprint = account === null ? null : await panel.accounts.fingerprint(account);
      await sessions.write(
        {
          key: sha256Hex(id),
          accountId: account?.id ?? null,
          data: JSON.stringify({ fingerprint, csrf: 'csrf-token-of-the-session-000000000000000' }),
          lastSeenAt: SEED_NOW,
        },
        SEED_NOW + (options.sessionMinutes ?? 30) * 60,
      );

      return `shieldon_panel_session=${id}`;
    },
  };
}

/** The panel behind a server; resolves to its base URL. */
export function servePanel(panel: Panel): Promise<string> {
  return serve(async (req, res) => {
    try {
      if (!(await panel.handle(req, res))) {
        res.statusCode = 418;
        res.end('not the panel');
      }
    } catch {
      res.statusCode = 500;
      res.end('failed');
    }
  });
}

/** The ShellBootstrap of a shell page. */
export function bootstrapOf(html: string): unknown {
  const match = /<script type="application\/json" id="shieldon-panel-config">(.*?)<\/script>/s.exec(html);

  return match === null ? undefined : JSON.parse(match[1] ?? '');
}
