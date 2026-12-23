import { Component } from '../../components/component.js';
import { InvalidComponentError } from '../../components/invalid-component.js';
import { Timestamp } from '../../clock/timestamp.js';
import type { Clock } from '../../contracts/clock.js';
import type { ComponentRepository } from '../../contracts/component-repository.js';
import { Dialect, dialectQuote } from '../../enums/dialect.js';
import { sha256Hex } from '../../support/crypto.js';
import type { Database } from './database.js';
import { int, text } from './rows.js';

/** A stored row: the columns as text, the conditions decoded (null when they are not JSON). */
interface ComponentRow {
  readonly id: number;
  readonly name: string;
  readonly description: string;
  readonly match: string;
  readonly action: string;
  readonly conditions: unknown;
}

/** The rows as they stand, by id, and their version (a hash of them). */
interface Entry {
  readonly version: string;
  readonly rows: readonly ComponentRow[];
}

function decode(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}

/**
 * A ComponentRepository in a SQL database: the components built in the
 * panel in the "components" table (shieldon_components, the PHP
 * package's ComponentStore and its migration), one row each, the
 * conditions as JSON.
 *
 * Every read reads the table, so a change made through any process
 * sharing the database is seen on the next read: the firewall reads it
 * only while a component is switched on, and builds the components again
 * only when the rows changed. A component is built from its row once per
 * version of the rows, and only when asked for (only()).
 *
 * A row edited by hand that does not fit is refused, naming it, when it
 * is asked for; survey() lists it instead, so the panel can delete it.
 */
export class SqlComponentRepository implements ComponentRepository {
  /** The stored columns but the id and the times. */
  private static readonly COLUMNS = ['name', 'description', 'match', 'action', 'conditions'] as const;

  /** The components built from the rows of one version: by id, a Component or why the row does not fit. */
  private memo: { readonly version: string; readonly built: Map<number, Component | InvalidComponentError> } | null =
    null;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async all(): Promise<readonly Component[]> {
    const entry = await this.entry();

    return entry.rows.map((row) => this.built(entry.version, row));
  }

  async only(ids: readonly number[]): Promise<readonly Component[]> {
    const entry = await this.entry();
    const wanted = new Set(ids);

    return entry.rows.filter((row) => wanted.has(row.id)).map((row) => this.built(entry.version, row));
  }

  async survey(): Promise<readonly [readonly Component[], ReadonlyMap<number, string>]> {
    const entry = await this.entry();
    const components: Component[] = [];
    const broken = new Map<number, string>();

    for (const row of entry.rows) {
      const built = this.component(entry.version, row);

      if (built instanceof Component) {
        components.push(built);
      } else {
        broken.set(row.id, built.message);
      }
    }

    return [components, broken];
  }

  async find(id: number): Promise<Component | null> {
    return (await this.only([id]))[0] ?? null;
  }

  async add(component: Component): Promise<Component> {
    const now = this.now();
    const columns = this.columns(component);
    const sql = `INSERT INTO ${this.table()} (${[...SqlComponentRepository.COLUMNS, 'created_at', 'updated_at'].map((column) => this.quote(column)).join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ?)`;
    const params = [...columns, now, now];

    if (this.db.dialect === Dialect.PostgreSql) {
      return component.withId(int(await this.db.value(`${sql} RETURNING id`, params)));
    }

    // The id the insert gave, read on the connection of the insert.
    const last = this.db.dialect === Dialect.MySql ? 'SELECT LAST_INSERT_ID()' : 'SELECT last_insert_rowid()';
    const id = await this.db.atomically(async (db) => {
      await db.run(sql, params);

      return int(await db.value(last));
    });

    return component.withId(id);
  }

  async update(component: Component): Promise<boolean> {
    if (component.id === null) {
      return false;
    }

    const set = [...SqlComponentRepository.COLUMNS, 'updated_at'].map((column) => `${this.quote(column)} = ?`);
    const result = await this.db.run(`UPDATE ${this.table()} SET ${set.join(', ')} WHERE id = ?`, [
      ...this.columns(component),
      this.now(),
      component.id,
    ]);

    // MySQL counts the rows it changed, not those it found: a row
    // updated to what it held counts none, so look for it then.
    return (
      result.changes > 0 ||
      (await this.db.value(`SELECT id FROM ${this.table()} WHERE id = ?`, [component.id])) !== null
    );
  }

  async delete(id: number): Promise<boolean> {
    return (await this.db.run(`DELETE FROM ${this.table()} WHERE id = ?`, [id])).changes > 0;
  }

  async count(): Promise<number> {
    return int(await this.db.value(`SELECT COUNT(*) FROM ${this.table()}`));
  }

  async version(): Promise<string> {
    return (await this.entry()).version;
  }

  private async entry(): Promise<Entry> {
    const columns = ['id', ...SqlComponentRepository.COLUMNS].map((column) => this.quote(column)).join(', ');
    const rows = (await this.db.all(`SELECT ${columns} FROM ${this.table()} ORDER BY id`)).map((row): ComponentRow => ({
      id: int(row['id']),
      name: text(row['name']),
      description: text(row['description']),
      match: text(row['match']),
      action: text(row['action']),
      conditions: decode(text(row['conditions'])),
    }));

    return { version: sha256Hex(JSON.stringify(rows)).slice(0, 32), rows };
  }

  /**
   * The component a row holds, built once per version of the rows.
   *
   * @throws {InvalidComponentError} when the row does not fit.
   */
  private built(version: string, row: ComponentRow): Component {
    const built = this.component(version, row);

    if (built instanceof Component) {
      return built;
    }

    throw built;
  }

  private component(version: string, row: ComponentRow): Component | InvalidComponentError {
    if (this.memo?.version !== version) {
      this.memo = { version, built: new Map() };
    }

    const { built } = this.memo;
    let component = built.get(row.id);

    if (component === undefined) {
      try {
        component = Component.fromArray(row, row.id);
      } catch (error) {
        // Component.fromArray() throws nothing else.
        const invalid = error as InvalidComponentError;

        component = new InvalidComponentError(
          `Component ${String(row.id)} in the components table does not fit: ${invalid.message}`,
          invalid.field,
          { cause: invalid },
        );
      }

      built.set(row.id, component);
    }

    return component;
  }

  private columns(component: Component): string[] {
    const data = component.toArray();

    return [data.name, data.description, data.match, data.action, JSON.stringify(data.conditions)];
  }

  private now(): number {
    return Timestamp.of(this.clock.now());
  }

  /** `match` is a reserved word in MySQL: every column is quoted. */
  private quote(column: string): string {
    return dialectQuote(this.db.dialect, column);
  }

  private table(): string {
    return this.db.table('components');
  }
}
