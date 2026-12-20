import { ConditionField, conditionFieldOperators } from '../enums/condition-field.js';
import { ConditionOperator } from '../enums/condition-operator.js';
import { InvalidArgumentError } from '../errors.js';
import { RequestPath } from '../http/request-path.js';
import type { Visitor } from '../inspection/visitor.js';
import { IpRange } from '../net/ip-range.js';
import { enumTryFrom } from '../support/enum.js';
import { asciiLower, asciiUpper, byteLength, containsIgnoringCase, phpGet, trim } from '../support/php.js';
import { Glob } from './glob.js';
import { InvalidComponentError } from './invalid-component.js';

/** The optional parts of a condition (PHP named arguments). */
export interface ConditionOptions {
  /** The header's name, for ConditionField.Header only. */
  header?: string | null;
  /** Whether the outcome is turned around. */
  negate?: boolean;
}

/** A condition as it is stored. */
export interface ConditionData {
  field: ConditionField;
  operator: ConditionOperator;
  value: string;
  header: string | null;
  negate: boolean;
}

/** `$data[$key] ?? null`: a missing key and null read the same. */
function given(data: unknown, key: string): unknown {
  return phpGet(data, key) ?? undefined;
}

/**
 * One condition of a component built in the panel: a part of the request
 * (ConditionField), how it is compared (ConditionOperator) and with what,
 * and whether the outcome is turned around (`negate`).
 *
 * The path compared is one reading of the request's (Visitor's
 * `normalizedPath` or `routerPath`; Component.matches() says which), and
 * a path value must be written resolved (decoded, without "//", ".",
 * ".." or a trailing "/"), so "/admin" cannot be walked around as
 * "/%61dmin" or "/admin/". "Starts with" stops at a segment: "/webhooks"
 * matches "/webhooks" and "/webhooks/github", not "/webhooksevil". A GET
 * condition also matches HEAD, which every framework answers as a GET.
 *
 * There is no regular expression anywhere: a path is matched exactly, by
 * its start or by a pattern with "*" (Glob), and text by containing a
 * fragment, so no value can make a match backtrack. Values are plain
 * text of at most MAX_VALUE bytes, without control characters.
 */
export class Condition {
  static readonly MAX_VALUE = 512;

  /** The most "*" a path pattern may hold. */
  static readonly MAX_STARS = 8;

  static readonly HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/;

  static readonly METHODS: readonly string[] = Object.freeze([
    'GET',
    'HEAD',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS',
  ]);

  // eslint-disable-next-line no-control-regex -- control characters are what it refuses
  private static readonly CONTROL = /[\x00-\x1F\x7F]/;

  readonly header: string | null;
  readonly negate: boolean;
  private readonly range: IpRange | null;

  /**
   * @param value What the request is compared with; empty for ConditionOperator.Present.
   * @throws {InvalidComponentError} when the condition does not fit, naming the field at fault.
   */
  constructor(
    readonly field: ConditionField,
    readonly operator: ConditionOperator,
    readonly value = '',
    options: ConditionOptions = {},
  ) {
    this.header = options.header ?? null;
    this.negate = options.negate ?? false;

    if (!conditionFieldOperators(field).includes(operator)) {
      throw new InvalidComponentError(`A ${field} condition cannot use "${operator}".`, 'operator');
    }

    if (field === ConditionField.Header) {
      if (this.header === null || !Condition.HEADER_NAME.test(this.header)) {
        throw new InvalidComponentError(
          'A header condition needs a header name of letters, digits and "-" (at most 64).',
          'header',
        );
      }
    } else if (this.header !== null) {
      throw new InvalidComponentError(`Only a header condition takes a header name, not a ${field} one.`, 'header');
    }

    this.range = this.check();
    Object.freeze(this);
  }

  /**
   * @param data `{field, operator, value?, header?, negate?}`
   * @throws {InvalidComponentError} when it does not fit.
   */
  static fromArray(data: unknown): Condition {
    const field = enumTryFrom(ConditionField, given(data, 'field'));
    const operator = enumTryFrom(ConditionOperator, given(data, 'operator'));

    if (field === null) {
      throw new InvalidComponentError(
        'Choose what the condition reads: path, method, header, user_agent or ip.',
        'field',
      );
    }

    if (operator === null) {
      throw new InvalidComponentError('Choose how the condition compares.', 'operator');
    }

    const value = given(data, 'value') ?? '';
    const header = given(data, 'header') ?? null;
    const negate = given(data, 'negate') ?? false;

    if (typeof value !== 'string') {
      throw new InvalidComponentError('The value must be text.', 'value');
    }

    if (header !== null && typeof header !== 'string') {
      throw new InvalidComponentError('The header name must be text.', 'header');
    }

    if (typeof negate !== 'boolean') {
      throw new InvalidComponentError('"negate" must be true or false.', 'negate');
    }

    return new Condition(field, operator, value, { header: header === '' ? null : header, negate });
  }

