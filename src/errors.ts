/**
 * The error hierarchy, mirroring PHP's SPL exceptions (see PORTING.md).
 *
 * `InvalidArgumentException` becomes `InvalidArgumentError`,
 * `RuntimeException` becomes `RuntimeError`, and Shieldon's own exception
 * classes extend the one their PHP class extends, with an `Error` suffix.
 * PHP's `TypeError` (a value of the wrong type, such as a float where an
 * int is declared) stays JavaScript's built-in `TypeError`.
 */

/** The base of every error Shieldon throws on purpose. */
export class ShieldonError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** A value outside what a function accepts (PHP `InvalidArgumentException`). */
export class InvalidArgumentError extends ShieldonError {}

/** A failure only known at run time, such as a broken file (PHP `RuntimeException`). */
export class RuntimeError extends ShieldonError {}

/** A bug in the calling code, such as a ban on a verdict that is not a deny (PHP `LogicException`). */
export class LogicError extends ShieldonError {}
