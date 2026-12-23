import { SystemClock } from '../clock/system-clock.js';
import { Timestamp } from '../clock/timestamp.js';
import { AuditActorType } from '../enums/audit-actor-type.js';
import { AuditEvent } from '../enums/audit-event.js';
import type { PanelAuditTrail } from '../panel/panel-audit.js';
import type { ShieldonEnv } from '../config/shieldon-config.js';
import type { SessionStore } from '../panel/session-store.js';
import { Role } from '../enums/role.js';
import { Accounts, AccountError } from '../panel/accounts.js';
import { PanelSqlSchema } from '../panel/panel-sql-schema.js';
import { PasswordHasher } from '../panel/password-hasher.js';
import { enumTryFrom } from '../support/enum.js';
import type { Account } from '../panel/account.js';
import { type GivenConfig, openSource, type PanelStores, type SourceArgs } from './config-source.js';
import type { Prompt } from './prompt.js';

/** The options of `shieldon admin`, as parseArgs reads them. */
export interface AdminArgs extends SourceArgs {
  task: string | undefined;
  username: string | undefined;
  name: string | undefined;
  role: string;
  passwordStdin: boolean;
}

/** What the app gives a command run from its own script (shieldonCli()), and the environment. */
export interface CommandContext {
  config?: GivenConfig | undefined;
  env: ShieldonEnv;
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
  --sqlite <file>        A SQLite database (node:sqlite)
  --config <file.json>   A configuration: { "database": { "driver", "path", "prefix" },
                         "counters", "panel": { "sessions" } }, as Shieldon.create() takes
  --config <module>      A module whose default export is (or resolves to) a
                         configuration, or { accounts, sessions?, hasher? }: the
                         panel's options
  (neither)              The SHIELDON_DB_DRIVER, SHIELDON_DB_PATH, ... variables
  --prefix <prefix>      The table prefix ("shieldon_" by default; not with a
                         module of the panel's options, nor with shieldonCli())

The panel's tables are created when missing. The command reads the database
and panel.sessions of a configuration, and the SHIELDON_DB_* and
SHIELDON_PANEL_SESSIONS_DRIVER variables fill in what it leaves out; the
panel's secret key and the counters are the server's, never needed here. For
MySQL or PostgreSQL, run the command from a script of the app's, which gives it
the connection: shieldonCli() (README).

Options:
  --name <name>          The display name (create)
  --role <role>          owner, admin, operator or viewer (create; owner by default)
  --password-stdin       Read the password from standard input instead of asking
  -h, --help             Show this help
`;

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
  private audit: PanelAuditTrail | null = null;

  constructor(
    private readonly args: AdminArgs,
    private readonly prompt: Prompt,
    private readonly report: Report,
    private readonly context: CommandContext = { env: {} },
  ) {}

  /** Run the task; resolves to the exit code. */
  async run(): Promise<number> {
    const { task } = this.args;

    if (!['create', 'password', 'reset-2fa', 'list'].includes(task ?? '')) {
      this.report.error(`Unknown task "${task ?? ''}": use create, password, reset-2fa or list.\n\n${ADMIN_USAGE}`);

      return 1;
    }

    let stores: PanelStores;
    let close = (): Promise<void> => Promise.resolve();

    try {
      const source = await openSource(this.args, this.context.config, this.context.env);

      if (source.kind === 'stores') {
        stores = source.stores;
      } else {
        const { shieldon, database, hasher } = source;
        close = () => shieldon.close();
        stores = {
          accounts: shieldon.stores.accounts,
          sessions: shieldon.stores.sessions,
          hasher: hasher ?? new PasswordHasher(),
          audit: shieldon.stores.audit,
        };
        await new PanelSqlSchema(database).create();
      }
    } catch (error) {
      await close();
      this.report.error(error instanceof Error ? error.message : 'The accounts could not be opened.');

      return 1;
    }

    this.audit = stores.audit;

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
      await close();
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
    await this.record(AuditEvent.UserCreated, account, null, {
      name: account.name,
      role: account.role,
      permissions: account.permissions.toArray(),
    });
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
    await this.record(AuditEvent.UserPasswordSet, account);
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

    const before = { two_factor: account.twoFactor };
    await accounts.resetTwoFactor(account);
    await this.record(AuditEvent.UserTwoFactorReset, account, before, { two_factor: false });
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

  /**
   * The audit entry of an account change made here (PHP
   * `AuditTrail::console()`): of the command line, with no address.
   */
  private async record(
    event: AuditEvent,
    account: Account,
    before: Record<string, unknown> | null = null,
    after: Record<string, unknown> | null = null,
  ): Promise<void> {
    await this.audit?.record({
      event,
      actor: { type: AuditActorType.Console, id: null, name: `shieldon admin ${this.args.task ?? ''}` },
      target: account.username,
      before,
      after,
      ip: null,
      userAgent: null,
      createdAt: Timestamp.of(new SystemClock().now()),
    });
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
