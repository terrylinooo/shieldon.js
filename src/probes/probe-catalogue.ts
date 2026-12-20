import { asciiLower, byteLength, debugType, rtrim } from '../support/php.js';
import { entriesOf } from '../support/entries.js';
import { InvalidProbePatternError } from './invalid-probe-pattern.js';
import { ProbeMatch } from './probe-match.js';
import { ProbePattern } from './probe-pattern.js';

/** Patterns by group name, in the order they are tried. */
export type ProbeGroups = Readonly<Record<string, Iterable<string>>> | ReadonlyMap<string, Iterable<string>>;

/** The patterns by their literal segment, and those without one. */
interface PatternIndex {
  readonly byLiteral: ReadonlyMap<string, readonly number[]>;
  readonly wild: readonly number[];
}

/**
 * The paths vulnerability scanners try, in named groups, and the
 * exceptions an administrator made, compiled once for ProbeRule.
 *
 * The groups Shieldon ships are DefaultCatalogue's; a platform passes
 * them, or its own (with the administrator's own patterns as the group
 * CUSTOM). A path is a probe when a pattern of a group matches it and no
 * exception does.
 *
 * Paths are compared as segments() reads them: decoded once and resolved
 * (Visitor.normalizedPath: no "//", "." or ".." segments), a "\" read as
 * "/" (as IIS does) and resolved again, each segment cut at a NUL
 * character, without trailing dots and spaces (as Windows does), in lower
 * case. So "/%2eenv", "//.env", "/x/../.env", "/.ENV", "/.env." and
 * "/.env%00.txt" are all "/.env". These are the spellings a server on
 * Windows, or a file system, reads as the same file; so "/report." is
 * read as "/report" too, which is why a pattern may not end a segment
 * with a dot.
 *
 * Each pattern is indexed by a segment of it without a star
 * (ProbePattern.literal): a path is compared only with the patterns whose
 * segment it has, and with those that have none ("/*.sql",
 * "**\/phpmyadmin*\/"), which every path is compared with (Glob, linear
 * in the path's length). A path longer than MAX_PATH bytes is not
 * compared (web servers refuse longer request lines by default).
 */
export class ProbeCatalogue {
  /** The group of the administrator's own patterns. */
  static readonly CUSTOM = 'custom';

  /** What a group's name may look like. */
  static readonly GROUP_NAME = /^[a-z][a-z0-9_]{0,31}$/;

  /** The most patterns a catalogue holds, its exceptions apart. */
  static readonly MAX_PATTERNS = 5000;

  static readonly MAX_PATH = 8192;

  private readonly patterns: readonly ProbePattern[];

  /** The group of each pattern, by its index in `patterns`. */
  private readonly groups: readonly string[];

  private readonly index: PatternIndex;

  private readonly exceptions: readonly ProbePattern[];

  private readonly exceptionIndex: PatternIndex;

  /**
   * @param groups Patterns by group name, in the order they are tried.
   * @param exceptions Patterns of the paths that are never probes.
   *
   * @throws {InvalidProbePatternError} when a group's name or a pattern does not fit, or there are more than MAX_PATTERNS (`inExceptions` for an exception's).
   */
  constructor(groups: ProbeGroups, exceptions: Iterable<string> = []) {
    const patterns: ProbePattern[] = [];
    const names: string[] = [];

    for (const [group, list] of entriesOf(groups)) {
      if (!ProbeCatalogue.GROUP_NAME.test(group)) {
        throw new InvalidProbePatternError(
          `"${group}" is not a probe group name: use lower case letters, digits and "_", starting with a letter.`,
        );
      }

      for (const pattern of list) {
        patterns.push(ProbeCatalogue.pattern(pattern));
        names.push(group);
      }
    }

    if (patterns.length > ProbeCatalogue.MAX_PATTERNS) {
      throw new InvalidProbePatternError(
        `A probe catalogue holds at most ${String(ProbeCatalogue.MAX_PATTERNS)} patterns, ${String(patterns.length)} given.`,
      );
    }

    const excepted: ProbePattern[] = [];

    for (const pattern of exceptions) {
      try {
        excepted.push(ProbeCatalogue.pattern(pattern));
      } catch (error) {
        throw (error as InvalidProbePatternError).asException();
      }
    }

    if (excepted.length > ProbeCatalogue.MAX_PATTERNS) {
      throw new InvalidProbePatternError(
        `A probe catalogue holds at most ${String(ProbeCatalogue.MAX_PATTERNS)} exceptions, ${String(excepted.length)} given.`,
        true,
      );
    }

    this.patterns = patterns;
    this.groups = names;
    this.index = ProbeCatalogue.indexOf(patterns);
    this.exceptions = excepted;
    this.exceptionIndex = ProbeCatalogue.indexOf(excepted);
    Object.freeze(this);
  }

