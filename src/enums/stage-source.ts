/**
 * Where a stage of the inspection pipeline comes from.
 */
export const StageSource = {
  /** One of Shieldon's own rules and filters. */
  Builtin: 'builtin',
  /** A class of the app's own, listed in the configured stages. */
  App: 'app',
  /** A component built in the panel from conditions (Component). */
  Panel: 'panel',
} as const;

export type StageSource = (typeof StageSource)[keyof typeof StageSource];
