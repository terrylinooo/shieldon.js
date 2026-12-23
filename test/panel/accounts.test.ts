import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { Permissions } from '../../src/access/permissions.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Role } from '../../src/enums/role.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { AccountError, Accounts } from '../../src/panel/accounts.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';

const NOW = 1_700_000_000;

describe('Accounts', () => {
  let store: InMemoryAccountStore;
  let hasher: PasswordHasher;
  let accounts: Accounts;

  beforeEach(() => {
    store = new InMemoryAccountStore();
    hasher = new PasswordHasher({ iterations: 100 });
    accounts = new Accounts(store, hasher, new FrozenClock(NOW));
  });

  it('creates an account with a hashed password, trimmed names and the role preset', async () => {
    const ada = await accounts.create('  Ada ', '  Ada Lovelace ', 'a long passphrase', Role.Owner);

    expect(ada).toMatchObject({ id: 1, username: 'ada', name: 'Ada Lovelace', role: Role.Owner, createdAt: NOW });
    expect(ada.permissions.equals(Permissions.all())).toBe(true);
    expect(await store.password(1)).toMatch(/^\$pbkdf2-sha256\$i=100\$/);
    await expect(accounts.checkPassword(ada, 'a long passphrase')).resolves.toBe(true);
    await expect(accounts.checkPassword(ada, 'another passphrase')).resolves.toBe(false);
    await expect(accounts.hasOwner()).resolves.toBe(true);
  });

  it('names an account after its username without a name, and keeps the boxes ticked but the Owners own', async () => {
    const vera = await accounts.create('vera', '   ', 'a long passphrase', Role.Viewer, Permissions.of(['rules:view', 'users:view']));

    expect(vera.name).toBe('vera');
    expect(vera.permissions.toArray()).toEqual(['rules:view']);
    await expect(accounts.hasOwner()).resolves.toBe(false);
  });

  it('refuses a malformed or taken username, a long name and a short or long password', async () => {
    await accounts.create('ada', '', 'a long passphrase', Role.Owner);
    const refusals: [Parameters<Accounts['create']>, string][] = [
      [['a', '', 'a long passphrase', Role.Owner], 'username'],
      [['-ada', '', 'a long passphrase', Role.Owner], 'username'],
      [['ada lovelace', '', 'a long passphrase', Role.Owner], 'username'],
      [['x'.repeat(65), '', 'a long passphrase', Role.Owner], 'username'],
      [['ADA', '', 'a long passphrase', Role.Owner], 'username'],
      [['grace', 'n'.repeat(101), 'a long passphrase', Role.Owner], 'name'],
      [['grace', '', 'short pass', Role.Owner], 'password'],
      [['grace', '', 'p'.repeat(257), Role.Owner], 'password'],
    ];

    for (const [args, field] of refusals) {
      const refused = await accounts.create(...args).then(
        () => null,
        (error: unknown) => error,
      );

      expect(refused, args[0]).toBeInstanceOf(AccountError);
      expect((refused as AccountError).field, args[0]).toBe(field);
    }

    expect(new AccountError('x', 'y')).toBeInstanceOf(InvalidArgumentError);
    // Characters, not bytes: twelve of them, three bytes each in UTF-8.
    await expect(accounts.create('grace', '名'.repeat(100), '密'.repeat(12), Role.Viewer)).resolves.toMatchObject({ id: 2 });
    // An emoji is one character, as mb_strlen() counts it.
    expect(() => {
      Accounts.assertPassword('😀'.repeat(11));
    }).toThrow(AccountError);
  });

  it('fails when the store cannot read the account back', async () => {
    vi.spyOn(store, 'find').mockResolvedValue(null);

    await expect(accounts.create('ada', '', 'a long passphrase', Role.Owner)).rejects.toThrow('could not be read back');
  });

  it('sets a new password, held to the same lengths', async () => {
    const ada = await accounts.create('ada', '', 'a long passphrase', Role.Owner);

    await accounts.setPassword(ada, 'a newer passphrase');
    await expect(accounts.checkPassword(ada, 'a newer passphrase')).resolves.toBe(true);
    await expect(accounts.setPassword(ada, 'short')).rejects.toThrow(AccountError);
  });

  it('signs in with a username without case and the right password only', async () => {
    await accounts.create('ada', '', 'a long passphrase', Role.Owner);

    await expect(accounts.attempt(' ADA ', 'a long passphrase')).resolves.toMatchObject({ id: 1 });
    await expect(accounts.attempt('ada', 'a wrong passphrase')).resolves.toBeNull();
    await expect(accounts.attempt('nobody', 'a long passphrase')).resolves.toBeNull();
    await expect(accounts.attempt('ada', 'p'.repeat(257))).resolves.toBeNull();
  });

  it('checks a dummy hash as costly as a real one for an unknown username, and reads no account', async () => {
    const verify = vi.spyOn(PasswordHasher.prototype, 'verify');
    onTestFinished(() => {
      verify.mockRestore();
    });

    await expect(accounts.attempt('nobody', 'a long passphrase')).resolves.toBeNull();
    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify.mock.calls[0]?.[1]).toMatch(/^\$pbkdf2-sha256\$i=100\$A{22}\$A{43}$/);

    await accounts.create('ada', '', 'a long passphrase', Role.Owner);
    const all = vi.spyOn(store, 'all');
    const password = vi.spyOn(store, 'password');
    await accounts.attempt('nobody', 'a long passphrase');
    expect(verify.mock.calls[1]?.[1]).toMatch(/^\$pbkdf2-sha256\$i=100\$A{22}\$A{43}$/);
    expect(all).not.toHaveBeenCalled();
    expect(password).not.toHaveBeenCalled();
  });

  it('fingerprints the password hash: the same while it stays, another once it changes', async () => {
    const ada = await accounts.create('ada', '', 'a long passphrase', Role.Owner);
    const before = await accounts.fingerprint(ada);

    expect(before).toMatch(/^[0-9a-f]{64}$/);
    expect(await accounts.fingerprint(ada)).toBe(before);
    expect(before).not.toBe(await store.password(ada.id));

    await accounts.setPassword(ada, 'a newer passphrase');
    expect(await accounts.fingerprint(ada)).not.toBe(before);
    // No hash (the account is gone): the SHA-256 of nothing, which no session holds.
    vi.spyOn(store, 'password').mockResolvedValueOnce(null);
    expect(await accounts.fingerprint(ada)).toMatch(/^e3b0c442/);
  });

  it('rehashes a right password whose hash has fewer iterations than the hasher', async () => {
    await new Accounts(store, new PasswordHasher({ iterations: 50 }), new FrozenClock(NOW)).create(
      'ada',
      '',
      'a long passphrase',
      Role.Owner,
    );

    await accounts.attempt('ada', 'a wrong passphrase');
    expect(await store.password(1)).toMatch(/i=50\$/);

    await accounts.attempt('ada', 'a long passphrase');
    expect(await store.password(1)).toMatch(/i=100\$/);
    await expect(accounts.attempt('ada', 'a long passphrase')).resolves.toMatchObject({ id: 1 });
  });

  it('finds and lists accounts, and turns a second factor off', async () => {
    const ada = await accounts.create('ada', '', 'a long passphrase', Role.Owner);
    await store.setTwoFactor(1, { secret: 'sealed', confirmedAt: NOW, recovery: ['h'], lastStep: 3 }, NOW);

    expect((await accounts.findByUsername(' Ada '))?.twoFactor).toBe(true);
    expect((await accounts.find(1))?.username).toBe('ada');
    expect(await accounts.all()).toHaveLength(1);

    await accounts.resetTwoFactor(ada);
    expect(await store.twoFactor(1)).toEqual({ secret: null, confirmedAt: null, recovery: [], lastStep: null });
    expect((await accounts.find(1))?.twoFactor).toBe(false);
  });
});