  /**
   * What the catalogue says of a path: null when no pattern matches it,
   * else the first pattern that does (in the order of the groups), with
   * the exception that lets it through, if any.
   *
   * @param path The path decoded and resolved, as Visitor.normalizedPath holds it.
   */
  find(path: string): ProbeMatch | null {
    const segments = ProbeCatalogue.segments(path);

    if (segments === null || segments.length === 0) {
      return null;
    }

    const found = ProbeCatalogue.first(this.patterns, this.index, segments);

    if (found === null) {
      return null;
    }

    const exception = ProbeCatalogue.first(this.exceptions, this.exceptionIndex, segments);

    return new ProbeMatch(
      `/${segments.join('/')}`,
      this.groups[found] ?? '',
      this.patterns[found]?.pattern ?? '',
      exception === null ? null : (this.exceptions[exception]?.pattern ?? null),
    );
  }

  /** Whether a request for `path` is a probe: a pattern matches it, and no exception does. */
  isProbe(path: string): boolean {
    return this.find(path)?.isProbe() === true;
  }

  /** The number of patterns, the exceptions apart. */
  count(): number {
    return this.patterns.length;
  }

  /**
   * A decoded, resolved path as the patterns read it (see the class), by
   * segment; null when it is longer than MAX_PATH bytes.
   */
  static segments(path: string): string[] | null {
    if (byteLength(path) > ProbeCatalogue.MAX_PATH) {
      return null;
    }

    const segments: string[] = [];

    for (const raw of path.replaceAll('\\', '/').split('/')) {
      const nul = raw.indexOf('\0');
      const segment = nul === -1 ? raw : raw.slice(0, nul);

      if (segment === '..') {
        segments.pop();

        continue;
      }

      const trimmed = rtrim(asciiLower(segment), '. ');

      if (trimmed !== '') {
        segments.push(trimmed);
      }
    }

    return segments;
  }

  /**
   * @throws {InvalidProbePatternError}
   */
  private static pattern(pattern: unknown): ProbePattern {
    if (typeof pattern !== 'string') {
      throw new InvalidProbePatternError(`A probe pattern must be a string, ${debugType(pattern)} given.`);
    }

    return ProbePattern.parse(pattern);
  }

  private static indexOf(patterns: readonly ProbePattern[]): PatternIndex {
    const byLiteral = new Map<string, number[]>();
    const wild: number[] = [];

    patterns.forEach((pattern, number) => {
      if (pattern.literal === null) {
        wild.push(number);
      } else {
        const list = byLiteral.get(pattern.literal);

        if (list === undefined) {
          byLiteral.set(pattern.literal, [number]);
        } else {
          list.push(number);
        }
      }
    });

    return { byLiteral, wild };
  }

  /** The index of the first pattern that matches `segments`, or null. */
  private static first(
    patterns: readonly ProbePattern[],
    index: PatternIndex,
    segments: readonly string[],
  ): number | null {
    const candidates = [...index.wild];

    for (const segment of new Set(segments)) {
      candidates.push(...(index.byLiteral.get(segment) ?? []));
    }

    candidates.sort((a, b) => a - b);

    return candidates.find((number) => patterns[number]?.matches(segments) === true) ?? null;
  }
}
