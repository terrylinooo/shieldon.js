/**
 * What the firewall decides to do with a visitor.
 */
export const Action = {
  Allow: 'allow',
  Deny: 'deny',
  Challenge: 'challenge',
  Queue: 'queue',
} as const;

export type Action = (typeof Action)[keyof typeof Action];
