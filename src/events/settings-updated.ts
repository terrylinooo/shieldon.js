/**
 * Dispatched after stored settings changed (UpdateSettings). Listeners
 * drop cached copies of the settings.
 */
export class SettingsUpdated {
  /** Keys whose values were stored. */
  readonly stored: readonly string[];
  /** Keys removed, so their static value applies again. */
  readonly forgotten: readonly string[];

  constructor(stored: readonly string[], forgotten: readonly string[]) {
    this.stored = Object.freeze([...stored]);
    this.forgotten = Object.freeze([...forgotten]);
    Object.freeze(this);
  }
}
