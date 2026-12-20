import { byteLength } from '../support/php.js';

/** The longest path a challenged visitor is sent back to. */
export const MAX_RETURN_PATH = 2048;

/** Percent-encodes a run of characters outside printable ASCII as UTF-8 (a lone surrogate as U+FFFD). */
function encodeRun(run: string): string {
  return [...Buffer.from(run, 'utf8')].map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`).join('');
}

/**
 * The page a challenged visitor goes back to: a path on this host, or "/".
 *
 * Both ends use it: the challenge page, which puts the requested URL in
 * its form and its "get a new check" link, and the challenge handler,
 * which redirects to what the form sent back. Anything that could leave
 * the site (a scheme, "//host", a backslash, control characters, spaces)
 * becomes "/", so neither can serve as an open redirect, even for a
 * request such as `GET //evil.example/x`. Characters beyond ASCII (`/中`,
 * as a hand-written form may send) are percent-encoded as UTF-8, as a
 * browser would have sent them, so the path can go in a Location header.
 */
export function returnPath(value: unknown): string {
  if (
    typeof value !== 'string' ||
    // Encoding only lengthens it: a value already too long needs no closer look.
    value.length > MAX_RETURN_PATH ||
    // eslint-disable-next-line no-control-regex -- control characters are what it refuses
    !/^\/(?![/\\])[^\\\x00-\x20\x7f]*$/.test(value)
  ) {
    return '/';
  }

  const path = value.replace(/[^ -~]+/g, encodeRun);

  return byteLength(path) > MAX_RETURN_PATH ? '/' : path;
}
