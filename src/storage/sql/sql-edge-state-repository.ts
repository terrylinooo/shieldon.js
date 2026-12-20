import { Timestamp } from '../../clock/timestamp.js';
import type { EdgeStateRepository } from '../../contracts/edge-state-repository.js';
import { EdgeSyncRecord } from '../../edge/edge-sync-record.js';
import type { EdgeSyncResult } from '../../edge/edge-sync-result.js';
import { dialectUpsert } from '../../enums/dialect.js';
import { assertInt } from '../../support/php.js';
import { EdgeStateValues } from '../edge-state-values.js';
import type { Database } from './database.js';
import { int, nullableInt, text } from './rows.js';
import type { SqlRow } from './sql-connection.js';

const COLUMNS = [
  'name',
  'provider',
  'synced_at',
  'added',
  'removed',
  'unchanged',
  'duplicates',
  'over_cap',
  'held',
  'excluded',
  'error',
] as const;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const chunked: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    chunked.push(items.slice(i, i + size));
  }

  return chunked;
}

function marks(values: readonly unknown[]): string {
  return values.map(() => '?').join(', ');
}

function fromRow(row: SqlRow): EdgeSyncRecord {
  return new EdgeSyncRecord(text(row['name']), text(row['provider']), Timestamp.at(int(row['synced_at'])), {
    added: int(row['added']),
    removed: int(row['removed']),
    unchanged: int(row['unchanged']),
    duplicates: int(row['duplicates']),
    excluded: EdgeStateValues.decodeExcluded(text(row['excluded'])),
    overCap: int(row['over_cap']),
    error: row['error'] === null || row['error'] === undefined ? null : text(row['error']),
    held: nullableInt(row['held']),
  });
}

/**
 * An EdgeStateRepository in a SQL database: one row per provider in
 * "edge_syncs", one per entry a provider holds in "edge_entries".
 *
 * The entries are brought to the new set by their difference, so a run
 * that changed nothing writes nothing but its summary.
 */
export class SqlEdgeStateRepository implements EdgeStateRepository {
  constructor(private readonly db: Database) {}

  async record(result: EdgeSyncResult, at: Date): Promise<void> {
    const name = EdgeStateValues.assertName(result.name);

    if (result.dryRun) {
      return;
    }

    const record = EdgeSyncRecord.fromResult(result, at);
    const sql = dialectUpsert(this.db.dialect, this.db.table('edge_syncs'), COLUMNS, ['name'], COLUMNS.slice(1));

    await this.db.atomically(async (db) => {
      await db.run(sql, [
        name,
        record.provider,
        Math.floor(record.syncedAt.getTime() / 1000),
        record.added,
        record.removed,
        record.unchanged,
        record.duplicates,
        record.overCap,
        record.held,
        EdgeStateValues.encodeExcluded(record.excluded),
        record.error,
      ]);

      if (result.held !== null) {
        await SqlEdgeStateRepository.replaceHeld(db, name, result.held);
      }
    });
  }

  async syncs(): Promise<EdgeSyncRecord[]> {
    const rows = await this.db.all(`SELECT ${COLUMNS.join(', ')} FROM ${this.db.table('edge_syncs')} ORDER BY name`);

    return rows.map(fromRow);
  }

  async holders(cidrs: readonly string[]): Promise<Map<string, string[]>> {
    const holders = new Map<string, string[]>();

    for (const chunk of chunks([...new Set(cidrs)], EdgeStateValues.CHUNK)) {
      const rows = await this.db.all(
        `SELECT name, cidr FROM ${this.db.table('edge_entries')} WHERE cidr IN (${marks(chunk)})`,
        chunk,
      );

      for (const row of rows) {
        const cidr = text(row['cidr']);
        holders.set(cidr, [...(holders.get(cidr) ?? []), text(row['name'])]);
      }
    }

    return EdgeStateValues.sorted(holders);
  }

  async entries(name: string, search = '', limit = 100, offset = 0): Promise<string[]> {
    assertInt(limit, 'limit');
    assertInt(offset, 'offset');
    const [where, params] = SqlEdgeStateRepository.matching(name, search);

    if (where === null) {
      return [];
    }

    const rows = await this.db.all(
      `SELECT cidr FROM ${this.db.table('edge_entries')} WHERE ${where} ORDER BY cidr LIMIT ${String(Math.max(0, limit))} OFFSET ${String(Math.max(0, offset))}`,
      params,
    );

    return rows.map((row) => text(row['cidr']));
  }

  async countEntries(name: string, search = ''): Promise<number> {
    const [where, params] = SqlEdgeStateRepository.matching(name, search);

    return where === null
      ? 0
      : int(await this.db.value(`SELECT COUNT(*) FROM ${this.db.table('edge_entries')} WHERE ${where}`, params));
  }

  async keepOnly(names: readonly string[]): Promise<void> {
    const unique = [...new Set(names)];

    await this.db.atomically(async (db) => {
      for (const table of ['edge_syncs', 'edge_entries']) {
        await db.run(
          unique.length === 0
            ? `DELETE FROM ${db.table(table)}`
            : `DELETE FROM ${db.table(table)} WHERE name NOT IN (${marks(unique)})`,
          unique,
        );
      }
    });
  }

  /** The condition (null: nothing matches) and its parameters. */
  private static matching(name: string, search: string): [string | null, string[]] {
    const needle = EdgeStateValues.search(search);

    if (needle === null) {
      return [null, []];
    }

    return needle === '' ? ['name = ?', [name]] : ['name = ? AND cidr LIKE ?', [name, `%${needle}%`]];
  }

  private static async replaceHeld(db: Database, name: string, held: readonly string[]): Promise<void> {
    const table = db.table('edge_entries');
    const stored = (await db.all(`SELECT cidr FROM ${table} WHERE name = ?`, [name])).map((row) => text(row['cidr']));
    const [toDelete, toInsert] = EdgeStateValues.diff(stored, held);

    for (const chunk of chunks(toDelete, EdgeStateValues.CHUNK)) {
      await db.run(`DELETE FROM ${table} WHERE name = ? AND cidr IN (${marks(chunk)})`, [name, ...chunk]);
    }

    for (const chunk of chunks(toInsert, EdgeStateValues.CHUNK)) {
      await db.run(
        `INSERT INTO ${table} (name, cidr) VALUES ${chunk.map(() => '(?, ?)').join(', ')}`,
        chunk.flatMap((cidr) => [name, cidr]),
      );
    }
  }
}
