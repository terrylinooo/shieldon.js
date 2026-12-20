import { inspect } from 'node:util';
import { LogicError } from '../errors.js';

/**
 * A webhook URL, bot token or API token, kept out of what Node would
 * print or store. The alert senders (and, in stage 7, the edge drivers)
 * keep theirs in one.
 *
 * The value sits in an ES private field, which neither `util.inspect()`
 * (console.log) nor `JSON.stringify()` reads; `util.inspect()` shows
 * "[redacted]", and `JSON.stringify()` is refused, since the JSON would
 * hold the secret in clear, for a cache or a debugging tool to keep:
 * build the sender again from the configuration instead. A sender of
 * your own keeps its secret in one too, and is covered the same way.
 */
export class Secret {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
    Object.freeze(this);
  }

  /** The secret itself, for the request that needs it; never log it. */
  reveal(): string {
    return this.#value;
  }

  /**
   * @throws {LogicError} always: JSON.stringify() would write the secret out.
   */
  toJSON(): never {
    throw new LogicError(
      'A secret (a webhook URL, bot token or API token) is not serialized; build its owner again from the configuration.',
    );
  }

  /** What `util.inspect()` (and so console.log) shows. */
  [inspect.custom](): string {
    return 'Secret { value: [redacted] }';
  }

  /** What `String(secret)` and a template literal give. */
  toString(): string {
    return '[redacted]';
  }
}
