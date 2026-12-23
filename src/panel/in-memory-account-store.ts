import type { AccountStore, NewAccount, StoredTwoFactor } from './account-store.js';
import { Role } from '../enums/role.js';
import { Account } from './account.js';

/** An account as the store keeps it, secrets included. */
interface Row {
  account: Account;
  passwordHash: string;
  twoFactor: StoredTwoFactor;
  updatedAt: number;
}

const NO_TWO_FACTOR: StoredTwoFactor = Object.freeze({ secret: null, confirmedAt: null, recovery: [], lastStep: null });

/**
 * An AccountStore in this process's memory: for tests, and for an app
 * that runs as one process and creates its accounts at start. Ids count
 * from 1, as a table's auto-increment does.
 */
export class InMemoryAccountStore implements AccountStore {
  private readonly rows = new Map<number, Row>();

  private lastId = 0;

  find(id: number): Promise<Account | null> {
    return Promise.resolve(this.rows.get(id)?.account ?? null);
  }

  findByUsername(username: string): Promise<Account | null> {
    const wanted = username.toLowerCase();

    return Promise.resolve([...this.rows.values()].find((row) => row.account.username === wanted)?.account ?? null);
  }

  all(): Promise<Account[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .map((row) => row.account)
        .sort((a, b) => (a.username < b.username ? -1 : a.username > b.username ? 1 : 0)),
    );
  }

  owners(): Promise<number> {
    return Promise.resolve([...this.rows.values()].filter((row) => row.account.role === Role.Owner).length);
  }

  insert(account: NewAccount, now: number): Promise<number> {
    const id = ++this.lastId;

    this.rows.set(id, {
      account: new Account({
        id,
        username: account.username.toLowerCase(),
        name: account.name,
        role: account.role,
        permissions: account.permissions,
        twoFactor: false,
        lastLoginAt: null,
        lastLoginIp: null,
        createdAt: now,
      }),
      passwordHash: account.passwordHash,
      twoFactor: NO_TWO_FACTOR,
      updatedAt: now,
    });

    return Promise.resolve(id);
  }

  password(id: number): Promise<string | null> {
    return Promise.resolve(this.rows.get(id)?.passwordHash ?? null);
  }

  setPassword(id: number, hash: string, now: number): Promise<void> {
    this.change(id, (row) => ({ ...row, passwordHash: hash, updatedAt: now }));

    return Promise.resolve();
  }

  twoFactor(id: number): Promise<StoredTwoFactor> {
    const stored = this.rows.get(id)?.twoFactor ?? NO_TWO_FACTOR;

    return Promise.resolve({ ...stored, recovery: [...stored.recovery] });
  }

  setTwoFactor(id: number, values: Partial<StoredTwoFactor>, now: number): Promise<void> {
    this.change(id, (row) => {
      const twoFactor = { ...row.twoFactor, ...values };

      return {
        ...row,
        account: row.account.with({ twoFactor: twoFactor.confirmedAt !== null }),
        twoFactor: { ...twoFactor, recovery: [...twoFactor.recovery] },
        updatedAt: now,
      };
    });

    return Promise.resolve();
  }

  useStep(id: number, step: number): Promise<boolean> {
    const row = this.rows.get(id);
    const last = row?.twoFactor.lastStep ?? null;

    if (row === undefined || (last !== null && last >= step)) {
      return Promise.resolve(false);
    }

    this.rows.set(id, { ...row, twoFactor: { ...row.twoFactor, lastStep: step } });

    return Promise.resolve(true);
  }

  swapRecovery(id: number, before: readonly string[], after: readonly string[]): Promise<boolean> {
    const row = this.rows.get(id);
    const current = row?.twoFactor.recovery ?? [];

    if (row === undefined || current.length !== before.length || current.some((hash, i) => hash !== before[i])) {
      return Promise.resolve(false);
    }

    this.rows.set(id, { ...row, twoFactor: { ...row.twoFactor, recovery: [...after] } });

    return Promise.resolve(true);
  }

  recordLogin(id: number, now: number, ip: string | null): Promise<void> {
    this.change(id, (row) => ({ ...row, account: row.account.with({ lastLoginAt: now, lastLoginIp: ip }) }));

    return Promise.resolve();
  }

  private change(id: number, update: (row: Row) => Row): void {
    const row = this.rows.get(id);

    if (row !== undefined) {
      this.rows.set(id, update(row));
    }
  }
}
