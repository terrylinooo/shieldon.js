/**
 * What sort of stage of the inspection pipeline something is.
 */
export const StageKind = {
  /** Decides from what one request looks like: its address, headers, user agent, or a stored rule. */
  Rule: 'rule',
  /** Counts requests per client over time and challenges or queues those over a limit. */
  Filter: 'filter',
  /** An app's own stage, or a component built in the panel. */
  Custom: 'custom',
} as const;

export type StageKind = (typeof StageKind)[keyof typeof StageKind];
