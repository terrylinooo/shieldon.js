import { SettingType } from '../enums/setting-type.js';
import type { Settings } from '../settings/settings.js';
import type { PanelContext, PanelHandler } from './context.js';
import { operation, type Operation } from './operations.js';
import { PanelSettings } from './panel-settings.js';
import { json, type Reply } from './replies.js';

/** The order and switches of the pipeline change on the Rule components page only. */
function isPipeline(key: string): boolean {
  return key.startsWith('pipeline.');
}

/**
 * The settings that can be changed at run time (PHP `SettingsController::show()`):
 * getSettings. Each comes with its type, bounds, the value in force,
 * whether that value is stored, the value of the static configuration
 * (`default`, which forgetting the stored value brings back) and the
 * stage whose option it is. A credential is never sent back, in clear or
 * sealed: its `value` and `default` are null, `set` and `default_set` say
 * whether each holds one, and it is listed only with
 * `edge_credentials:view`. Changing them (`updateSettings`) comes with
 * the Settings stage.
 *
 * @internal Not exported from the package root.
 */
export class SettingsApi {
  constructor(private readonly settings: PanelSettings) {}

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    return [
      operation(
        { operationId: 'getSettings', method: 'GET', path: '/api/settings', auth: 'signed_in', permissions: ['settings:view'] },
        (context) => this.show(context),
      ),
    ];
  }

  private async show(context: PanelContext): Promise<Reply> {
    const credentials = context.actor?.permissions.has('edge_credentials:view') === true;

    return json(200, this.payload(await this.settings.load(), credentials));
  }

  private payload(settings: Settings, credentials: boolean): { settings: Record<string, unknown>[] } {
    const defaults = this.settings.defaults();
    const list: Record<string, unknown>[] = [];

    for (const [key, setting] of this.settings.schema.all()) {
      if (isPipeline(key)) {
        continue;
      }

      if (setting.type === SettingType.Secret) {
        if (credentials) {
          list.push({
            key,
            type: setting.type,
            min: null,
            max: null,
            choices: [],
            suggestions: [],
            value: null,
            default: null,
            stored: settings.isStored(key),
            set: settings.get(key) !== null,
            default_set: defaults.get(key) !== null,
            stage: null,
          });
        }

        continue;
      }

      list.push({
        key,
        type: setting.type,
        min: setting.min,
        max: setting.max,
        // The CAPTCHA drivers in a select; the probe groups as checkboxes,
        // with any name a setting holds that the catalogue lost.
        choices:
          key === 'captcha.driver'
            ? PanelSettings.CAPTCHA_DRIVERS
            : key === 'probes.disabled_groups' || key === 'probes.enabled_groups'
              ? PanelSettings.groupChoices(settings, key)
              : setting.choices,
        // Names a free-text setting is likely to take; others are taken too.
        suggestions: key === 'edge.drivers' ? PanelSettings.EDGE_DRIVERS : [],
        value: settings.get(key),
        default: defaults.get(key),
        stored: settings.isStored(key),
        stage: PanelSettings.stageOf(key),
      });
    }

    return { settings: list };
  }
}
