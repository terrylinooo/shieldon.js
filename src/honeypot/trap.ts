import { asciiLower } from '../support/php.js';
import { InvalidTrapFileError } from './invalid-trap-file.js';

/** A trap as the trap file holds it. */
export interface TrapData {
  path: string;
  family: string;
  name: string;
}

/**
 * One decoy URL: a path no person ever asks for, which only the site's
 * scripts mention.
 *
 * - path: the path as the scripts carry it, from the site's root.
 * - family: the keyword it was made for ("paypal", "invoice"), so the
 *   front-end build can dress it up to fit.
 * - name: a JavaScript identifier the build may give it
 *   ("paypalCaptureUrl"); the build makes it unique in each file.
 *
 * A path is two to twelve segments of letters, digits, ".", "_", "~" and
 * "-", each starting with a letter, a digit or "_": no "." or ".." segment, no
 * "//", no trailing "/", no query and nothing to decode, so it reads the
 * same to every router and to RequestPath. Letter case does not count
 * when a request is matched (TrapSet.match()).
 */
export class Trap {
  static readonly PATH = /^(?:\/[A-Za-z0-9_][A-Za-z0-9._~-]*){2,12}$/;

  static readonly MAX_PATH = 200;

  static readonly FAMILY = /^[a-z0-9][a-z0-9-]{0,31}$/;

  static readonly NAME = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;

  /**
   * @throws {InvalidTrapFileError} when the path, the family or the name does not fit.
   */
  constructor(
    readonly path: string,
    readonly family: string,
    readonly name: string,
  ) {
    if (path.length > Trap.MAX_PATH || !Trap.PATH.test(path)) {
      throw new InvalidTrapFileError(
        `"${path}" is not a trap path: give two to twelve segments of letters, digits, ".", "_", "~" and "-", each starting with a letter, a digit or "_", at most ${String(Trap.MAX_PATH)} characters in all.`,
      );
    }

    if (!Trap.FAMILY.test(family)) {
      throw new InvalidTrapFileError(
        `The trap "${path}" has the family "${family}"; use lower case letters, digits and "-".`,
      );
    }

    if (!Trap.NAME.test(name)) {
      throw new InvalidTrapFileError(
        `The trap "${path}" has the name "${name}", which is not a JavaScript identifier.`,
      );
    }

    Object.freeze(this);
  }

  /** The key requests are matched by: the path in lower case. */
  key(): string {
    return asciiLower(this.path);
  }

  toArray(): TrapData {
    return { path: this.path, family: this.family, name: this.name };
  }
}
