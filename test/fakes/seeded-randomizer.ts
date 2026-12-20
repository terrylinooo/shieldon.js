import type { Randomizer } from '../../src/honeypot/trap-generator.js';

/**
 * A Randomizer that draws the same numbers for the same seed (PHP's
 * `new Randomizer(new Mt19937($seed))` in TrapGeneratorTest). It is
 * mulberry32, not Mt19937: the tests compare two runs of one seed, never
 * the numbers PHP draws.
 */
export class SeededRandomizer implements Randomizer {
  private state: number;

  constructor(seed = 7) {
    this.state = seed >>> 0;
  }

  getInt(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  shuffleArray<T>(items: readonly T[]): T[] {
    const shuffled = [...items];

    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = this.getInt(0, i);
      [shuffled[i], shuffled[j]] = [shuffled[j] as T, shuffled[i] as T];
    }

    return shuffled;
  }

  /** A number in [0, 1). */
  private next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
