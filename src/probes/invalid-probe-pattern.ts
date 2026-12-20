import { InvalidArgumentError } from '../errors.js';

/**
 * A probe pattern, or a catalogue of them, that cannot be used. The
 * message quotes the pattern and says what is wrong with it;
 * `inExceptions` says whether it is one of a catalogue's exceptions (or
 * their count) rather than of its groups.
 */
export class InvalidProbePatternError extends InvalidArgumentError {
  constructor(
    message: string,
    readonly inExceptions = false,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }

  /** This error, as one of a catalogue's exceptions (PHP `inExceptions()`). */
  asException(): InvalidProbePatternError {
    return this.inExceptions ? this : new InvalidProbePatternError(this.message, true, { cause: this });
  }
}
