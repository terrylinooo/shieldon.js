import { beforeAny, rawUrlDecode, rtrim } from '../support/php.js';

/**
 * Two readings of a request path, which the components built in the
 * panel compare (Component.matches()):
 *
 * - routed(): what a router matches (Laravel's UriValidator): the raw
 *   path with its trailing "/" trimmed, then decoded once. "/%61dmin"
 *   and "/admin/" are "/admin", but a leading "//", "." and ".."
 *   segments stay, and so does a "/" that was encoded ("/admin%2F" is
 *   "/admin/", "/%2Fadmin" is "//admin"): a router routes none of them
 *   to "admin", and a catch-all route still answers them. An allow
 *   needs both readings to match (Component.matches()), so that stays
 *   on the safe side.
 * - normalize(): the path as it would be once resolved, which a web
 *   server, a proxy or the app itself may do: also without "//", "."
 *   or "..", so "/x/../admin" is "/admin".
 *
 * Both take the raw path (still percent-encoded, as in the request
 * line), percent-decode it once (so "%2561" stays "%61") and drop
 * anything from "?" or "#" on, and both start with "/". For a path
 * without "//", ".", ".." or an encoded "/", they are the same.
 */
export class RequestPath {
  static routed(path: string): string {
    const trimmed = rtrim(beforeAny(path, '?#'), '/');

    return rawUrlDecode(trimmed === '' ? '/' : trimmed);
  }

  static normalize(path: string): string {
    const segments: string[] = [];

    for (const segment of rawUrlDecode(beforeAny(path, '?#')).split('/')) {
      if (segment === '' || segment === '.') {
        continue;
      }

      if (segment === '..') {
        segments.pop();

        continue;
      }

      segments.push(segment);
    }

    return `/${segments.join('/')}`;
  }
}
