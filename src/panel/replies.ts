import type { IncomingMessage } from 'node:http';
import { asciiLower } from '../support/php.js';
import type { Account } from './account.js';

/**
 * An answer of the panel, written once the session is saved.
 *
 * @internal Not exported from the package root.
 */
export interface Reply {
  status: number;
  headers: Readonly<Record<string, string>>;
  body: string | Uint8Array;
}

const STATUS_TEXT: Readonly<Record<number, string>> = {
  404: 'Not Found',
  405: 'Method Not Allowed',
  413: 'Content Too Large',
  419: 'Page Expired',
};

/**
 * What every JSON answer carries, as Laravel sends it on each: an
 * answer may hold a CSRF token, a TOTP secret or recovery codes, which no
 * shared cache keeps and no cache gives again unasked.
 */
const NO_CACHE = { 'Cache-Control': 'no-cache, private' } as const;

/** @internal Not exported from the package root. */
export function json(status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): Reply {
  return { status, headers: { 'Content-Type': 'application/json', ...NO_CACHE, ...headers }, body: JSON.stringify(body) };
}

/** 204, no body. @internal Not exported from the package root. */
export function noContent(): Reply {
  return { status: 204, headers: { ...NO_CACHE }, body: '' };
}

/**
 * The types of an Accept header, the most wanted first, as Symfony's
 * `Request::getAcceptableContentTypes()` lists them: sorted by `q` (1 by
 * default), the order of the header among equals; a type given twice
 * counts where it was given last.
 */
export function acceptableTypes(accept: string): string[] {
  const types = new Map<string, { q: number; index: number }>();

  for (const [index, item] of accept.split(',').entries()) {
    const [value = '', ...parameters] = item.split(';').map((part) => part.trim());
    const q = parameters.find((parameter) => /^q\s*=/i.test(parameter))?.replace(/^q\s*=\s*/i, '');

    if (value !== '') {
      types.delete(value);
      types.set(value, { q: q === undefined ? 1 : Number.parseFloat(q) || 0, index });
    }
  }

  return [...types.entries()].sort(([, a], [, b]) => b.q - a.q || a.index - b.index).map(([type]) => type);
}

/**
 * Whether the client expects JSON rather than a page, as Laravel's
 * `expectsJson()` decides: an XMLHttpRequest (not a PJAX one) whose most
 * wanted type is anything, or a most wanted type of JSON.
 */
export function expectsJson(req: IncomingMessage): boolean {
  const first = acceptableTypes(req.headers.accept ?? '')[0];
  // Symfony compares X-Requested-With exactly; Laravel's pjax() is PHP's
  // `== true`: any value but none, "" and "0".
  const ajax = req.headers['x-requested-with'] === 'XMLHttpRequest';
  const pjax = req.headers['x-pjax'];
  const anything = first === undefined || first === '*/*' || first === '*';
  const json = first !== undefined && (asciiLower(first).includes('/json') || asciiLower(first).includes('+json'));

  return (ajax && (pjax === undefined || pjax === '' || pjax === '0') && anything) || json;
}

/**
 * An error answer: JSON for a client that expects it (`message` as
 * given, empty by default), a bare page otherwise.
 *
 * @internal Not exported from the package root.
 */
export function error(
  req: IncomingMessage,
  status: number,
  headers: Readonly<Record<string, string>> = {},
  message = '',
): Reply {
  if (expectsJson(req)) {
    return json(status, { message }, headers);
  }

  const text = STATUS_TEXT[status] ?? 'Error';

  return {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers },
    body: `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${text}</title></head>\n<body><p>${String(status)} ${text}</p></body>\n</html>\n`,
  };
}

/**
 * 422, Laravel's validation answer: the messages by input, and the first
 * one as `message`, with "(and N more errors)" when there are more.
 *
 * @internal Not exported from the package root.
 */
export function invalid(errors: Readonly<Record<string, readonly string[]>>): Reply {
  const messages = Object.values(errors).flat();
  const more = messages.length - 1;
  const first = messages[0] ?? 'The given data was invalid.';

  return json(422, {
    message: more > 0 ? `${first} (and ${String(more)} more error${more === 1 ? '' : 's'})` : first,
    errors,
  });
}

/**
 * 429 of the sign-in throttle (PHP `Json::tooMany()`).
 *
 * @internal Not exported from the package root.
 */
export function tooMany(seconds: number, headers: Readonly<Record<string, string>> = {}): Reply {
  return json(
    429,
    { message: `Too many attempts. Try again in ${String(seconds)} seconds.`, reason: 'throttled', retry_after: seconds },
    { ...headers, 'Retry-After': String(seconds) },
  );
}

/**
 * A time as the contract writes it: UTC, seconds, `+00:00`
 * (`2026-12-01T08:30:00+00:00`).
 *
 * @internal Not exported from the package root.
 */
export function isoTime(seconds: number): string;
export function isoTime(seconds: number | null): string | null;
export function isoTime(seconds: number | null): string | null {
  return seconds === null ? null : new Date(seconds * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

/**
 * An account as the contract's `Account` (PHP `Json::account()`): no
 * secret in it.
 *
 * @internal Not exported from the package root.
 */
export function accountJson(account: Account): Record<string, unknown> {
  return {
    id: account.id,
    username: account.username,
    name: account.name,
    role: account.role,
    permissions: account.permissions.toArray(),
    custom: account.isCustom(),
    two_factor: account.twoFactor,
    last_login_at: isoTime(account.lastLoginAt),
    last_login_ip: account.lastLoginIp,
    created_at: isoTime(account.createdAt),
  };
}
