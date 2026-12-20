import { Glob } from '../components/glob.js';
import { asciiLower, trim } from '../support/php.js';
import { InvalidProbePatternError } from './invalid-probe-pattern.js';

/**
 * One path vulnerability scanners try, as an administrator writes it:
 *
 * - "/wp-login.php": that path, from the root.
 * - "/wp-admin/": a trailing "/" takes the path and everything below it.
 * - "**\/.env": "**\/" at the start matches at any depth ("/.env",
 *   "/api/.env", "/laravel/core/.env").
 * - "/*.sql", "**\/phpmyadmin*\/": "*" stands for any run of characters
 *   within one segment, none included; it never spans a "/".
 *
 * Letter case is ignored. Patterns are compared with paths decoded and
 * resolved (ProbeCatalogue.segments()), so they hold no "%", "." or ".."
 * segment, nor an empty one, nor a segment ending with a dot (a path's
 * trailing dots are dropped, so such a pattern would never match). A
 * pattern needs at least MIN_LITERAL characters besides "*" and "/", so
 * "/*" or "**\/*" cannot take every path, and at most MAX_STARS stars.
 *
 * No regular expression is built from it: a segment with a star is
 * matched by Glob, which never backtracks, and the others by comparing
 * strings. A path of n segments costs at most n tries of a pattern of k
 * segments ("**\/" only), each of k comparisons.
 */
export class ProbePattern {
  /**
   * What a pattern may look like (the panel checks it before storing
   * one; parse() checks the rest): "/" or "**\/", then segments of
   * letters, digits and the characters a URL path takes besides "%",
   * an optional trailing "/", at most MAX_LENGTH characters.
   */
  static readonly SYNTAX =
    /^(?=[^\n]{2,200}$)(?:\/|\*\*\/)[A-Za-z0-9._~!$&'()*+,;=:@-]+(?:\/[A-Za-z0-9._~!$&'()*+,;=:@-]+)*\/?$/;

  static readonly MAX_LENGTH = 200;

  /** The fewest characters besides "*" and "/" a pattern needs. */
  static readonly MIN_LITERAL = 3;

  static readonly MAX_STARS = 8;

  /**
   * Its first segment without a star, which every path it matches has
   * among its segments (ProbeCatalogue indexes it); null when each has one.
   */
  readonly literal: string | null;

  readonly segments: readonly string[];

  /**
   * @param pattern The pattern as written, in lower case.
   * @param anywhere Whether it matches at any depth ("**\/" at its start).
   * @param directory Whether it takes everything below its path too (a trailing "/").
   */
  private constructor(
    readonly pattern: string,
    readonly anywhere: boolean,
    readonly directory: boolean,
    segments: readonly string[],
  ) {
    this.segments = Object.freeze([...segments]);
    this.literal = segments.find((segment) => !segment.includes('*')) ?? null;
    Object.freeze(this);
  }

  /**
   * @throws {InvalidProbePatternError} when the pattern does not fit the syntax above.
   */
  static parse(pattern: string): ProbePattern {
    const lower = asciiLower(trim(pattern));

    if (!ProbePattern.SYNTAX.test(lower)) {
      throw new InvalidProbePatternError(
        `Probe pattern "${ProbePattern.quote(pattern)}" must start with "/" or "**/" and hold at most ${String(ProbePattern.MAX_LENGTH)} characters: letters, digits, "/", "*" and . _ ~ ! $ & ' ( ) + , ; = : @ -.`,
      );
    }

    const anywhere = lower.startsWith('**/');
    const directory = lower.endsWith('/');
    const segments = trim(lower.slice(anywhere ? 3 : 1), '/').split('/');

    for (const segment of segments) {
      if (segment === '.' || segment === '..' || segment.includes('**')) {
        throw new InvalidProbePatternError(
          `Probe pattern "${lower}" may not hold a "." or ".." segment, nor "**" but at its start.`,
        );
      }

      if (segment.endsWith('.')) {
        throw new InvalidProbePatternError(
          `Probe pattern "${lower}" may not end a segment with a dot: paths are compared without their trailing dots, so it would never match.`,
        );
      }
    }

    if (lower.replace(/[*/]/g, '').length < ProbePattern.MIN_LITERAL) {
      throw new InvalidProbePatternError(
        `Probe pattern "${lower}" needs at least ${String(ProbePattern.MIN_LITERAL)} characters besides "*" and "/", or it would take almost every path.`,
      );
    }

    if (lower.split('*').length - 1 - (anywhere ? 2 : 0) > ProbePattern.MAX_STARS) {
      throw new InvalidProbePatternError(
        `Probe pattern "${lower}" may hold at most ${String(ProbePattern.MAX_STARS)} stars.`,
      );
    }

    return new ProbePattern(lower, anywhere, directory, segments);
  }

  /**
   * Whether the path of `segments` (ProbeCatalogue.segments(): lower
   * case, resolved) is this pattern's.
   */
  matches(segments: readonly string[]): boolean {
    const size = this.segments.length;
    const count = segments.length;

    if (count < size || (!this.directory && !this.anywhere && count !== size)) {
      return false;
    }

    // Where the pattern's first segment may sit: the root, the one
    // place that ends the path, or (a directory at any depth) anywhere.
    const last = count - size;
    const starts = !this.anywhere
      ? [0]
      : !this.directory
        ? [last]
        : Array.from({ length: last + 1 }, (_, start) => start);

    return starts.some((start) => this.matchesAt(segments, start));
  }

  private matchesAt(segments: readonly string[], start: number): boolean {
    return this.segments.every((segment, offset) => {
      const subject = segments[start + offset] ?? '';

      return segment.includes('*') ? Glob.matches(segment, subject) : segment === subject;
    });
  }

  /**
   * The pattern as given, cut short and without control characters, to
   * quote in a message.
   */
  private static quote(pattern: string): string {
    // eslint-disable-next-line no-control-regex -- control characters are what it replaces
    const clean = pattern.replace(/[\x00-\x1F\x7F]/g, '?');
    const points = Array.from(clean);

    return points.length > 80 ? `${points.slice(0, 77).join('')}...` : clean;
  }
}
