/**
 * How serious a finding of the order judge is.
 */
export const FindingSeverity = {
  /** The order breaks what a stage promises; it is refused. */
  Error: 'error',
  /** The order works, but is questionable: dear, or not what it seems. */
  Warning: 'warning',
} as const;

export type FindingSeverity = (typeof FindingSeverity)[keyof typeof FindingSeverity];
