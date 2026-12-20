import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { RuntimeError } from '../../../src/errors.js';
import { NodeSqliteConnection } from '../../../src/storage/sql/node-sqlite-connection.js';
import type { SqlExecutor } from '../../../src/storage/sql/sql-connection.js';

describe('NodeSqliteConnection', () => {
  it('binds integers as integers and text as text', async () => {
    const connection = await NodeSqliteConnection.open();

    expect(
      await connection.all('SELECT typeof(?) AS a, typeof(?) AS b, typeof(?) AS c, typeof(?) AS d', [
        5,
        5.5,
        '5',
        null,
      ]),
    ).toEqual([{ a: 'integer', b: 'real', c: 'text', d: 'null' }]);
    expect(await connection.run('SELECT 1')).toEqual({ changes: 0 });
    await connection.close();
  });

  it('wraps a database the caller opened', async () => {
    const connection = new NodeSqliteConnection(new DatabaseSync(':memory:'));
    await connection.run('CREATE TABLE t (v INTEGER)');

    expect(await connection.run('INSERT INTO t VALUES (?), (?)', [1, 2])).toEqual({ changes: 2 });
    expect(connection.driver).toBe('sqlite');
  });

  it('keeps statements outside a transaction out of it until it ends', async () => {
    const connection = await NodeSqliteConnection.open();
    await connection.run('CREATE TABLE t (v INTEGER)');
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const transaction = connection.transaction(async (tx) => {
      await tx.run('INSERT INTO t VALUES (1)');
      await gate;

      throw new Error('roll back');
    });
    const outside = connection.run('INSERT INTO t VALUES (2)');
    release();

    await expect(transaction).rejects.toThrow('roll back');
    await outside;

    expect(await connection.all('SELECT v FROM t')).toEqual([{ v: 2 }]);
  });

  it('rejects a statement sent on the connection from inside its own transaction, instead of waiting forever', async () => {
    const connection = await NodeSqliteConnection.open();
    await connection.run('CREATE TABLE t (v INTEGER)');
    const message = /from inside one of its transactions/;

    await expect(
      connection.transaction(async (tx) => {
        await tx.run('INSERT INTO t VALUES (1)');
        await expect(connection.run('INSERT INTO t VALUES (2)')).rejects.toThrow(message);
        await expect(connection.all('SELECT v FROM t')).rejects.toThrow(RuntimeError);
        await expect(connection.transaction(() => Promise.resolve(1))).rejects.toThrow(message);

        return tx.all('SELECT v FROM t');
      }),
    ).resolves.toEqual([{ v: 1 }]);

    let later: Promise<unknown> = Promise.resolve();
    await connection.transaction((tx) => {
      // Started in the callback, run once the transaction is over: fine.
      later = new Promise((resolve) => setTimeout(resolve, 0)).then(() => connection.all('SELECT v FROM t'));

      return tx.run('SELECT 1');
    });

    expect(await later).toEqual([{ v: 1 }]);
  });

  it('refuses statements on a transaction that is over', async () => {
    const connection = await NodeSqliteConnection.open();
    let kept: SqlExecutor | null = null;

    expect(
      await connection.transaction((tx) => {
        kept = tx;

        return tx.all('SELECT 1 AS one');
      }),
    ).toEqual([{ one: 1 }]);

    const tx = kept as unknown as SqlExecutor;

    await expect(tx.run('SELECT 1')).rejects.toThrow(new RuntimeError('The transaction is over.'));
    await expect(tx.all('SELECT 1')).rejects.toThrow(RuntimeError);
  });

  it('rejects after it is closed, and goes on with later statements after a failed one', async () => {
    const connection = await NodeSqliteConnection.open();

    await expect(connection.run('NOT SQL')).rejects.toThrow();
    expect(await connection.all('SELECT 2 AS two')).toEqual([{ two: 2 }]);

    await connection.close();

    await expect(connection.all('SELECT 1')).rejects.toThrow();
  });
});
