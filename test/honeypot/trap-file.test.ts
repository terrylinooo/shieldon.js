import type * as FsPromises from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  stat,
  symlink,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuntimeError } from '../../src/errors.js';
import { Trap } from '../../src/honeypot/trap.js';
import { TrapFile } from '../../src/honeypot/trap-file.js';
import { TrapSet } from '../../src/honeypot/trap-set.js';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();

  return { ...actual, rename: vi.fn(actual.rename), unlink: vi.fn(actual.unlink) };
});

const isRoot = process.getuid?.() === 0;

let directory: string;
let path: string;
let traps: TrapSet;

beforeEach(async () => {
  directory = join(tmpdir(), `shieldon-honeypot-${randomBytes(6).toString('hex')}`);
  await mkdir(directory);
  path = join(directory, 'shieldon-honeypot.json');
  traps = new TrapSet(
    [new Trap('/checkout/paypal/capture/7f3a9c2e', 'paypal', 'checkoutPaypalCapture')],
    new Date('2026-12-13T08:00:00Z'),
  );
});

afterEach(async () => {
  await chmod(directory, 0o755).catch(() => undefined);
  await rm(directory, { recursive: true, force: true });
});

describe('TrapFile', () => {
  it('writes the traps and reads them back', async () => {
    const file = new TrapFile(path);
    await file.write(traps);

    expect(await file.exists()).toBe(true);
    expect((await file.load())?.traps).toEqual(traps.traps);
    expect(await file.problem()).toBeNull();
    expect(await readFile(path, 'utf8')).toBe(traps.toJson());
    expect((await stat(path)).mode & 0o777).toBe(0o640);
    // Only the file: the temporary one was renamed into place.
    expect(await readdir(directory)).toEqual(['shieldon-honeypot.json']);
  });

  it('does nothing without a file', async () => {
    const file = new TrapFile(path);

    expect(await file.exists()).toBe(false);
    expect(await file.load()).toBeNull();
    expect(await file.problem()).toBe('missing');
  });

  it.each([
    ['not JSON', 'nope', 'not valid JSON'],
    ['another version', '{"version": 9}', '"version": 1'],
    [
      'a bad path',
      '{"version": 1, "generated_at": "2026-12-13T08:00:00Z", "traps": [{"path": "/", "family": "x", "name": "x"}]}',
      'is not a trap path',
    ],
  ])('says what is wrong with a file it cannot use (%s)', async (_name, contents, problem) => {
    await writeFile(path, contents);
    const file = new TrapFile(path);

    expect(await file.load()).toBeNull();
    expect(await file.problem()).toContain(problem);
  });

  it('refuses a file larger than a trap file can be', async () => {
    await writeFile(path, ' '.repeat(TrapFile.MAX_BYTES + 1));

    expect(await new TrapFile(path).problem()).toBe('larger than 1048576 bytes');
  });

  it('refuses a directory in place of the file', async () => {
    await mkdir(path);

    expect(await new TrapFile(path).problem()).toBe('cannot be read');
    expect(await new TrapFile(path).exists()).toBe(false);
  });

  it('refuses a file that is not UTF-8, as json_decode() does', async () => {
    await new TrapFile(path).write(traps);
    const json = await readFile(path, 'utf8');
    // Bad bytes inside a JSON string: a lenient decode would read them as U+FFFD and parse.
    const at = Buffer.byteLength(json.slice(0, json.indexOf('"generated_at"') + 1));
    const bytes = Buffer.from(json);
    bytes.set([0xff, 0xfe], at);
    await writeFile(path, bytes);

    expect(await new TrapFile(path).load()).toBeNull();
    expect(await new TrapFile(path).problem()).toBe(
      'The trap file is not valid JSON: Malformed UTF-8 characters, possibly incorrectly encoded',
    );
  });

  it.skipIf(process.platform === 'win32')(
    'refuses a FIFO or a device in place of the file at once, without reading it',
    async () => {
      const fifo = join(directory, 'traps.fifo');
      execFileSync('mkfifo', [fifo]);

      for (const at of [fifo, '/dev/zero']) {
        expect(await new TrapFile(at).problem()).toBe('cannot be read');
      }
    },
    5000,
  );

  it('reads the file once while it stays the same', async () => {
    const file = new TrapFile(path);
    await file.write(traps);
    const first = await file.load();

    // Another instance reads for itself: nothing is shared between them.
    expect(first).not.toBeNull();
    expect(await file.load()).toBe(first);
    expect(await new TrapFile(path).load()).not.toBe(first);
    expect(await new TrapFile(path).load()).toEqual(first);
  });

  it('writes through a symbolic link to its directory', async () => {
    await mkdir(join(directory, 'real'));
    await symlink(join(directory, 'real'), join(directory, 'current'));
    const file = new TrapFile(join(directory, 'current', 'shieldon-honeypot.json'));
    await file.write(traps);

    expect((await file.load())?.traps).toEqual(traps.traps);
    expect(existsSync(join(directory, 'real', 'shieldon-honeypot.json'))).toBe(true);
  });

  it('writes to a path relative to the working directory', async () => {
    const before = process.cwd();
    process.chdir(directory);

    try {
      const file = new TrapFile('shieldon-honeypot.json');
      await file.write(traps);

      expect((await file.load())?.traps).toEqual(traps.traps);
      expect(existsSync(path)).toBe(true);
    } finally {
      process.chdir(before);
    }
  });

  it('notices a file edited in place, even with its size and modification time kept', async () => {
    const file = new TrapFile(path);
    await file.write(traps);
    const first = await file.load();
    const { atime, mtime } = statSync(path);
    // The change time moves on with the edit (nanoseconds apart at least).
    await new Promise((resolve) => setTimeout(resolve, 20));

    await writeFile(path, (await readFile(path, 'utf8')).replace('7f3a9c2e', '7f3a9c2f'), { flag: 'r+' });
    await utimes(path, atime, mtime);

    expect(await file.load()).not.toBe(first);
    expect((await file.load())?.has('/checkout/paypal/capture/7f3a9c2f')).toBe(true);
  });

  it('reads a new file at once', async () => {
    const file = new TrapFile(path);
    await file.write(traps);
    const before = await file.load();

    // Written by another process: renamed into place, so a new inode.
    const other = new TrapSet(
      [new Trap('/internal/invoices/export/3e9a1c77', 'invoice', 'invoicesExport')],
      new Date('2026-12-14T08:00:00Z'),
    );
    await writeFile(`${path}.new`, other.toJson());
    await rename(`${path}.new`, path);

    expect(await file.load()).not.toBe(before);
    expect((await file.load())?.traps).toEqual(other.traps);

    await unlink(path);

    expect(await file.load()).toBeNull();
    expect(await file.problem()).toBe('missing');
  });

  it.skipIf(isRoot)('fails to write where it cannot', async () => {
    await chmod(directory, 0o555);

    await expect(new TrapFile(path).write(traps)).rejects.toThrow(RuntimeError);
    await expect(new TrapFile(path).write(traps)).rejects.toThrow('the directory is not writable');
    expect(existsSync(path)).toBe(false);
  });

  it('fails to write in a directory that does not exist', async () => {
    await expect(new TrapFile(join(directory, 'missing', 'traps.json')).write(traps)).rejects.toThrow(
      `Cannot write the trap file in ${join(directory, 'missing')}: the directory is not writable.`,
    );
  });

  it('fails to write over a directory', async () => {
    await mkdir(path);

    await expect(new TrapFile(path).write(traps)).rejects.toThrow(RuntimeError);
    await expect(new TrapFile(path).write(traps)).rejects.toThrow('it is a directory');
    expect(await readdir(directory)).toEqual(['shieldon-honeypot.json']);
    await rmdir(path);
  });

  it('leaves no temporary file behind when the file cannot be put in place', async () => {
    vi.mocked(rename).mockRejectedValueOnce(new Error('EXDEV'));

    await expect(new TrapFile(path).write(traps)).rejects.toThrow(
      new RuntimeError(`Cannot write the trap file ${path}.`),
    );
    expect(await readdir(directory)).toEqual([]);
  });

  it('still says the file could not be put in place when the temporary file cannot be removed', async () => {
    vi.mocked(rename).mockRejectedValueOnce(new Error('EXDEV'));
    vi.mocked(unlink).mockRejectedValueOnce(new Error('EBUSY'));

    await expect(new TrapFile(path).write(traps)).rejects.toThrow(
      new RuntimeError(`Cannot write the trap file ${path}.`),
    );
  });
});
