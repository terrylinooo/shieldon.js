import { describe, expect, it } from 'vitest';
import { InvalidArgumentError } from '../../src/errors.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';

const SALT = Uint8Array.from({ length: 16 }, (_, i) => i);

/** The vector every port of the panel shares. */
const VECTOR = '$pbkdf2-sha256$i=600000$AAECAwQFBgcICQoLDA0ODw$7xdxRO7JQgy8EJPSqLNEqSvFBtDU7JwCjdGfgyTYweY';

describe('PasswordHasher', () => {
  it('gives the shared test vector, and verifies it', async () => {
    await expect(PasswordHasher.format('correct horse battery staple', SALT, 600_000)).resolves.toBe(VECTOR);

    const hasher = new PasswordHasher();
    await expect(hasher.verify('correct horse battery staple', VECTOR)).resolves.toBe(true);
    await expect(hasher.verify('correct horse battery stapl', VECTOR)).resolves.toBe(false);
    expect(hasher.needsRehash(VECTOR)).toBe(false);
  }, 30_000);

  it('uses 600000 iterations by default', () => {
    expect(new PasswordHasher().iterations).toBe(600_000);
    expect(PasswordHasher.DEFAULT_ITERATIONS).toBe(600_000);
  });

  it('hashes with a random 16-byte salt into a PHC string, and verifies the password', async () => {
    const hasher = new PasswordHasher({ iterations: 1000 });
    const one = await hasher.hash('a password of mine');
    const two = await hasher.hash('a password of mine');

    expect(one).toMatch(/^\$pbkdf2-sha256\$i=1000\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(one).not.toBe(two);
    await expect(hasher.verify('a password of mine', one)).resolves.toBe(true);
    await expect(hasher.verify('a password of mine', two)).resolves.toBe(true);
    await expect(hasher.verify('A password of mine', one)).resolves.toBe(false);
  });

  it('hashes the UTF-8 bytes of the password as they are', async () => {
    const hasher = new PasswordHasher({ iterations: 10 });
    const composed = await PasswordHasher.format('caf\u00e9', SALT, 10);

    await expect(hasher.verify('caf\u00e9', composed)).resolves.toBe(true);
    // The same text decomposed is another password.
    await expect(hasher.verify('cafe\u0301', composed)).resolves.toBe(false);
  });

  it('reads the iterations from the stored hash, and asks for a rehash below its own', async () => {
    const older = await new PasswordHasher({ iterations: 100 }).hash('kept working');
    const hasher = new PasswordHasher({ iterations: 200 });

    await expect(hasher.verify('kept working', older)).resolves.toBe(true);
    expect(hasher.needsRehash(older)).toBe(true);
    expect(hasher.needsRehash(await hasher.hash('kept working'))).toBe(false);
    expect(new PasswordHasher({ iterations: 50 }).needsRehash(older)).toBe(false);
  });

  it('refuses hashes it cannot read, without throwing', async () => {
    const hasher = new PasswordHasher({ iterations: 10 });
    const good = await PasswordHasher.format('secret value', SALT, 10);
    const unreadable = [
      '',
      'secret value',
      '$2y$10$abcdefghijklmnopqrstuv',
      good.replace('pbkdf2-sha256', 'pbkdf2-sha512'),
      good.replace('i=10', 'i=0'),
      good.replace('i=10', 'i=010'),
      good.replace('i=10', 'i=999999999'),
      `${good}=`,
      good.slice(0, -1),
      // Not the canonical base64 of any bytes.
      good.replace(/\$[^$]+\$([^$]+)$/, (_, key: string) => `$AAECAwQFBgcICQoLDA0ODx$${key}`),
      good.replace(/\$([^$]+)$/, (_, key: string) => `$${key.slice(0, -1)}Z`),
    ];

    for (const hash of unreadable) {
      await expect(hasher.verify('secret value', hash), hash).resolves.toBe(false);
      expect(hasher.needsRehash(hash), hash).toBe(true);
    }
  });

  it('compares a key of the right length but another value as different', async () => {
    const hasher = new PasswordHasher({ iterations: 10 });
    const hash = await PasswordHasher.format('one password', SALT, 10);
    const other = await PasswordHasher.format('two password', SALT, 10);

    await expect(hasher.verify('one password', `${hash.slice(0, hash.lastIndexOf('$'))}${other.slice(other.lastIndexOf('$'))}`)).resolves.toBe(false);
  });

  it('refuses iterations that are not a whole number from 1 to 100000000', () => {
    for (const iterations of [0, -1, 1.5, Number.NaN, 100_000_001]) {
      expect(() => new PasswordHasher({ iterations }), String(iterations)).toThrow(InvalidArgumentError);
    }

    expect(new PasswordHasher({ iterations: 1 }).iterations).toBe(1);
    expect(Object.isFrozen(new PasswordHasher({ iterations: 1 }))).toBe(true);
  });

  it('rejects when PBKDF2 itself fails', async () => {
    // An iteration count PasswordHasher refuses, given to the static helper directly.
    await expect(PasswordHasher.format('x', SALT, -1)).rejects.toThrow();
  });
});
