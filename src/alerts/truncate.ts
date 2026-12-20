/** A lone surrogate: what keeps a JavaScript string from being well-formed UTF-16. */
const LONE_SURROGATE = /\p{Surrogate}/u;

/**
 * Shortens a message to a chat service's limit, ending it with "…".
 *
 * The limit counts characters (code points), or UTF-16 code units for
 * services that count like JavaScript (Telegram), where an emoji counts
 * twice. Text that is not well-formed (a lone surrogate) is cut by code
 * units, as PHP cuts text that is not valid UTF-8 by bytes.
 *
 * @param max The limit; the senders' are in the thousands. Below three,
 *   text that is not well-formed comes out as "...".
 * @internal Not exported from the package root.
 */
export function truncate(text: string, max: number, utf16 = false): string {
  if (LONE_SURROGATE.test(text)) {
    return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 3))}...`;
  }

  let length = 0;
  let kept = '';

  for (const char of text) {
    length += utf16 && char.length === 2 ? 2 : 1;

    if (length > max) {
      return `${kept}…`;
    }

    if (length < max) {
      kept += char;
    }
  }

  return text;
}
