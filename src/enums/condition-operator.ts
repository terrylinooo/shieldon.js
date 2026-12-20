/**
 * How a condition of a component compares the part of the request it
 * reads with its value. None of them takes a regular expression, so no
 * condition can be slow to match whatever the request holds.
 */
export const ConditionOperator = {
  /** Exactly the value; case-insensitive for the method and the user agent. */
  Equals: 'equals',
  /** Starts with the value. */
  Prefix: 'prefix',
  /** The value with "*" standing for any run of characters, "/" included. */
  Glob: 'glob',
  /** Holds the value, case-insensitive. */
  Contains: 'contains',
  /** The header is sent and not blank; takes no value. */
  Present: 'present',
  /** The address is the value, or inside the CIDR range it names. */
  InRange: 'in_range',
} as const;

export type ConditionOperator = (typeof ConditionOperator)[keyof typeof ConditionOperator];
