/**
 * What a catalogue says of a path (ProbeCatalogue.find()): the group and
 * the pattern it matched, and the exception that lets it through, if any.
 */
export class ProbeMatch {
  /**
   * @param path The path as compared: decoded, resolved, in lower case.
   * @param group The group of the pattern, ProbeCatalogue.CUSTOM for an administrator's own.
   * @param pattern The pattern, in lower case.
   * @param exception The exception that matches the path too, which wins; null when none does.
   */
  constructor(
    readonly path: string,
    readonly group: string,
    readonly pattern: string,
    readonly exception: string | null = null,
  ) {
    Object.freeze(this);
  }

  /** Whether the path counts as a probe: no exception covers it. */
  isProbe(): boolean {
    return this.exception === null;
  }
}