  toArray(): ConditionData {
    return {
      field: this.field,
      operator: this.operator,
      value: this.value,
      header: this.header,
      negate: this.negate,
    };
  }

  /**
   * @param path The reading of the path to compare; the resolved one (`normalizedPath`) when null.
   */
  matches(visitor: Visitor, path: string | null = null): boolean {
    return this.holds(visitor, path ?? visitor.normalizedPath) !== this.negate;
  }

  private holds(visitor: Visitor, path: string): boolean {
    switch (this.field) {
      case ConditionField.Path:
        switch (this.operator) {
          case ConditionOperator.Prefix:
            return this.startsWith(path);
          case ConditionOperator.Glob:
            return Glob.matches(this.value, path);
          default:
            return path === this.value;
        }
      case ConditionField.Method:
        return this.method(asciiUpper(visitor.method));
      case ConditionField.Header:
        return this.text(visitor.header(this.header ?? ''));
      case ConditionField.UserAgent:
        return this.text(visitor.userAgent);
      case ConditionField.Ip:
        return this.range?.contains(visitor.ip) ?? false;
    }
  }

  /**
   * Whether `path` is the value's path or below it, segment by segment.
   * An empty segment right after it is not below it: to the router,
   * "/webhooks/" (an encoded "/") and "/webhooks//x" are other routes.
   */
  private startsWith(path: string): boolean {
    return (
      this.value === '/' ||
      path === this.value ||
      (path.startsWith(`${this.value}/`) &&
        path.length > this.value.length + 1 &&
        path.charAt(this.value.length + 1) !== '/')
    );
  }

  private method(method: string): boolean {
    return method === this.value || (this.value === 'GET' && method === 'HEAD');
  }

  private text(subject: string | null): boolean {
    if (subject === null) {
      return false;
    }

    switch (this.operator) {
      case ConditionOperator.Present:
        return trim(subject) !== '';
      case ConditionOperator.Contains:
        return containsIgnoringCase(subject, this.value);
      default:
        return this.field === ConditionField.UserAgent
          ? asciiLower(subject) === asciiLower(this.value)
          : subject === this.value;
    }
  }

  /**
   * Check the value for the field and operator, and parse a range once.
   *
   * @throws {InvalidComponentError} when the value does not fit.
   */
  private check(): IpRange | null {
    if (this.operator === ConditionOperator.Present) {
      if (this.value !== '') {
        throw new InvalidComponentError('A "present" condition takes no value.', 'value');
      }

      return null;
    }

    if (trim(this.value) === '' || byteLength(this.value) > Condition.MAX_VALUE || Condition.CONTROL.test(this.value)) {
      throw new InvalidComponentError(
        `The value must be text of 1 to ${String(Condition.MAX_VALUE)} bytes, without control characters.`,
        'value',
      );
    }

    if (this.field === ConditionField.Path) {
      if (!this.value.startsWith('/')) {
        throw new InvalidComponentError('A path starts with "/".', 'value');
      }

      const route = RequestPath.normalize(this.value);

      if (route !== this.value) {
        throw new InvalidComponentError(
          `Write the path as the application sees it, decoded and without "//", ".", ".." or a trailing "/": ${route}`,
          'value',
        );
      }

      if (this.value.split('*').length - 1 > Condition.MAX_STARS) {
        throw new InvalidComponentError(`A path pattern may hold at most ${String(Condition.MAX_STARS)} "*".`, 'value');
      }
    }

    if (this.field === ConditionField.Method && !Condition.METHODS.includes(this.value)) {
      throw new InvalidComponentError(
        `The method must be one of ${Condition.METHODS.join(', ')}, in capitals.`,
        'value',
      );
    }

    if (this.field !== ConditionField.Ip) {
      return null;
    }

    try {
      return IpRange.parse(this.value);
    } catch (error) {
      if (error instanceof InvalidArgumentError) {
        throw new InvalidComponentError(error.message, 'value', { cause: error });
      }

      throw error;
    }
  }
}
