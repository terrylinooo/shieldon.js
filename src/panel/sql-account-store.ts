import { Permissions } from '../access/permissions.js';
import type { AccountStore, NewAccount, StoredTwoFactor } from './account-store.js';
import { Role, roleGrant } from '../enums/role.js';
import { enumTryFrom } from '../support/enum.js';
import type { Database } from '../storage/sql/database.js';
import { int, nullableInt, text } from '../storage/sql/rows.js';
import type { SqlRow, SqlValue } from '../storage/sql/sql-connection.js';
import { Account } from './account.js';
import { panelTable } from './panel-sql-schema.js';

const COLUMNS = 'id, username, name, role, permissions, two_factor_confirmed_at, last_login_at, last_login_ip, created_at';

/** A JSON list of strings, or an empty list for anything else. */
function strings(json: unknown): string[] {
  try {
    const value: unknown = JSON.parse(text(json));

    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function account(row: SqlRow): Account {
  const role = enumTryFrom(Role, row['role']) ?? Role.Viewer;

  return new Account({
    id: int(row['id']),
    username: text(row['username']),
    name: text(row['name']),
    role,
    permissions: roleGrant(role, Permissions.lenient(strings(row['permissions']))),
    twoFactor: row['two_factor_confirmed_at'] !== null,
    lastLoginAt: nullableInt(row['last_login_at']),
    lastLoginIp: row['last_login_ip'] === null ? null : text(row['last_login_ip']),
    createdAt: int(row['created_at']),
  });
}

/**
 * An AccountStore in a SQL database, in the `panel_users` table
 * PanelSqlSchema creates. The password is a PasswordHasher hash, the TOTP
 * secret is stored sealed and the recovery codes as SHA-256 hashes:
 * nothing in the table is a secret in clear.
 */
export class SqlAccountStore implements AccountStore {
  constructor(private readonly db: Database) {}

  async find(id: number): Promise<Account | null> {
    return this.one(`SELECT ${COLUMNS} FROM ${this.table()} WHERE id = ?`, [id]);
  }

  async findByUsername(username: string): Promise<Account | null> {
    return this.one(`SELECT ${COLUMNS} FROM ${this.table()} WHERE username = ?`, [username.toLowerCase()]);
  }

  async all(): Promise<Account[]> {
    return (await this.db.all(`SELECT ${COLUMNS} FROM ${this.table()} ORDER BY username`)).map(account);
  }

  async owners(): Promise<number> {
    return int(await this.db.value(`SELECT COUNT(*) FROM ${this.table()} WHERE role = ?`, [Role.Owner]));
  }

  insert(account: NewAccount, now: number): Promise<number> {
    const username = account.username.toLowerCase();

    return this.db.atomically(async (db) => {
      await db.run(
        `INSERT INTO ${this.table()} (username, name, password, role, permissions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [username, account.name, account.passwordHash, account.role, JSON.stringify(account.permissions.toArray()), now, now],
      );

      return int(await db.value(`SELECT id FROM ${this.table()} WHERE username = ?`, [username]));
    });
  }

  async password(id: number): Promise<string | null> {
    const hash = await this.db.value(`SELECT password FROM ${this.table()} WHERE id = ?`, [id]);

    return typeof hash === 'string' ? hash : null;
  }

  async setPassword(id: number, hash: string, now: number): Promise<void> {
    await this.db.run(`UPDATE ${this.table()} SET password = ?, updated_at = ? WHERE id = ?`, [hash, now, id]);
  }

  async twoFactor(id: number): Promise<StoredTwoFactor> {
    const [row] = await this.db.all(
      `SELECT two_factor_secret, two_factor_confirmed_at, two_factor_recovery_codes, two_factor_last_step FROM ${this.table()} WHERE id = ?`,
      [id],
    );
    const secret = row?.['two_factor_secret'] ?? null;

    return {
      secret: secret === null ? null : text(secret),
      confirmedAt: nullableInt(row?.['two_factor_confirmed_at']),
      recovery: strings(row?.['two_factor_recovery_codes']),
      lastStep: nullableInt(row?.['two_factor_last_step']),
    };
  }

  async setTwoFactor(id: number, values: Partial<StoredTwoFactor>, now: number): Promise<void> {
    const columns: [string, SqlValue][] = [];

    if (values.secret !== undefined) {
      columns.push(['two_factor_secret', values.secret]);
    }

    if (values.confirmedAt !== undefined) {
      columns.push(['two_factor_confirmed_at', values.confirmedAt]);
    }

    if (values.recovery !== undefined) {
      columns.push(['two_factor_recovery_codes', JSON.stringify(values.recovery)]);
    }

    if (values.lastStep !== undefined) {
      columns.push(['two_factor_last_step', values.lastStep]);
    }

    columns.push(['updated_at', now]);

    await this.db.run(
      `UPDATE ${this.table()} SET ${columns.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ?`,
      [...columns.map(([, value]) => value), id],
    );
  }

  async useStep(id: number, step: number): Promise<boolean> {
    const result = await this.db.run(
      `UPDATE ${this.table()} SET two_factor_last_step = ? WHERE id = ? AND (two_factor_last_step IS NULL OR two_factor_last_step < ?)`,
      [step, id, step],
    );

    return result.changes === 1;
  }

  async swapRecovery(id: number, before: readonly string[], after: readonly string[]): Promise<boolean> {
    const result = await this.db.run(
      `UPDATE ${this.table()} SET two_factor_recovery_codes = ? WHERE id = ? AND COALESCE(two_factor_recovery_codes, '[]') = ?`,
      [JSON.stringify(after), id, JSON.stringify(before)],
    );

    return result.changes === 1;
  }

  async recordLogin(id: number, now: number, ip: string | null): Promise<void> {
    await this.db.run(`UPDATE ${this.table()} SET last_login_at = ?, last_login_ip = ? WHERE id = ?`, [now, ip, id]);
  }

  private async one(sql: string, params: readonly SqlValue[]): Promise<Account | null> {
    const [row] = await this.db.all(sql, params);

    return row === undefined ? null : account(row);
  }

  private table(): string {
    return panelTable(this.db, 'panel_users');
  }
}
