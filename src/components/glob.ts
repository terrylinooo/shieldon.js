/**
 * Matches a string against a pattern where "*" stands for any run of
 * characters (none included), and every other character for itself.
 *
 * No regular expression is involved, so nothing backtracks: the first
 * and last pieces are compared in place, and each piece between the
 * stars is looked for once with indexOf(), leftmost first, which is
 * correct for "*" alone. Each search is at worst O(n·m) for a subject
 * of n characters and a piece of m, so a match is at worst O(n·p) for a
 * pattern of p characters.
 *
 * @internal Not exported from the package root.
 */
export class Glob {
  static matches(pattern: string, subject: string): boolean {
    const pieces = pattern.split('*');

    if (pieces.length === 1) {
      return pattern === subject;
    }

    const first = pieces.shift() ?? '';
    const last = pieces.pop() ?? '';
    const end = subject.length - last.length;

    if (end < first.length || !subject.startsWith(first) || !subject.endsWith(last)) {
      return false;
    }

    // The middle pieces must fit between the first piece and the last.
    const haystack = subject.slice(0, end);
    let position = first.length;

    for (const piece of pieces) {
      if (piece === '') {
        continue;
      }

      const found = haystack.indexOf(piece, position);

      if (found === -1) {
        return false;
      }

      position = found + piece.length;
    }

    return true;
  }
}
