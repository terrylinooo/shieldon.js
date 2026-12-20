import { InvalidArgumentError } from '../errors.js';

/**
 * A trap file, or one of its traps, that cannot be used. The message
 * says what is wrong; it never quotes more of the file than a path.
 */
export class InvalidTrapFileError extends InvalidArgumentError {}
