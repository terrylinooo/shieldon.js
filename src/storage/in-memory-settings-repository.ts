import type { SettingsRepository } from '../contracts/settings-repository.js';
import { byKey } from '../support/entries.js';
import { settle } from '../support/promise.js';
import { SettingValues } from './setting-values.js';

/**
 * A SettingsRepository that lives in the current Node process. Meant for
 * tests. Values are kept as JSON, like every other store, so they read back
 * exactly as a database would return them.
 */
export class InMemorySettingsRepository implements SettingsRepository {
  /** JSON values by key. */
  private readonly values = new Map<string, string>();

  all(): Promise<ReadonlyMap<string, unknown>> {
    return settle(
      () =>
        new Map(
          [...this.values].map(([key, json]): [string, unknown] => [key, SettingValues.decode(json)]).sort(byKey),
        ),
    );
  }

  get(key: string, defaultValue: unknown = null): Promise<unknown> {
    return settle(() => {
      const json = this.values.get(SettingValues.assertKey(key));

      return json === undefined ? defaultValue : SettingValues.decode(json);
    });
  }

  put(values: ReadonlyMap<string, unknown>): Promise<void> {
    return settle(() => {
      for (const [key, json] of SettingValues.encodeAll(values)) {
        this.values.set(key, json);
      }
    });
  }

  forget(...keys: string[]): Promise<void> {
    return settle(() => {
      for (const key of keys.map((key) => SettingValues.assertKey(key))) {
        this.values.delete(key);
      }
    });
  }
}
