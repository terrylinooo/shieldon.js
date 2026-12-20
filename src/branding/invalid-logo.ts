import type { LogoProblem } from '../enums/logo-problem.js';
import { InvalidArgumentError } from '../errors.js';

/**
 * A file refused as a logo. `problem` says why without parsing the message.
 */
export class InvalidLogoError extends InvalidArgumentError {
  constructor(
    readonly problem: LogoProblem,
    message: string,
  ) {
    super(message);
  }
}
