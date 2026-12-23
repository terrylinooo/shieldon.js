import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SystemClock } from '../clock/system-clock.js';
import type { AccountStore } from '../panel/account-store.js';
import type { SessionStore } from '../panel/session-store.js';
import { Role } from '../enums/role.js';
import { InvalidArgumentError } from '../errors.js';
import { Accounts, AccountError } from '../panel/accounts.js';
import { PanelSqlSchema } from '../panel/panel-sql-schema.js';
import { PasswordHasher } from '../panel/password-hasher.js';
import { SqlAccountStore } from '../panel/sql-account-store.js';
import { SqlSessionStore } from '../panel/sql-session-store.js';
import { enumTryFrom } from '../support/enum.js';
import { Database } from '../storage/sql/database.js';
import { NodeSqliteConnection } from '../storage/sql/node-sqlite-connection.js';
import type { Account } from '../panel/account.js';
import type { Prompt } from './prompt.js';

/** The options of `shieldon admin`, as parseArgs reads them. */
export interface AdminArgs {
  task: string | undefined;
  username: string | undefined;
  name: string | undefined;
  role: string;
  passwordStdin: boolean;
  sqlite: string | undefined;
  prefix: string | undefined;
  config: string | undefined;
}

/** What a config module gives the command: the panel's stores. */
interface Stores {
  accounts: AccountStore;
  sessions: SessionStore | null;
  hasher: PasswordHasher;
  close: () => Promise<void>;
}

/** The messages of a run: what goes to standard output, and what to standard error. */
export interface Report {
  info(message: string): void;
  error(message: string): void;
}

export const ADMIN_USAGE = `Usage: shieldon admin <task> [username] [options]

Manage the admin panel's accounts: the only way to create the first Owner,
and the way back in after a lost password or phone.

Tasks:
  create [username]      Create an account (an Owner by default)
  password <username>    Set a new password; the sessions signed in with the old one end
  reset-2fa <username>   Turn two-factor authentication off
  list                   List the accounts

Where the accounts are (one of):
  --sqlite <file>        A SQLite database (node:sqlite); its tables are created
  --prefix <prefix>      The table prefix with --sqlite ("shieldon_" by default)
  --config <module>      A module whose default export is (or resolves to)
                         { accounts, sessions?, hasher? }: the panel's options

Options:
  --name <name>          The display name (create)
  --role <role>          owner, admin, operator or viewer (create; owner by default)
  --password-stdin       Read the password from standard input instead of asking
  -h, --help             Show this help
`;

/** The panel's options a config module exports, or a function that makes them. */
async function fromConfig(file: string): Promise<Stores> {
  const module = (await import(pathToFileURL(resolve(file)).href)) as { default?: unknown };
  const exported = typeof module.default === 'function' ? await (module.default as () => unknown)() : module.default;
  const options = (exported ?? {}) as Partial<Record<'accounts' | 'sessions' | 'hasher', unknown>>;
  const accounts = options.accounts as Partial<AccountStore> | undefined;

  if (typeof accounts?.findByUsername !== 'function' || typeof accounts.insert !== 'function') {
    throw new InvalidArgumentError(
      `${file} must export by default the panel's options, with an AccountStore as "accounts".`,
    );
  }

  return {
    accounts: accounts as AccountStore,
    sessions: (options.sessions as SessionStore | undefined) ?? null,
    hasher: options.hasher instanceof PasswordHasher ? options.hasher : new PasswordHasher(),
    close: () => Promise.resolve(),
  };
}

async function fromSqlite(file: string, prefix: string | undefined): Promise<Stores> {
  const connection = await NodeSqliteConnection.open(file);
  const db = new Database(connection, prefix);
  await new PanelSqlSchema(db).create();

  return {
    accounts: new SqlAccountStore(db),
    sessions: new SqlSessionStore(db),
    hasher: new PasswordHasher(),
    close: () => connection.close(),
  };
}

