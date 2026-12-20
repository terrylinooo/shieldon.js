/**
 * Settings edited at run time, for example in the admin panel. They are
 * layered over the static configuration.
 *
 * Keys are a letter followed by up to 190 of `[A-Za-z0-9_.-]`, for example
 * `filters.frequency.per_minute`.
 * Values are null, booleans, numbers, strings or arrays of those; a value
 * reads back exactly as it was written. PHP keeps ints and floats apart,
 * JavaScript cannot (PORTING.md, deviation #20). Storing null keeps the key
 * with a null value, which is not the same as forgetting it.
 */
export interface SettingsRepository {
  /** Every stored setting, sorted by key. */
  all(): Promise<ReadonlyMap<string, unknown>>;

  /**
   * One setting, or `defaultValue` (null when omitted) when the key is not stored.
   *
   * @throws {InvalidArgumentError} (rejects) when the key is not valid.
   */
  get(key: string, defaultValue?: unknown): Promise<unknown>;

  /**
   * Store several settings at once: either all of them are written or,
   * when one fails, none.
   *
   * @throws {InvalidArgumentError} (rejects) when a key or a value is not valid.
   */
  put(values: ReadonlyMap<string, unknown>): Promise<void>;

  /**
   * Remove settings. Forgetting a key that is not stored is not an error.
   *
   * @throws {InvalidArgumentError} (rejects) when a key is not valid.
   */
  forget(...keys: string[]): Promise<void>;
}
