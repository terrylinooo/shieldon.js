import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { main } from '../../src/cli/main.js';
import { Prompt, type CliIo } from '../../src/cli/prompt.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { VERSION } from '../../src/firewall.js';
import { Role } from '../../src/enums/role.js';
import { Accounts } from '../../src/panel/accounts.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { InMemorySessionStore } from '../../src/panel/in-memory-session-store.js';
import { InMemoryAuditStore } from '../../src/panel/in-memory-audit-store.js';
import { PanelSqlSchema } from '../../src/panel/panel-sql-schema.js';
import { Panel } from '../../src/panel/panel.js';
import { Sessions } from '../../src/panel/sessions.js';
import { SystemClock } from '../../src/clock/system-clock.js';
import { closeServers, SECRET, servePanel } from '../panel/support.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { SqlAccountStore } from '../../src/panel/sql-account-store.js';
import { SqlAuditStore } from '../../src/panel/sql-audit-store.js';
import { AuditQuery } from '../../src/panel/audit-query.js';
import { AuditEvent } from '../../src/enums/audit-event.js';
import { AuditActorType } from '../../src/enums/audit-actor-type.js';
import { Database } from '../../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../../src/storage/sql/node-sqlite-connection.js';

/** Standard streams for a run: input given up front (or typed later), output collected. */
function streams(
  input: string | null = '',
  tty = false,
): CliIo & { out: () => string; err: () => string; type: (text: string) => void } {
  const stdin = new PassThrough() as PassThrough & { isTTY?: boolean };
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const out: Buffer[] = [];
  const err: Buffer[] = [];

  stdout.on('data', (chunk: Buffer) => out.push(chunk));
  stderr.on('data', (chunk: Buffer) => err.push(chunk));

  if (tty) {
    stdin.isTTY = true;
  }

  if (input !== null) {
    stdin.end(input);
  }

  return {
    stdin,
    stdout,
    stderr,
    out: () => Buffer.concat(out).toString('utf8'),
    err: () => Buffer.concat(err).toString('utf8'),
    type: (text) => stdin.write(text),
  };
}

let dir: string;
let database: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'shieldon-cli-'));
  database = join(dir, 'panel.db');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** The accounts the database holds, read with a store of its own. */
async function accountsIn(
  file: string,
  prefix?: string,
): Promise<{ accounts: Accounts; store: SqlAccountStore; close: () => Promise<void> }> {
  const connection = await NodeSqliteConnection.open(file);
  const db = new Database(connection, prefix);
  await new PanelSqlSchema(db).create();
  const store = new SqlAccountStore(db);

  return {
    accounts: new Accounts(store, new PasswordHasher({ iterations: 1 }), new FrozenClock(0)),
    store,
    close: () => connection.close(),
  };
}

/** Cheap hashes for the runs: the CLI uses the default hasher with --sqlite. */
function cheapHashes(): void {
  vi.spyOn(PasswordHasher.prototype, 'hash').mockImplementation((password: string) =>
    PasswordHasher.format(password, randomBytes(16), 1),
  );
}

describe('shieldon', () => {
  it('shows its help and version', async () => {
    for (const [args, stream, code] of [
      [['--help'], 'out', 0],
      [['-h'], 'out', 0],
      [[], 'err', 1],
    ] as const) {
      const io = streams();

      expect(await main(args, io), args.join(' ')).toBe(code);
      expect((stream === 'out' ? io.out() : io.err()).startsWith('Usage: shieldon <command>')).toBe(true);
    }

    const io = streams();
    expect(await main(['--version'], io)).toBe(0);
    expect(io.out()).toBe(`shieldon ${VERSION}\n`);

    const admin = streams();
    expect(await main(['admin', '--help'], admin)).toBe(0);
    expect(admin.out()).toContain('Usage: shieldon admin <task>');
  });

  it('refuses an unknown command, option or argument', async () => {
    for (const [args, message] of [
      [['nope'], 'Unknown command "nope"'],
      [['admin', '--nope'], "Unknown option '--nope'"],
      [['admin', 'create', 'ada', 'extra', '--sqlite', 'x.db'], 'Unexpected argument "extra"'],
      [['admin'], 'Unknown task ""'],
      [['admin', 'remove', 'ada'], 'Unknown task "remove"'],
      [['admin', 'list'], '--sqlite <file> or --config <module>'],
      [['admin', 'list', '--sqlite', 'a.db', '--config', 'b.mjs'], '--sqlite <file> or --config <module>'],
    ] as const) {
      const io = streams();

      expect(await main(args, io), args.join(' ')).toBe(1);
      expect(io.err(), args.join(' ')).toContain(message);
    }
  });
});

