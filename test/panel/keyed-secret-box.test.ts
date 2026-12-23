import { describe, expect, it } from 'vitest';
import { InvalidArgumentError } from '../../src/errors.js';
import { KeyedSecretBox } from '../../src/panel/keyed-secret-box.js';
import { UnreadableSecretError } from '../../src/settings/unreadable-secret.js';

const KEY = 'k'.repeat(32);

describe('KeyedSecretBox', () => {
  it('seals a secret so only the same key and label open it', () => {
    const box = new KeyedSecretBox(KEY);
    const sealed = box.seal('JBSWY3DPEHPK3PXP');

    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain('JBSWY3DPEHPK3PXP');
    expect(box.seal('JBSWY3DPEHPK3PXP')).not.toBe(sealed);
    expect(box.open(sealed)).toBe('JBSWY3DPEHPK3PXP');
    expect(new KeyedSecretBox(KEY).open(sealed)).toBe('JBSWY3DPEHPK3PXP');
    expect(box.open(box.seal(''))).toBe('');
    expect(box.open(box.seal('ünïcödé 密'))).toBe('ünïcödé 密');

    expect(() => new KeyedSecretBox('j'.repeat(32)).open(sealed)).toThrow(UnreadableSecretError);
    expect(() => new KeyedSecretBox(KEY, 'another use').open(sealed)).toThrow(UnreadableSecretError);
  });

  it('refuses a sealed value that was altered or is not one', () => {
    const box = new KeyedSecretBox(KEY);
    const sealed = box.seal('a secret');
    const flipped = sealed.slice(0, -2) + (sealed.endsWith('AA') ? 'BA' : 'AA');

    for (const value of [flipped, 'v1.', 'v1.AAAA', sealed.slice(3), `v2.${sealed.slice(3)}`, 'sealed:terces a']) {
      expect(() => box.open(value), value).toThrow(UnreadableSecretError);
    }
  });

  it('takes a secret key of at least 32 characters', () => {
    expect(() => new KeyedSecretBox('k'.repeat(31))).toThrow(InvalidArgumentError);
    expect(() => new KeyedSecretBox('')).toThrow('openssl rand -base64 32');
    expect(Object.isFrozen(new KeyedSecretBox(KEY))).toBe(true);
  });
});
