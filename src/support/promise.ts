/**
 * Promise helpers for in-memory implementations of asynchronous contracts.
 *
 * @internal Not exported from the package root.
 */

/** The result of `run()` as a Promise: rejected, not thrown, when `run()` throws. */
export function settle<T>(run: () => T): Promise<T> {
  return new Promise((resolve) => {
    resolve(run());
  });
}

/**
 * Run `tasks`, at most `limit` at a time, and resolve to their results in
 * order. Rejects with the first error; tasks already started still run.
 */
export async function limited<T>(tasks: readonly (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results = new Array<T>(tasks.length);
  const queue = tasks.entries();
  const worker = async (): Promise<void> => {
    for (const [index, task] of queue) {
      results[index] = await task();
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));

  return results;
}