describe('shieldon admin, on a SQLite database', () => {
  it('creates the first Owner from a password on standard input, and lists it', async () => {
    cheapHashes();
    const io = streams('a long passphrase\n');

    expect(
      await main(['admin', 'create', 'Ada', '--name', 'Ada Lovelace', '--password-stdin', '--sqlite', database], io),
    ).toBe(0);
    expect(io.out()).toBe('The Owner "ada" is created. Sign in at the panel\'s /login page.\n');
    expect(io.err()).toBe('');

    const { accounts, close } = await accountsIn(database);
    const ada = await accounts.findByUsername('ada');

    expect(ada).toMatchObject({ name: 'Ada Lovelace', role: Role.Owner });
    await expect(accounts.checkPassword(ada ?? (null as never), 'a long passphrase')).resolves.toBe(true);
    await close();

    const list = streams();
    expect(await main(['admin', 'list', '--sqlite', database], list)).toBe(0);
    expect(list.out()).toMatch(/^Username +Name +Role +2FA +Last sign-in\nada +Ada Lovelace +Owner +off +never\n$/);
  });

  it('creates an account of another role, under a table prefix, and refuses a taken username', async () => {
    cheapHashes();

    expect(
      await main(
        ['admin', 'create', 'vera', '--role', 'viewer', '--password-stdin', '--sqlite', database, '--prefix', 'app_'],
        streams('a long passphrase\n'),
      ),
    ).toBe(0);

    const taken = streams('a long passphrase\n');
    expect(
      await main(['admin', 'create', 'VERA', '--password-stdin', '--sqlite', database, '--prefix', 'app_'], taken),
    ).toBe(1);
    expect(taken.err()).toBe('This username is taken.\n');

    const role = streams('a long passphrase\n');
    expect(await main(['admin', 'create', 'x', '--role', 'root', '--password-stdin', '--sqlite', database], role)).toBe(
      1,
    );
    expect(role.err()).toContain('--role must be owner, admin, operator or viewer.');

    const { accounts, close } = await accountsIn(database, 'app_');
    expect((await accounts.findByUsername('vera'))?.role).toBe(Role.Viewer);
    await close();
  });

  it('asks for the username and the password twice, without echo, on a terminal', async () => {
    cheapHashes();
    const io = streams(null, true);
    const run = main(['admin', 'create', '--sqlite', database], io);

    await vi.waitFor(() => {
      expect(io.out()).toContain('Username: ');
    });
    io.type('grace\r');
    await vi.waitFor(() => {
      expect(io.out()).toContain('Password (at least 12 characters): ');
    });
    io.type('a secret passphrase\r');
    await vi.waitFor(() => {
      expect(io.out()).toContain('Password again: ');
    });
    io.type('a secret passphrase\r');

    expect(await run).toBe(0);
    expect(io.out()).toContain('The Owner "grace" is created.');
    expect(io.out()).not.toContain('a secret passphrase');
    expect(io.out()).toContain('grace');
  });

  it('refuses two passwords that differ, a short one, and none at all', async () => {
    cheapHashes();
    const differ = streams('a secret passphrase\ranother passphrase\r', true);
    expect(await main(['admin', 'create', 'grace', '--sqlite', database], differ)).toBe(1);
    expect(differ.err()).toBe('The two passwords differ.\n');

    const short = streams('short\n');
    expect(await main(['admin', 'create', 'grace', '--password-stdin', '--sqlite', database], short)).toBe(1);
    expect(short.err()).toBe('A password has at least 12 characters.\n');

    const none = streams('');
    expect(await main(['admin', 'create', 'grace', '--password-stdin', '--sqlite', database], none)).toBe(1);
    expect(none.err()).toBe('A password has at least 12 characters.\n');

    const ended = streams('', true);
    expect(await main(['admin', 'create', 'grace', '--sqlite', database], ended)).toBe(1);
    expect(ended.err()).toBe('A password has at least 12 characters.\n');

    const piped = streams('a long passphrase\n');
    expect(await main(['admin', 'create', 'grace', '--sqlite', database], piped)).toBe(1);
    expect(piped.err()).toContain('pipe the password in with --password-stdin');

    const nameless = streams('');
    expect(await main(['admin', 'create', '--password-stdin', '--sqlite', database], nameless)).toBe(1);
    expect(nameless.err()).toBe('Give a username.\n');

    const list = streams();
    await main(['admin', 'list', '--sqlite', database], list);
    expect(list.out()).toBe('No accounts yet. Create the first Owner: npx shieldon admin create\n');
  });

  it("resets a password, ending the account's sessions", async () => {
    cheapHashes();
    await main(['admin', 'create', 'ada', '--password-stdin', '--sqlite', database], streams('a long passphrase\n'));
    const { accounts, close } = await accountsIn(database);
    const sessions = await NodeSqliteConnection.open(database);
    await sessions.run(
      'INSERT INTO "shieldon_panel_sessions" (id, account_id, data, last_seen_at, expires_at) VALUES (?, 1, ?, 0, 9999999999)',
      ['k'.repeat(64), '{}'],
    );

    const io = streams('a newer passphrase\n');
    expect(await main(['admin', 'password', 'ADA', '--password-stdin', '--sqlite', database], io)).toBe(0);
    expect(io.out()).toBe('The password of "ada" is changed; every session signed in with the old one has ended.\n');

    const ada = await accounts.findByUsername('ada');
    await expect(accounts.checkPassword(ada ?? (null as never), 'a newer passphrase')).resolves.toBe(true);
    expect(await sessions.all('SELECT id FROM "shieldon_panel_sessions"')).toEqual([]);

    const nobody = streams('a newer passphrase\n');
    expect(await main(['admin', 'password', 'nobody', '--password-stdin', '--sqlite', database], nobody)).toBe(1);
    expect(nobody.err()).toBe('There is no account "nobody".\n');

    const nameless = streams('');
    expect(await main(['admin', 'password', '--password-stdin', '--sqlite', database], nameless)).toBe(1);
    expect(nameless.err()).toBe('Give a username.\n');

    const short = streams('short\n');
    expect(await main(['admin', 'password', 'ada', '--password-stdin', '--sqlite', database], short)).toBe(1);

    await sessions.close();
    await close();
  });

  it('turns two-factor authentication off, and lists who has it and who signed in', async () => {
    cheapHashes();
    await main(['admin', 'create', 'ada', '--password-stdin', '--sqlite', database], streams('a long passphrase\n'));
    await main(
      ['admin', 'create', 'otto', '--role', 'operator', '--password-stdin', '--sqlite', database],
      streams('a long passphrase\n'),
    );
    const { store, close } = await accountsIn(database);
    await store.setTwoFactor(1, { secret: 'sealed', confirmedAt: 1, recovery: ['h'], lastStep: 2 }, 1);
    await store.recordLogin(1, 1_764_590_400, '198.51.100.7');
    await store.recordLogin(2, 1_764_590_400, null);

    const before = streams();
    await main(['admin', 'list', '--sqlite', database], before);
    expect(before.out()).toMatch(/\nada +ada +Owner +on +2025-12-01 12:00 UTC from 198\.51\.100\.7\n/);
    expect(before.out()).toMatch(/\notto +otto +Operator +off +2025-12-01 12:00 UTC from an unknown address\n$/);

    const io = streams();
    expect(await main(['admin', 'reset-2fa', 'ada', '--sqlite', database], io)).toBe(0);
    expect(io.out()).toBe(
      'Two-factor authentication of "ada" is off; it can sign in with its password and set it up again.\n',
    );
    expect(await store.twoFactor(1)).toEqual({ secret: null, confirmedAt: null, recovery: [], lastStep: null });

    expect(await main(['admin', 'reset-2fa', 'nobody', '--sqlite', database], streams())).toBe(1);
    await close();
  });

  it("records each account change in the audit log, as the command line's", async () => {
    cheapHashes();
    await main(
      ['admin', 'create', 'ada', '--name', 'Ada', '--password-stdin', '--sqlite', database],
      streams('a long passphrase\n'),
    );
    await main(['admin', 'password', 'ada', '--password-stdin', '--sqlite', database], streams('a newer passphrase\n'));
    await main(['admin', 'reset-2fa', 'ada', '--sqlite', database], streams());
    await main(['admin', 'list', '--sqlite', database], streams());
    await main(['admin', 'password', 'nobody', '--password-stdin', '--sqlite', database], streams('a newer one\n'));

    const connection = await NodeSqliteConnection.open(database);
    const audit = new SqlAuditStore(new Database(connection));
    const entries = await audit.query(new AuditQuery());
    await connection.close();

    expect(
      entries.map(({ event, actor, target, before, after, ip, userAgent }) => ({
        event,
        actor,
        target,
        before,
        after,
        ip,
        userAgent,
      })),
    ).toEqual(
      [
        {
          event: AuditEvent.UserCreated,
          actor: { type: AuditActorType.Console, id: null, name: 'shieldon admin create' },
          target: 'ada',
          before: null,
          after: {
            name: 'Ada',
            role: 'owner',
            permissions: expect.arrayContaining(['users:create', 'system:view']) as string[],
          },
          ip: null,
          userAgent: null,
        },
        {
          event: AuditEvent.UserPasswordSet,
          actor: { type: AuditActorType.Console, id: null, name: 'shieldon admin password' },
          target: 'ada',
          before: null,
          after: null,
          ip: null,
          userAgent: null,
        },
        {
          event: AuditEvent.UserTwoFactorReset,
          actor: { type: AuditActorType.Console, id: null, name: 'shieldon admin reset-2fa' },
          target: 'ada',
          before: { two_factor: false },
          after: { two_factor: false },
          ip: null,
          userAgent: null,
        },
      ].reverse(),
    );
  });

  it('says so when the database cannot be opened', async () => {
    const io = streams();

    expect(await main(['admin', 'list', '--sqlite', join(dir, 'missing/dir/panel.db')], io)).toBe(1);
    expect(io.err()).not.toBe('');
  });
});

