import { asciiLower } from '../support/php.js';
import { InvalidAlertSettingError } from './invalid-alert-setting.js';

/** The parts of a URL the alert module reads, as PHP's parse_url() splits it. */
export interface UrlParts {
  scheme: string | null;
  /** The user name and password, when the URL carries any (even empty ones). */
  userInfo: string | null;
  host: string;
  path: string;
  query: string;
}

const URL_PARTS = /^(?:([A-Za-z][A-Za-z0-9+.-]*):)?(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?/s;

/**
 * Splits `url` as PHP's parse_url() does for the parts the senders check
 * and AlertFailed redacts, or null where parse_url() fails: a port that is
 * not a number up to 65535.
 *
 * @internal Not exported from the package root.
 */
export function urlParts(url: string): UrlParts | null {
  // The pattern's every part is optional, so it matches any string.
  const [, scheme, authority, path = '', query = ''] = URL_PARTS.exec(url) ?? [];
  let userInfo: string | null = null;
  let host = authority ?? '';
  const at = host.lastIndexOf('@');

  if (at !== -1) {
    userInfo = host.slice(0, at);
    host = host.slice(at + 1);
  }

  const port = /:([^:\]]*)$/.exec(host);

  if (port !== null) {
    const digits = port[1] ?? '';

    if (digits !== '' && (!/^\d+$/.test(digits) || Number(digits) > 65_535)) {
      return null;
    }

    host = host.slice(0, port.index);
  }

  return { scheme: scheme ?? null, userInfo, host, path, query };
}

/**
 * Checks the URLs the senders are given, without quoting them.
 *
 * @param what What the URL is, for the message: "The Slack webhook URL".
 * @param key The setting it comes from, for InvalidAlertSettingError.key: "slack_webhook_url".
 * @throws {InvalidAlertSettingError} when `url` is not an https URL with a
 *   host, or carries a user name or password (https://user:pass@host/),
 *   which an inspection of a sender would show and an error would not
 *   redact; the message leaves the URL out.
 * @internal Not exported from the package root.
 */
export function assertHttps(what: string, key: string, url: string): void {
  const parts = urlParts(url);

  if (parts === null || asciiLower(parts.scheme ?? '') !== 'https' || parts.host === '') {
    throw new InvalidAlertSettingError(`${what} must be an https URL.`, key);
  }

  if (parts.userInfo !== null) {
    throw new InvalidAlertSettingError(
      `${what} must not carry a user name or password; put the credentials in the HTTP client instead.`,
      key,
    );
  }
}
