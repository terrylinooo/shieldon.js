/**
 * File helpers.
 *
 * @internal Not exported from the package root.
 */
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

/**
 * The bytes of `path`, or null when it is not a readable regular file
 * (PHP's is_file() && is_readable()): a FIFO or a device such as
 * /dev/stdin or /dev/zero is refused, not read (it may block or never
 * end). Opened without blocking and checked on the open file, so it
 * cannot be swapped between the check and the read.
 */
export async function readRegularFile(path: string): Promise<Buffer | null> {
  try {
    // O_NONBLOCK: opening a FIFO with no writer returns at once; no effect on a regular file.
    const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);

    try {
      return (await handle.stat()).isFile() ? await handle.readFile() : null;
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}
