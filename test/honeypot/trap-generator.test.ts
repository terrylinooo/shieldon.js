import { describe, expect, it } from 'vitest';
import { InvalidArgumentError, RuntimeError } from '../../src/errors.js';
import { Trap } from '../../src/honeypot/trap.js';
import { TrapGenerator, cryptoRandomizer } from '../../src/honeypot/trap-generator.js';
import type { TrapSet } from '../../src/honeypot/trap-set.js';
import { SeededRandomizer } from '../fakes/seeded-randomizer.js';

function seededGenerator(seed = 7): TrapGenerator {
  return new TrapGenerator(new SeededRandomizer(seed));
}

function paths(traps: TrapSet): string[] {
  return traps.traps.map((trap) => trap.path);
}

describe('TrapGenerator', () => {
  it('makes the number of traps asked, around the default keywords', () => {
    const traps = new TrapGenerator().generate(32, { now: new Date('2026-12-13T08:00:00Z') });
    const counts: Record<string, number> = {};

    for (const trap of traps.traps) {
      counts[trap.family] = (counts[trap.family] ?? 0) + 1;
    }

    expect(traps.traps).toHaveLength(32);
    expect((JSON.parse(traps.toJson()) as { generated_at: string }).generated_at).toBe('2026-12-13T08:00:00+00:00');
    // Spread evenly: every keyword twice.
    expect(counts).toEqual(Object.fromEntries(TrapGenerator.KEYWORDS.map((keyword) => [keyword, 2])));
  });

  it('makes paths that look real, each with a random id or token, in lower case', () => {
    const traps = seededGenerator().generate(100);

    for (const trap of traps.traps) {
      expect(trap.path).toMatch(Trap.PATH);
      expect(trap.path).toBe(trap.path.toLowerCase());
      expect(trap.path).toMatch(/\/(?:[0-9a-f]{6,10}|\d{5,7})(?:\/|$)/);
      expect(trap.name).toMatch(Trap.NAME);
      expect(trap.name).not.toMatch(/\d{3}|^(?:api|v\d|internal|rest)/);

      // A wallet's name shows in its paths.
      if (['apple-pay', 'paypal', 'google-pay'].includes(trap.family)) {
        expect(trap.path).toContain(`/${trap.family}/`);
      }
    }
  });

  it('names a trap after what it does', () => {
    const names = seededGenerator()
      .generate(100, { keywords: ['apple-pay'] })
      .traps.map((trap) => trap.name);

    expect([...new Set(names)].sort()).toEqual(
      ['paymentsApplePayValidateMerchant', 'checkoutApplePaySession', 'walletsApplePayMerchantSession'].sort(),
    );
  });

  it.each(['constructor', 'tostring', 'hasownproperty'])(
    'builds the general paths for a keyword named like an Object.prototype member (%s)',
    (keyword) => {
      const traps = seededGenerator().generate(8, { keywords: [keyword] }).traps;

      expect(traps).toHaveLength(8);

      for (const trap of traps) {
        expect(trap.family).toBe(keyword);
        expect(trap.path).toContain(`/${keyword}/`);
      }
    },
  );

  it('makes a different set each time', () => {
    expect(paths(new TrapGenerator().generate(16))).not.toEqual(paths(new TrapGenerator().generate(16)));
    expect(paths(seededGenerator(1).generate(16))).toEqual(paths(seededGenerator(1).generate(16)));
  });

  it('builds general traps around a keyword it has no templates for', () => {
    const traps = seededGenerator().generate(20, { keywords: ['crypto', 'paypal', 'crypto', '3ds'] });

    expect([...new Set(traps.traps.map((trap) => trap.family))].sort()).toEqual(['3ds', 'crypto', 'paypal']);

    for (const trap of traps.traps) {
      if (trap.family === 'crypto') {
        expect(trap.path).toContain('/crypto/');
        expect(trap.name.startsWith('crypto')).toBe(true);
      }

      if (trap.family === '3ds') {
        expect(trap.name.startsWith('endpoint3ds')).toBe(true);
      }
    }
  });

  it('never uses a path the app answers', () => {
    const refused: string[] = [];
    const traps = seededGenerator().generate(30, {
      keywords: ['paypal', 'order'],
      allowed: (path) => {
        // The app answers every PayPal checkout path.
        if (path.startsWith('/checkout/paypal/')) {
          refused.push(path);

          return false;
        }

        return true;
      },
    });

    expect(refused).not.toEqual([]);
    expect(traps.traps.filter((trap) => trap.path.startsWith('/checkout/paypal/'))).toEqual([]);
    expect(traps.traps).toHaveLength(30);
  });

  it('gives up when every path is refused', () => {
    expect(() => seededGenerator().generate(3, { keywords: ['paypal'], allowed: () => false })).toThrow(RuntimeError);
    expect(() => seededGenerator().generate(3, { keywords: ['paypal'], allowed: () => false })).toThrow(
      'Gave up after 151 paths',
    );
  });

  it.each([
    ['none', 0, [], 'between 1 and 100 traps, 0 asked'],
    ['too many', 101, [], 'between 1 and 100 traps, 101 asked'],
    ['upper case', 3, ['PayPal'], '"PayPal" is not a keyword'],
    ['a path', 3, ['pay/pal'], '"pay/pal" is not a keyword'],
    ['blank', 3, [''], '"" is not a keyword'],
  ])('refuses a count or a keyword out of bounds (%s)', (_name, count, keywords, message) => {
    expect(() => new TrapGenerator().generate(count, { keywords })).toThrow(InvalidArgumentError);
    expect(() => new TrapGenerator().generate(count, { keywords })).toThrow(message);
  });

  it('draws from the CSPRNG by default: every number in range, every item kept', () => {
    const drawn = new Set(Array.from({ length: 200 }, () => cryptoRandomizer.getInt(0, 3)));
    const items = [1, 2, 3, 4, 5];

    expect([...drawn].sort()).toEqual([0, 1, 2, 3]);
    expect(cryptoRandomizer.shuffleArray(items).sort()).toEqual(items);
    expect(cryptoRandomizer.shuffleArray([])).toEqual([]);
  });
});
