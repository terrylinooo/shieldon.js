import { ConditionOperator } from './condition-operator.js';

/**
 * What part of the request a condition of a component reads.
 */
export const ConditionField = {
  /** The path, decoded, with a leading slash and without the query string. */
  Path: 'path',
  /** The HTTP method, such as GET. */
  Method: 'method',
  /** A header, by name. */
  Header: 'header',
  UserAgent: 'user_agent',
  /** The client IP, against an address or a CIDR range. */
  Ip: 'ip',
} as const;

export type ConditionField = (typeof ConditionField)[keyof typeof ConditionField];

/**
 * The operators a field takes; the first is the one a form offers first
 * (PHP `ConditionField::operators()`).
 */
export function conditionFieldOperators(field: ConditionField): readonly ConditionOperator[] {
  switch (field) {
    case ConditionField.Path:
      return [ConditionOperator.Prefix, ConditionOperator.Equals, ConditionOperator.Glob];
    case ConditionField.Method:
      return [ConditionOperator.Equals];
    case ConditionField.Header:
      return [ConditionOperator.Present, ConditionOperator.Equals, ConditionOperator.Contains];
    case ConditionField.UserAgent:
      return [ConditionOperator.Contains, ConditionOperator.Equals];
    case ConditionField.Ip:
      return [ConditionOperator.InRange];
  }
}
