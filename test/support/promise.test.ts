import { describe, expect, it } from 'vitest';
import { limited, settle } from '../../src/support/promise.js';

describe('promise helpers', () => {
  it('settles a throwing callback as a rejection', async () => {
    await expect(
      settle(() => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(settle(() => 1)).resolves.toBe(1);
  });

  it('runs at most limit tasks at a time and keeps the order of the results', async () => {
    let running = 0;
    let most = 0;
    const tasks = [30, 10, 20, 0, 5].map((delay, index) => async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, delay));
      running -= 1;

      return index;
    });

    await expect(limited(tasks, 2)).resolves.toEqual([0, 1, 2, 3, 4]);
    expect(most).toBe(2);
    await expect(limited([], 4)).resolves.toEqual([]);
  });

  it('starts no task after one has failed, and lets the started ones finish', async () => {
    const started: number[] = [];
    const finished: number[] = [];
    let release = (): void => undefined;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tasks = [0, 1, 2, 3, 4].map((index) => async () => {
      started.push(index);

      if (index === 0) {
        throw new Error('first');
      }

      await slow;
      finished.push(index);

      return index;
    });

    await expect(limited(tasks, 2)).rejects.toThrow('first');
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(started).toEqual([0, 1]);
    expect(finished).toEqual([1]);
  });
});