function roleName(role: Role): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function when(time: number): string {
  return `${new Date(time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/**
 * `shieldon admin`: the panel's accounts from the command line (PHP
 * `php artisan shieldon:admin`). Passwords are asked for without echo, or
 * read from standard input with --password-stdin (for scripts); they are
 * never shown or logged.
 *
 * @internal Not exported from the package root.
 */
export class AdminCommand {
  constructor(
    private readonly args: AdminArgs,
    private readonly prompt: Prompt,
    private readonly report: Report,
  ) {}

  /** Run the task; resolves to the exit code. */
  async run(): Promise<number> {
    const { task } = this.args;

    if (!['create', 'password', 'reset-2fa', 'list'].includes(task ?? '')) {
      this.report.error(`Unknown task "${task ?? ''}": use create, password, reset-2fa or list.\n\n${ADMIN_USAGE}`);

      return 1;
    }

    if ((this.args.sqlite === undefined) === (this.args.config === undefined)) {
      this.report.error('Say where the accounts are: --sqlite <file> or --config <module>, one of them.');

      return 1;
    }

    if (this.args.prefix !== undefined && this.args.sqlite === undefined) {
      this.report.error('--prefix goes with --sqlite: a --config module gives its stores with their own prefix.');

      return 1;
    }

    let stores: Stores;

    try {
      stores =
        this.args.config === undefined
          ? await fromSqlite(this.args.sqlite ?? '', this.args.prefix)
          : await fromConfig(this.args.config);
    } catch (error) {
      this.report.error(error instanceof Error ? error.message : 'The accounts could not be opened.');

      return 1;
    }

    try {
      const accounts = new Accounts(stores.accounts, stores.hasher, new SystemClock());

      switch (task) {
        case 'create':
          return await this.create(accounts);
        case 'password':
          return await this.password(accounts, stores.sessions);
        case 'reset-2fa':
          return await this.resetTwoFactor(accounts);
        default:
          return await this.list(accounts);
      }
    } catch (error) {
      if (error instanceof AccountError) {
        this.report.error(error.message);

        return 1;
      }

      throw error;
    } finally {
      await stores.close();
    }
  }

  private async create(accounts: Accounts): Promise<number> {
    const role = enumTryFrom(Role, this.args.role);

    if (role === null) {
      this.report.error('--role must be owner, admin, operator or viewer.');

      return 1;
    }

    const username = await this.username();

    if (username === null) {
      this.report.error('Give a username.');

      return 1;
    }

    const password = await this.newPassword();

    if (password === null) {
      return 1;
    }

    const account = await accounts.create(username, this.args.name ?? '', password, role);
    this.report.info(`The ${roleName(role)} "${account.username}" is created. Sign in at the panel's /login page.`);

    return 0;
  }

  private async password(accounts: Accounts, sessions: SessionStore | null): Promise<number> {
    const account = await this.find(accounts);

    if (account === null) {
      return 1;
    }

    const password = await this.newPassword();

    if (password === null) {
      return 1;
    }

    await accounts.setPassword(account, password);
    // Each session keeps a fingerprint of the password hash it signed in
    // with, and the panel ends it once they no longer match: the store
    // emptied here is only the cleanup, for the stores the command sees.
    await sessions?.destroyForAccount(account.id);
    this.report.info(
      `The password of "${account.username}" is changed; every session signed in with the old one has ended.`,
    );

    return 0;
  }

  private async resetTwoFactor(accounts: Accounts): Promise<number> {
    const account = await this.find(accounts);

    if (account === null) {
      return 1;
    }

    await accounts.resetTwoFactor(account);
    this.report.info(
      `Two-factor authentication of "${account.username}" is off; it can sign in with its password and set it up again.`,
    );

    return 0;
  }

  private async list(store: Accounts): Promise<number> {
    const accounts = await store.all();

    if (accounts.length === 0) {
      this.report.info('No accounts yet. Create the first Owner: npx shieldon admin create');

      return 0;
    }

    const rows = [
      ['Username', 'Name', 'Role', '2FA', 'Last sign-in'],
      ...accounts.map((account) => [
        account.username,
        account.name,
        roleName(account.role) + (account.isCustom() ? ' (custom)' : ''),
        account.twoFactor ? 'on' : 'off',
        account.lastLoginAt === null
          ? 'never'
          : `${when(account.lastLoginAt)} from ${account.lastLoginIp ?? 'an unknown address'}`,
      ]),
    ];
    const widths = rows[0]?.map((_, column) => Math.max(...rows.map((row) => (row[column] ?? '').length))) ?? [];

    this.report.info(
      rows
        .map((row) =>
          row
            .map((cell, column) => cell.padEnd(widths[column] ?? 0))
            .join('  ')
            .trimEnd(),
        )
        .join('\n'),
    );

    return 0;
  }

  private async find(accounts: Accounts): Promise<Account | null> {
    const username = await this.username();
    const account = username === null ? null : await accounts.findByUsername(username);

    if (account === null) {
      this.report.error(username === null ? 'Give a username.' : `There is no account "${username}".`);
    }

    return account;
  }

  /** The username given, or asked for on a terminal. */
  private async username(): Promise<string | null> {
    let username = this.args.username?.trim() ?? '';

    if (username === '' && this.prompt.interactive) {
      username = (await this.prompt.ask('Username'))?.trim() ?? '';
    }

    return username === '' ? null : username;
  }

  /** The new password, from standard input or asked twice without echo. */
  private async newPassword(): Promise<string | null> {
    let password: string;

    if (this.args.passwordStdin) {
      password = (await this.prompt.line()) ?? '';
    } else if (!this.prompt.interactive) {
      this.report.error('Standard input is not a terminal: pipe the password in with --password-stdin.');

      return null;
    } else {
      password = (await this.prompt.secret(`Password (at least ${String(Accounts.MIN_PASSWORD)} characters)`)) ?? '';

      if (password !== '' && password !== (await this.prompt.secret('Password again'))) {
        this.report.error('The two passwords differ.');

        return null;
      }
    }

    try {
      Accounts.assertPassword(password);
    } catch (error) {
      this.report.error((error as AccountError).message);

      return null;
    }

    return password;
  }
}
