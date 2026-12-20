/**
 * What a stored rule does to the visitors of its IP address.
 */
export const RuleType = {
  /** Let the visitor through and skip every later stage. 2.x: action 1. */
  Allow: 'allow',
  /** Refuse the visitor. 2.x: action 0. */
  Deny: 'deny',
  /**
   * Challenge the visitor; passing the challenge lifts the ban. Repeated
   * attempts while banned escalate it to Deny. 2.x: action 2.
   */
  TemporaryDeny: 'temporary_deny',
} as const;

export type RuleType = (typeof RuleType)[keyof typeof RuleType];
