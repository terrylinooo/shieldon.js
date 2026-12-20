import { describe, expect, it } from 'vitest';
import type { SettingsRepository } from '../../src/contracts/settings-repository.js';
import { InvalidArgumentError } from '../../src/errors.js';

export interface SettingsRepositoryFixture {
  settings: SettingsRepository;
}

/** 33 nested arrays around a leaf: one level more than a setting may nest. */
function nestedTooDeeply(): unknown {
  let value: unknown = 'leaf';

  for (let i = 0; i < 33; i++) {
    value = [value];
  }

  return value;
}

/**
 * The tests every SettingsRepository passes (PHP settingsRepositoryContract()).
 *
 * `fixture` gives the repository under test, set up afresh before each
 * test by the caller.
 */
export function settingsRepositoryContract(fixture: () => SettingsRepositoryFixture): void {
  describe('SettingsRepository contract', () => {
    it('starts empty', async () => {
      const { settings } = fixture();

      expect(await settings.all()).toEqual(new Map());
      expect(await settings.get('missing')).toBeNull();
      expect(await settings.get('missing', 'fallback')).toBe('fallback');
    });

    it('reads every value back exactly as written', async () => {
      const { settings } = fixture();
      const values = new Map<string, unknown>([
        ['filters.frequency.per_minute', 60],
        ['ratio', 1.0],
        ['half', 0.5],
        ['enabled', false],
        ['nothing', null],
        ['name', 'Shieldon 防火牆 "quoted" \\ /slashes/'],
        ['list', ['192.0.2.1', '2001:db8::/32']],
        ['map', { nested: { deep: true, count: 3 }, empty: [] }],
      ]);

      await settings.put(values);

      for (const [key, value] of values) {
        expect(await settings.get(key, 'default')).toEqual(value);
      }

      const all = await settings.all();

      expect([...all.keys()]).toEqual([...values.keys()].sort());
      expect(all).toEqual(values);
    });

    it('tells a stored null from a missing key', async () => {
      const { settings } = fixture();
      await settings.put(new Map([['nothing', null]]));

      expect(await settings.get('nothing', 'default')).toBeNull();
      expect(await settings.all()).toEqual(new Map([['nothing', null]]));
    });

    it('overwrites and sorts keys by byte order', async () => {
      const { settings } = fixture();
      await settings.put(
        new Map([
          ['b', 1],
          ['B', 2],
          ['a.b', 3],
          ['a_b', 4],
        ]),
      );
      await settings.put(new Map([['b', 'changed']]));

      expect([...(await settings.all())]).toEqual([
        ['B', 2],
        ['a.b', 3],
        ['a_b', 4],
        ['b', 'changed'],
      ]);
    });

    it('forgets keys', async () => {
      const { settings } = fixture();
      await settings.put(
        new Map([
          ['a', 1],
          ['b', 2],
          ['c', 3],
        ]),
      );
      await settings.forget('a', 'c', 'missing');
      await settings.forget();

      expect(await settings.all()).toEqual(new Map([['b', 2]]));
    });

    it('accepts an empty put', async () => {
      const { settings } = fixture();
      await settings.put(new Map());

      expect(await settings.all()).toEqual(new Map());
    });

    it.each(['', '1abc', 'abc\n', 'with space', 'semi;colon', 'k'.repeat(192)])(
      'rejects an invalid key (%j)',
      async (key) => {
        const { settings } = fixture();

        await expect(settings.get(key)).rejects.toThrow(InvalidArgumentError);
      },
    );

    it('forgets nothing when one key is invalid', async () => {
      const { settings } = fixture();
      await settings.put(new Map([['ok', 1]]));

      await expect(settings.forget('ok', 'not ok')).rejects.toThrow(InvalidArgumentError);
      expect(await settings.all()).toEqual(new Map([['ok', 1]]));
    });

    it.each<[string, () => unknown]>([
      ['an object', () => new Date(0)],
      ['infinity', () => Infinity],
      ['not a number', () => NaN],
      // A lone surrogate: the JavaScript string's counterpart of PHP's invalid UTF-8.
      ['invalid UTF-8', () => '\uD800('],
      ['a nested object', () => ({ list: [new Map()] })],
      // A function: what PHP's resource is to JSON, a value it cannot hold.
      ['a resource', () => () => null],
      ['nested too deeply', nestedTooDeeply],
      ['undefined', () => undefined],
      ['a bigint', () => 1n],
      ['an array with a hole', () => Object.assign([1], { 2: 3 })],
    ])('writes nothing when one value is invalid (%s)', async (_name, invalid) => {
      const { settings } = fixture();

      await expect(
        settings.put(
          new Map([
            ['valid', 1],
            ['invalid', invalid()],
          ]),
        ),
      ).rejects.toThrow(InvalidArgumentError);
      expect(await settings.all()).toEqual(new Map());
    });

    it('writes nothing when one key is invalid', async () => {
      const { settings } = fixture();

      await expect(
        settings.put(
          new Map([
            ['valid', 1],
            ['not valid', 2],
          ]),
        ),
      ).rejects.toThrow(InvalidArgumentError);
      expect(await settings.all()).toEqual(new Map());
    });
  });
}
