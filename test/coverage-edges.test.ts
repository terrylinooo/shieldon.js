/*
 * tests/Core/CoverageEdgesTest.php: edge cases of several modules, kept
 * together as in PHP. "StageCost::rank orders costs from cheapest to
 * dearest" went to test/enums/enums.test.ts with its subject; the others
 * are here.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FormOptions } from '../src/captcha/form-options.js';
import { Bitmap, rgba } from '../src/captcha/raster/bitmap.js';
import { encodePng } from '../src/captcha/raster/png.js';
import { SliderCaptcha, forgetSliderBackgrounds } from '../src/captcha/slider-captcha.js';
import { FrozenClock } from '../src/clock/frozen-clock.js';
import { Glob } from '../src/components/glob.js';
import { InvalidTrapFileError } from '../src/honeypot/invalid-trap-file.js';
import { TrapSet } from '../src/honeypot/trap-set.js';
import { Visitor } from '../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../src/storage/in-memory-counter-store.js';

describe('coverage edges', () => {
  it('Glob::matches returns false when a middle segment is missing', () => {
    expect(Glob.matches('a*b*c', 'aXc')).toBe(false);
    expect(Glob.matches('a*b*c', 'axbxc')).toBe(true);
  });

  it('TrapSet::fromJson rejects syntactically ISO-like but impossible calendar dates', () => {
    const json = JSON.stringify({ version: TrapSet.VERSION, generated_at: '2026-99-99T00:00:00+00:00', traps: [] });

    expect(() => TrapSet.fromJson(json)).toThrow(InvalidTrapFileError);
    expect(() => TrapSet.fromJson(json)).toThrow('generated_at');
  });

  it('SliderCaptcha background disk cache reads valid entries, ignores corrupt entries and tolerates unwritable cache paths', async () => {
    const root = join(tmpdir(), `shieldon-slider-cache-${randomBytes(4).toString('hex')}`);
    mkdirSync(root, { recursive: true, mode: 0o700 });

    const makeBackground = (name: string): string => {
      // Just over twice the puzzle (640x320), so it is scaled and kept; no
      // larger, as encoding and decoding in pure TypeScript is slow under coverage.
      const picture = new Bitmap(700, 350);
      picture.fillRect(0, 0, 699, 349, rgba(12, 110, 109));
      const file = join(root, name);
      writeFileSync(file, encodePng(picture, false));

      return file;
    };

    const secret = 's'.repeat(32);
    const clock = new FrozenClock(1_767_225_600);
    const counters = new InMemoryCounterStore(clock);
    const visitor = new Visitor('192.0.2.1');
    const options = new FormOptions({ locale: 'en' });
    const render = async (background: string, cacheDirectory: string): Promise<string> => {
      // As the next process would: nothing decoded so far.
      forgetSliderBackgrounds();

      return (await SliderCaptcha.create(secret, counters, clock, { backgrounds: [background], cacheDirectory })).form(
        visitor,
        options,
      );
    };
    const pngs = (directory: string): string[] => readdirSync(directory).filter((name) => name.endsWith('.png'));

    try {
      // 1. The first render scales 700x350 to 640x320 and keeps the copy in the cache directory.
      const cacheDirectory = join(root, 'cache');
      const first = makeBackground('bg1.png');

      expect(await render(first, cacheDirectory)).toContain('data:image/');
      expect(pngs(cacheDirectory)).toHaveLength(1);

      // 2. The next process reads the kept copy.
      expect(await render(first, cacheDirectory)).toContain('data:image/');
      expect(pngs(cacheDirectory)).toHaveLength(1);

      // 3. A corrupt copy is ignored: the background is decoded again and the copy rewritten.
      const [kept = ''] = pngs(cacheDirectory);
      writeFileSync(join(cacheDirectory, kept), 'not-a-png');

      expect(await render(first, cacheDirectory)).toContain('data:image/');

      // 4. A cache directory that cannot be made (its parent is a file): nothing is kept.
      const blocker = join(root, 'blocker');
      writeFileSync(blocker, 'x');

      expect(await render(makeBackground('bg4.png'), join(blocker, 'nested'))).toContain('data:image/');

      // 5. A directory where the copy would go: the rename fails, nothing is kept.
      const readonly = join(root, 'readonly');
      const fifth = makeBackground('bg5.png');

      await render(fifth, readonly);
      const [name = ''] = pngs(readonly);
      rmSync(join(readonly, name));
      mkdirSync(join(readonly, name));

      expect(await render(fifth, readonly)).toContain('data:image/');
    } finally {
      forgetSliderBackgrounds();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
