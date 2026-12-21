import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { sha256Hex } from '../../src/support/crypto.js';
import { FileCache } from '../../src/storage/file-cache.js';

let root: string;
let directory: string;
let clock: FrozenClock;
let cache: FileCache;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'shieldon-file-cache-'));
  directory = join(root, 'cache');
  clock = new FrozenClock(1_700_000_000);
  cache = new FileCache(directory, { clock });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('FileCache', () => {
  it('stores values until their ttl ends, or for good without one', async () => {
    await cache.set('short', ['a', 1], 10);
    await cache.set('forever', { b: true });

    expect(await cache.get('short')).toEqual(['a', 1]);
    expect(await cache.get('missing')).toBeUndefined();

    clock.advance(10);

    expect(await cache.get('short')).toBeUndefined();
    expect(await cache.get('forever')).toEqual({ b: true });
    expect(await readdir(directory)).toEqual([`${sha256Hex('forever')}.json`]);
  });

  it('names files by the hash of the key and keeps them private', async () => {
    await cache.set('../../etc/passwd', 'x', 60);
    const [file = ''] = await readdir(directory);

    expect(file).toBe(`${sha256Hex('../../etc/passwd')}.json`);
    expect((await stat(join(directory, file))).mode & 0o777).toBe(0o600);
    expect((await stat(directory)).mode & 0o777).toBe(0o700);
    expect(JSON.parse(await readFile(join(directory, file), 'utf8'))).toEqual({
      expires: 1_700_000_060_000,
      value: 'x',
    });
  });

  it('reads a corrupt or foreign file as a miss', async () => {
    await cache.set('k', 1);
    const file = join(directory, `${sha256Hex('k')}.json`);

    const notUtf8 = Buffer.concat([Buffer.from('{"expires":null,"value":"'), Buffer.from([0xff]), Buffer.from('"}')]);

    for (const content of ['{"cut', '"text"', '{"expires":"soon","value":1}', '[]', notUtf8]) {
      await writeFile(file, content);

      expect(await cache.get('k')).toBeUndefined();
    }
  });

  it('deletes a key, also for a ttl of zero or less, and clears every key', async () => {
    await cache.set('a', 1);
    await cache.set('b', 2);
    await cache.set('c', 3);
    await cache.delete('a');
    await cache.delete('missing');
    await cache.set('b', 3, -1);

    expect(await cache.get('a')).toBeUndefined();
    expect(await cache.get('b')).toBeUndefined();
    expect(await cache.get('c')).toBe(3);

    await cache.clear();

    expect(await readdir(directory)).toEqual([]);
  });

  it('clears only its own files, keeping the directory, its permissions and anything else in it', async () => {
    await mkdir(directory, { mode: 0o750 });
    await chmod(directory, 0o750);
    await writeFile(join(directory, 'notes.txt'), 'keep');
    await writeFile(join(directory, `${sha256Hex('x')}.json.txt`), 'keep');
    await mkdir(join(directory, 'nested'));
    await writeFile(join(directory, `${sha256Hex('cut')}.json.0123456789abcdef.tmp`), '{"cut');
    await cache.set('a', 1);

    await cache.clear();

    expect((await readdir(directory)).sort()).toEqual([`${sha256Hex('x')}.json.txt`, 'nested', 'notes.txt']);
    expect(await readFile(join(directory, 'notes.txt'), 'utf8')).toBe('keep');
    expect((await stat(directory)).mode & 0o777).toBe(0o750);
  });

  it('clears a directory that does not exist yet, and reports any other failure', async () => {
    await cache.clear();

    await expect(readdir(directory)).rejects.toThrow();

    await writeFile(join(root, 'blocker'), '');

    await expect(new FileCache(join(root, 'blocker'), { clock }).clear()).rejects.toThrow();
  });

  it('leaves no temporary file behind when a write fails', async () => {
    await writeFile(root + '/blocker', '');
    const blocked = new FileCache(join(root, 'blocker'), { clock });

    await expect(blocked.set('k', 1)).rejects.toThrow();
    expect(await readdir(root)).toEqual(['blocker']);
  });

  it('shares entries between instances on one directory, on the system clock by default', async () => {
    await new FileCache(directory).set('k', 'shared', 60);

    expect(await new FileCache(directory).get('k')).toBe('shared');
  });
});