describe('shieldon admin, with a config module', () => {
  let count = 0;

  function config(source: string): string {
    const file = join(dir, `config-${String(++count)}.mjs`);
    writeFileSync(file, source);

    return file;
  }

  it('uses the stores and the hasher the module exports, or a function of it makes', async () => {
    const file = join(dir, 'stores.mjs');
    const sessions = new InMemorySessionStore();
    await sessions.write({ key: 'k', accountId: 1, data: '{}', lastSeenAt: 0 }, 10_000_000_000);
    const accounts = new InMemoryAccountStore();
    const audit = new InMemoryAuditStore();
    (globalThis as Record<string, unknown>)['__shieldonCliTest'] = {
      accounts,
      sessions,
      hasher: new PasswordHasher({ iterations: 3 }),
      audit,
    };
    writeFileSync(file, 'export default async () => globalThis.__shieldonCliTest;\n');

    expect(
      await main(['admin', 'create', 'ada', '--password-stdin', '--config', file], streams('a long passphrase\n')),
    ).toBe(0);
    expect(await accounts.password(1)).toMatch(/^\$pbkdf2-sha256\$i=3\$/);

    expect(
      await main(['admin', 'password', 'ada', '--password-stdin', '--config', file], streams('a newer passphrase\n')),
    ).toBe(0);
    expect(await sessions.read('k', 0)).toBeNull();

    const plain = join(dir, 'plain.mjs');
    writeFileSync(plain, 'export default { accounts: globalThis.__shieldonCliTest.accounts };\n');
    const list = streams();
    expect(await main(['admin', 'list', '--config', plain], list)).toBe(0);
    expect(list.out()).toContain('ada');
    expect((await audit.query(new AuditQuery())).map((entry) => entry.event)).toEqual([
      AuditEvent.UserPasswordSet,
      AuditEvent.UserCreated,
    ]);

    delete (globalThis as Record<string, unknown>)['__shieldonCliTest'];
  });

  it('ends the sessions of a running panel whose sessions it cannot reach: the fingerprint changed', async () => {
    const accounts = new InMemoryAccountStore();
    const hasher = new PasswordHasher({ iterations: 3 });
    // The server's own in-memory store, which no other process sees.
    const panel = new Panel({ secretKey: SECRET, accounts, sessions: new InMemorySessionStore(), hasher });
    // The module gives a store of its own: the command empties that one, not the server's.
    (globalThis as Record<string, unknown>)['__shieldonCliTest'] = {
      accounts,
      sessions: new InMemorySessionStore(),
      hasher,
    };
    const file = config('export default globalThis.__shieldonCliTest;\n');
    const base = await servePanel(panel);

    expect(
      await main(['admin', 'create', 'ada', '--password-stdin', '--config', file], streams('a long passphrase\n')),
    ).toBe(0);
    const ada = await accounts.findByUsername('ada');
    const sessions = new Sessions({
      store: (panel as unknown as { sessions: { options: { store: InMemorySessionStore } } }).sessions.options.store,
      clock: new SystemClock(),
      cookieName: 'shieldon_panel_session',
      path: '/shieldon',
      lifetimeMinutes: 30,
      secureCookie: false,
    });
    const session = await sessions.start({ headers: {}, socket: {} } as never);
    session.signIn(ada?.id ?? 0, await panel.accounts.fingerprint(ada ?? (null as never)), 0);
    await sessions.save(session, { headers: {}, socket: {} } as never, { appendHeader: () => undefined } as never);
    const cookie = `shieldon_panel_session=${session.id}`;
    const page = (): Promise<number> =>
      fetch(`${base}/shieldon/rules`, { headers: { cookie, accept: 'text/html' }, redirect: 'manual' }).then(
        (r) => r.status,
      );

    expect(await page()).toBe(200);

    const io = streams('a newer passphrase\n');
    expect(await main(['admin', 'password', 'ada', '--password-stdin', '--config', file], io)).toBe(0);
    expect(io.out()).toContain('every session signed in with the old one has ended');
    expect(await page()).toBe(302);

    delete (globalThis as Record<string, unknown>)['__shieldonCliTest'];
    await closeServers();
  });

  it("refuses --prefix with a module of the panel's options", async () => {
    const io = streams();

    expect(await main(['admin', 'list', '--config', config('export default {};\n'), '--prefix', 'x_'], io)).toBe(1);
    expect(io.err()).toBe(
      "--prefix does not go with a --config module of the panel's options: it gives its stores with their own prefix.\n",
    );
  });

  it('refuses a module without an account store', async () => {
    for (const source of [
      'export default { accounts: {} };\n',
      'export const accounts = 1;\n',
      'export default () => null;\n',
    ]) {
      const io = streams();
      const file = config(source);

      expect(await main(['admin', 'list', '--config', file], io), source).toBe(1);
      expect(io.err(), source).toContain(
        'must export by default the panel\'s options, with an AccountStore as "accounts"',
      );
    }

    const missing = streams();
    expect(await main(['admin', 'list', '--config', join(dir, 'nope.mjs')], missing)).toBe(1);
    expect(missing.err()).not.toBe('');
  });

  it('fails as the store does on any other error', async () => {
    const file = join(dir, 'broken.mjs');
    writeFileSync(
      file,
      'export default { accounts: { findByUsername: async () => null, insert: async () => 1, all: async () => { throw new Error("down"); } } };\n',
    );

    await expect(main(['admin', 'list', '--config', file], streams())).rejects.toThrow('down');
  });
});

describe('Prompt', () => {
  it('keeps piped lines for later questions, and gives null at the end', async () => {
    const io = streams('one\ntwo\n');
    const prompt = new Prompt(io);

    expect(await prompt.ask('First')).toBe('one');
    expect(await prompt.secret('Second')).toBe('two');
    expect(await prompt.line()).toBeNull();
    expect(prompt.interactive).toBe(false);
    expect(io.out()).toBe('First: Second: \n');
    prompt.close();
  });

  it('gives up on Ctrl+C at a terminal', async () => {
    const io = streams(null, true);
    const prompt = new Prompt(io);
    const answer = prompt.secret('Password');

    io.type('abc\u0003');
    expect(await answer).toBeNull();
    expect(io.out()).not.toContain('abc');
    expect(prompt.interactive).toBe(true);
  });
});

describe('the shieldon executable', () => {
  it('runs main() with the process arguments and sets the exit code', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const argv = process.argv;
    process.argv = ['node', 'shieldon', '--version'];

    try {
      await import('../../src/cli/bin.js');
    } finally {
      process.argv = argv;
    }

    expect(write).toHaveBeenCalledWith(`shieldon ${VERSION}\n`);
    expect(process.exitCode).toBe(0);
    process.exitCode = undefined;
  });
});
