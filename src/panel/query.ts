import type { IncomingMessage } from 'node:http';
import { requestUrl } from '../middleware/request.js';

/**
 * What a query parameter must be, as the PHP panel's Laravel rules say
 * (every one `nullable`: an empty value is no value): an integer within
 * bounds, one of a list, a string of at most `max` characters (and,
 * when `pattern` is given, matching its regex: Laravel's `regex`, with
 * the rule's own message), or an ISO 8601 date (PanelQuery.ISO_8601, and
 * a real date).
 *
 * @internal Not exported from the package root.
 */
export type QueryRule =
  | { kind: 'integer'; min: number; max: number }
  | { kind: 'in'; values: readonly string[] }
  | { kind: 'string'; max?: number; pattern?: { regex: RegExp; message: string } }
  | { kind: 'date' };

/** The result of checking a query: the values given, or the 422's messages by parameter. */
export type CheckedQuery<Field extends string> =
  | { values: Partial<Record<Field, string>>; errors: null }
  | { values: null; errors: Record<string, string[]> };

/**
 * A date, or a date and time with an optional offset: "since" and
 * "until" are ISO 8601, not the relative words ("tomorrow", "+1 day")
 * PHP's date parser would also take (PHP `LogController::ISO_8601`).
 */
const ISO_8601 = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** Laravel's `integer`: PHP's FILTER_VALIDATE_INT, which trims whitespace and takes a sign. */
const INTEGER = /^\s*[+-]?(?:0|[1-9]\d*)\s*$/;

/**
 * The Unix seconds of an ISO 8601 value (ISO_8601), to the second; a
 * value without an offset is UTC, as the PHP panel's app time zone. Null
 * when it is not one, or not a real date or time (2026-02-30, 25:00).
 *
 * @internal Not exported from the package root.
 */
export function isoSeconds(value: string): number | null {
  const found = ISO_8601.exec(value);

  if (found === null) {
    return null;
  }

  const [, year, month, day, hour = '0', minute = '0', second = '0', zone = 'Z'] = found;
  const parts = [year, month, day, hour, minute, second].map(Number) as [number, number, number, number, number, number];
  const [y, mo, d, h, mi, s] = parts;
  const time = Date.UTC(y, mo - 1, d, h, mi, s);
  const date = new Date(time);

  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) {
    return null;
  }

  const offset = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
  const shift = offset === null ? 0 : (offset[1] === '-' ? -1 : 1) * (Number(offset[2]) * 3600 + Number(offset[3]) * 60);

  return time / 1000 - shift;
}

/** "per_page" as a message names it: "per page". */
function attribute(field: string): string {
  return field.replaceAll('_', ' ');
}

/** PHP's is_numeric(): a decimal number, with a sign, a fraction or an exponent, and whitespace around it. */
const NUMERIC = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\s*$/;

/**
 * The messages of every rule `value` breaks, in the rules' order, as
 * Laravel gives them without `bail`. An integer's `min` and `max` measure
 * the number when the value is numeric (0.5), and its length in
 * characters when it is not (Laravel's getSize()), so "0.5" breaks both
 * `integer` and `min`, and "abc" only `integer`.
 */
function problems(field: string, value: string, rule: QueryRule): string[] {
  const name = attribute(field);

  switch (rule.kind) {
    case 'integer': {
      const messages: string[] = [];
      const size = NUMERIC.test(value) ? Number(value.trim()) : Array.from(value).length;

      if (!INTEGER.test(value)) {
        messages.push(`The ${name} field must be an integer.`);
      }

      if (size < rule.min) {
        messages.push(`The ${name} field must be at least ${String(rule.min)}.`);
      }

      if (size > rule.max) {
        messages.push(`The ${name} field must not be greater than ${String(rule.max)}.`);
      }

      return messages;
    }
    case 'in':
      return rule.values.includes(value) ? [] : [`The selected ${name} is invalid.`];
    case 'string': {
      const messages: string[] = [];

      if (rule.max !== undefined && Array.from(value).length > rule.max) {
        messages.push(`The ${name} field must not be greater than ${String(rule.max)} characters.`);
      }

      if (rule.pattern !== undefined && !rule.pattern.regex.test(value)) {
        messages.push(rule.pattern.message);
      }

      return messages;
    }
    case 'date':
      // Laravel's `date` asks PHP's strtotime(), which also takes words
      // ("tomorrow"): a value that is not ISO 8601 gets the format's
      // message alone here (PANEL.md, "The read-only pages").
      if (!ISO_8601.test(value)) {
        return [`The ${name} field format is invalid.`];
      }

      return isoSeconds(value) === null ? [`The ${name} field must be a valid date.`] : [];
  }
}

/**
 * The query of a request, by name: the first value of each parameter.
 *
 * @internal Not exported from the package root.
 */
export function queryOf(req: IncomingMessage): URLSearchParams {
  return new URL(requestUrl(req), 'http://localhost').searchParams;
}

/**
 * Check a request's query as the PHP panel's Laravel rules do, with
 * Laravel's English messages: each parameter given gets the message of
 * every rule it breaks; an empty one counts as not given (Laravel
 * turns it into null, and every rule here is nullable).
 *
 * @internal Not exported from the package root.
 */
export function checkQuery<Field extends string>(
  query: URLSearchParams,
  rules: Readonly<Record<Field, QueryRule>>,
): CheckedQuery<Field> {
  const values: Partial<Record<Field, string>> = {};
  const errors: Record<string, string[]> = {};

  for (const [field, rule] of Object.entries(rules) as [Field, QueryRule][]) {
    const value = query.get(field);

    if (value === null || value === '') {
      continue;
    }

    const messages = problems(field, value, rule);

    if (messages.length === 0) {
      values[field] = value;
    } else {
      errors[field] = messages;
    }
  }

  return Object.keys(errors).length > 0 ? { values: null, errors } : { values, errors: null };
}

/**
 * The page a list answers (PHP `Json::paging()`): `last_page` is at least 1.
 *
 * @internal Not exported from the package root.
 */
export function paging(total: number, page: number, perPage: number): Record<string, number> {
  return { total, page, per_page: perPage, last_page: Math.max(1, Math.ceil(total / perPage)) };
}

/** The page and its size of a checked query: 1 and 25 by default. */
export function pageOf(values: { page?: string; per_page?: string }): { page: number; perPage: number } {
  return { page: Number(values.page?.trim() ?? 1), perPage: Number(values.per_page?.trim() ?? 25) };
}
