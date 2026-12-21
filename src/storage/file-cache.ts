import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SystemClock } from '../clock/system-clock.js';
import type { Cache } from '../contracts/cache.js';
import type { Clock } from '../contracts/clock.js';
import { sha256Hex } from '../support/crypto.js';
import { isPhpArray, jsonText, phpGet } from '../support/php.js';

/** The files FileCache writes: entries, and temporary files of writes cut short. */
const OWN_FILE = /^[0-9a-f]{64}\.json(?:\.[0-9a-f]{16}\.tmp)?$/;

/** What FileCache is built with besides its directory. */
export interface FileCacheOptions {
  /** Reads the time entries expire by. Default SystemClock. */
  clock?: Clock;
}

/**
 * A Cache in a directory: one JSON file per key, shared by every process
 * on the machine that uses the same directory (a cluster on one host, or
 * restarts of a single process).
 *
 * File names are the SHA-256 of the key, so any key is safe on any file
 * system. A write goes to a temporary file first and is renamed into
 * place, so a reader sees a whole entry or none, never half of one. As in
 * any cache, two processes writing the same key at once keep one of the
 * two values. Files are private to the user the process runs as (0600, in
 * a 0700 directory it creates). Values must be JSON: strings, finite
 * numbers, booleans, null, arrays and plain objects.
 *
 * A TTL of zero or less deletes the key, as in PSR-16. Expired files are
 * deleted when read; a file nobody reads again stays until clear() or a
 * clean-up of the directory. A read that finds an entry expired may, in a
 * rare race, delete a fresh value another process wrote at that very
 * moment: that write is lost, as a cache miss, never as a wrong value.
 *
 * The directory may hold other files: clear() deletes only the files
 * FileCache writes, and leaves the directory and its permissions alone.
 */
export class FileCache implements Cache {
  private readonly clock: Clock;

  constructor(
    private readonly directory: string,
    options: FileCacheOptions = {},
  ) {
    this.clock = options.clock ?? new SystemClock();
  }

  async get(key: string): Promise<unknown> {
    const file = this.file(key);
    let entry: unknown;

    try {
      entry = JSON.parse(jsonText(await readFile(file)) ?? '');
    } catch {
      // Missing, unreadable or corrupt (not JSON, not UTF-8): a miss.
      return undefined;
    }

    const expires = phpGet(entry, 'expires');

    if (!isPhpArray(entry) || (expires !== null && typeof expires !== 'number')) {
      return undefined;
    }

    if (expires !== null && expires <= this.clock.now().getTime()) {
      await rm(file, { force: true });

      return undefined;
    }

    return phpGet(entry, 'value');
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds !== undefined && ttlSeconds <= 0) {
      await this.delete(key);

      return;
    }

    const expires = ttlSeconds === undefined ? null : this.clock.now().getTime() + ttlSeconds * 1000;
    const file = this.file(key);
    const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
    await mkdir(this.directory, { recursive: true, mode: 0o700 });

    try {
      await writeFile(temporary, JSON.stringify({ expires, value }), { mode: 0o600, flag: 'wx' });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.file(key), { force: true });
  }

  /**
   * Delete every entry (and any temporary file a write cut short left),
   * leaving the directory, its permissions and every other file in it.
   */
  async clear(): Promise<void> {
    let names: string[];

    try {
      names = await readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return;
      }

      throw error;
    }

    await Promise.all(
      names.filter((name) => OWN_FILE.test(name)).map((name) => rm(join(this.directory, name), { force: true })),
    );
  }

  private file(key: string): string {
    return join(this.directory, `${sha256Hex(key)}.json`);
  }
}
