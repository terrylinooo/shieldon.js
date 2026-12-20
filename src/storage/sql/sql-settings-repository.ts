import type { SettingsRepository } from '../../contracts/settings-repository.js';
import { dialectUpsert } from '../../enums/dialect.js';
import { byKey } from '../../support/entries.js';
import { SettingValues } from '../setting-values.js';
import type { Database } from './database.js';

/**
 * A SettingsRepository in a SQL database, one row per key, values as JSON.
 */
export class SqlSettingsRepository implements SettingsRepository {
  constructor(private readonly db: Database) {}

  async all(): Promise<ReadonlyMap<string, unknown>> {
    const values: [string, unknown][] = [];

    for (const row of await this.db.all(`SELECT name, value FROM ${this.table()}`)) {
      const { name, value } = row;

      if (typeof name === 'string' && typeof value === 'string') {
        values.push([name, SettingValues.decode(value)]);
      }
    }

    return new Map(values.sort(byKey));
  }

  async get(key: string, defaultValue: unknown = null): Promise<unknown> {
    const value = await this.db.value(`SELECT value FROM ${this.table()} WHERE name = ?`, [
      SettingValues.assertKey(key),
    ]);

    return typeof value === 'string' ? SettingValues.decode(value) : defaultValue;
  }

  async put(values: ReadonlyMap<string, unknown>): Promise<void> {
    const encoded = SettingValues.encodeAll(values);

    if (encoded.size === 0) {
      return;
    }

    const sql = dialectUpsert(this.db.dialect, this.table(), ['name', 'value'], ['name'], ['value']);

    await this.db.atomically(async (db) => {
      for (const [key, json] of encoded) {
        await db.run(sql, [key, json]);
      }
    });
  }

  async forget(...keys: string[]): Promise<void> {
    const valid = keys.map((key) => SettingValues.assertKey(key));

    if (valid.length === 0) {
      return;
    }

    await this.db.run(`DELETE FROM ${this.table()} WHERE name IN (${valid.map(() => '?').join(', ')})`, valid);
  }

  private table(): string {
    return this.db.table('settings');
  }
}
