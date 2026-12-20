/**
 * Whether a component built in the panel needs every condition to hold, or one.
 */
export const ComponentMatch = {
  All: 'all',
  Any: 'any',
} as const;

export type ComponentMatch = (typeof ComponentMatch)[keyof typeof ComponentMatch];
