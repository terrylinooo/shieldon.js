import { randomBytes } from 'node:crypto';
import { chmod, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { RuntimeError } from '../errors.js';
import { readRegularFile } from '../support/files.js';
import { jsonText } from '../support/php.js';
import type { InvalidTrapFileError } from './invalid-trap-file.js';
import { TrapSet } from './trap-set.js';

/** What the file held when it was last read, with the stat that read it. */
interface Entry {
  stamp: string;
  set: TrapSet | null;
  problem: string | null;
}

/**
 * The trap file on disk (TrapSet as JSON), read on requests and written
 * by the code that generates it.
 *
 * What an instance read is kept with it and used again for as long as
 * the file's device, inode, size and times stay the same, so each load()
 * after the first costs one stat() of the file. Keep one instance for
 * the process: it parses the file once and picks up a new one on its
 * next request.
 *
 * load() never rejects: a missing file, one that cannot be read and one
 * that does not hold a valid trap set all give null, and the stage does
 * nothing (problem() says why). Writing goes to a temporary file renamed
 * over the old one, so a request never reads half a file.
 */
export class TrapFile {
  /** A trap file of the most traps is about 60 KB. */
  static readonly MAX_BYTES = 1_048_576;

  private read: Entry | null = null;

  constructor(readonly path: string) {}

  /** The traps, or null when the file is missing or cannot be used. */
  async load(): Promise<TrapSet | null> {
    return (await this.entry()).set;
  }

  /**
   * Why load() gives null ("missing", or what is wrong with the file),
   * or null when it gives the traps.
   */
  async problem(): Promise<string | null> {
    return (await this.entry()).problem;
  }

  async exists(): Promise<boolean> {
    return (await stat(this.path).catch(() => null))?.isFile() ?? false;
  }

  /**
   * Write `traps` over the file, at once: to a temporary file in the
   * same directory, renamed into place.
   *
   * @throws {RuntimeError} when the file cannot be written.
   */
  async write(traps: TrapSet): Promise<void> {
    const directory = dirname(this.path);

    if ((await stat(this.path).catch(() => null))?.isDirectory() === true) {
      throw new RuntimeError(`Cannot write the trap file ${this.path}: it is a directory.`);
    }

    const temporary = join(directory, `.shieldon-honeypot-${randomBytes(6).toString('hex')}`);

    try {
      await writeFile(temporary, traps.toJson(), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      throw new RuntimeError(`Cannot write the trap file in ${directory}: the directory is not writable.`, {
        cause: error,
      });
    }

    try {
      await chmod(temporary, 0o640);
      await rename(temporary, this.path);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);

      throw new RuntimeError(`Cannot write the trap file ${this.path}.`, { cause: error });
    }

    this.read = null;
  }

  private async entry(): Promise<Entry> {
    const found = await stat(this.path, { bigint: true }).catch(() => null);

    if (found === null) {
      return { stamp: '', set: null, problem: 'missing' };
    }

    const stamp = [found.dev, found.ino, found.size, found.mtimeNs, found.ctimeNs].join(':');

    if (this.read?.stamp === stamp) {
      return this.read;
    }

    this.read = { stamp, ...(await this.parse(Number(found.size))) };

    return this.read;
  }

  private async parse(size: number): Promise<Omit<Entry, 'stamp'>> {
    if (size > TrapFile.MAX_BYTES) {
      return { set: null, problem: `larger than ${String(TrapFile.MAX_BYTES)} bytes` };
    }

    // Only a regular file is read (PHP's is_file()): a FIFO or a device may block or never end.
    const bytes = await readRegularFile(this.path);

    if (bytes === null) {
      return { set: null, problem: 'cannot be read' };
    }

    // json_decode() refuses bytes that are not UTF-8 (JSON_ERROR_UTF8).
    const json = jsonText(bytes);

    if (json === null) {
      return {
        set: null,
        problem: 'The trap file is not valid JSON: Malformed UTF-8 characters, possibly incorrectly encoded',
      };
    }

    try {
      return { set: TrapSet.fromJson(json), problem: null };
    } catch (error) {
      return { set: null, problem: (error as InvalidTrapFileError).message };
    }
  }
}
