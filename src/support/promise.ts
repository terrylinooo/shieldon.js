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
