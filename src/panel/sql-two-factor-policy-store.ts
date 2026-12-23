import type { Role } from '../enums/role.js';
import { dialectUpsert } from '../enums/dialect.js';
import type { Database } from '../storage/sql/database.js';
import { InMemoryTwoFactorPolicyStore } from './in-memory-two-factor-policy-store.js';
import { panelTable } from './panel-sql-schema.js';
import type { TwoFactorPolicyStore } from './two-factor-policy-store.js';

/** Its row's name in `panel_files`, as in the PHP package's `shieldon_files`. */
const NAME = 'panel.two-factor-policy';

/**
 * A TwoFactorPolicyStore in a SQL database: one row of the `panel_files`
 * table PanelSqlSchema creates, the roles as a JSON list.
 */
export class SqlTwoFactorPolicyStore implements TwoFactorPolicyStore {
  constructor(private readonly db: Database) {}

  async roles(): Promise<Role[]> {
    const content = await this.db.value(`SELECT content FROM ${this.table()} WHERE name = ?`, [NAME]);

    try {
      const roles: unknown = JSON.parse(typeof content === 'string' ? content : '[]');

      return InMemoryTwoFactorPolicyStore.sorted(Array.isArray(roles) ? roles : []);
    } catch {
      return [];
    }
  }

  async put(roles: readonly Role[], now: number): Promise<void> {
    await this.db.run(
      dialectUpsert(this.db.dialect, this.table(), ['name', 'type', 'content', 'updated_at'], ['name'], ['type', 'content', 'updated_at']),
      [NAME, 'application/json', JSON.stringify(InMemoryTwoFactorPolicyStore.sorted(roles)), now],
    );
  }

  private table(): string {
    return panelTable(this.db, 'panel_files');
  }
}
