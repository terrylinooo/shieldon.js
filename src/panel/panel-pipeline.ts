import type { ArrangedPipeline, ArrangedState } from '../pipeline/arranged-pipeline.js';
import type { PipelineCatalog } from '../pipeline/pipeline-catalog.js';
import type { PipelineLayout } from '../pipeline/pipeline-layout.js';
import type { Settings } from '../settings/settings.js';
import { sha256Hex } from '../support/crypto.js';
import type { PanelSettings } from './panel-settings.js';

/** The settings the Rule components page stores over the configuration (PHP `PipelineChanges::KEYS`). */
const KEYS = ['pipeline.order', 'pipeline.enabled', 'pipeline.disabled'] as const;

/** The pipeline as it stands: the settings in force, the layout under them, and why each stored component that does not fit is left out. */
export interface PipelineState {
  settings: Settings;
  layout: PipelineLayout;
  broken: ReadonlyMap<number, string>;
}

/**
 * The pipeline the panel shows and how the firewall runs it: `arranged`,
 * the firewall's ArrangedPipeline, which runs what the Rule components
 * page stores; `code`, an InspectionPipeline the app built by hand, which
 * the page only describes (its order and switches do not reach it); or
 * `none`, no firewall pipeline given to the panel.
 */
export type PanelPipelineKind = 'arranged' | 'code' | 'none';

/**
 * What the Rule components page, the dashboard and the System page read
 * of the pipeline (PHP `PipelineChanges`): the layout of the firewall's
 * own PipelineCatalog, with every stored component, and the version a
 * change is sent back with.
 *
 * @internal Not exported from the package root.
 */
export class PanelPipeline {
  constructor(
    private readonly settings: PanelSettings,
    readonly catalog: PipelineCatalog,
    readonly kind: PanelPipelineKind,
    /** The firewall's pipeline when it is an ArrangedPipeline: the System page builds it as a request does. */
    private readonly arranged: ArrangedPipeline | null,
  ) {}

  /** The pipeline as it stands now, read afresh, with every stored component that fits. */
  async current(): Promise<PipelineState> {
    const settings = await this.settings.load();
    const [components, broken] = await this.catalog.components.survey();

    return { settings, layout: this.catalog.arrange(settings, components), broken };
  }

  /** The firewall's pipeline built as a request builds it; null when the firewall does not run the arranged pipeline. */
  async running(): Promise<ArrangedState | null> {
    return this.arranged === null ? null : this.arranged.current();
  }

  /** Whether challenged visitors are banned for a while (PHP `PipelineChanges::temporaryBans()`). */
  static temporaryBans(settings: Settings): boolean {
    return settings.nullableInt('bans.temporary_seconds', 3600) !== null;
  }

  /**
   * A hash of what the Rule components page can change: the settings it
   * stores and every stored component. The page sends it back with a
   * change; one that no longer matches was made against a pipeline
   * someone else has changed since.
   */
  async version(settings: Settings): Promise<string> {
    const stored = Object.fromEntries(KEYS.map((key) => [key, settings.isStored(key) ? settings.strings(key) : null]));

    return sha256Hex(`${JSON.stringify(stored)}|${await this.catalog.components.version()}`).slice(0, 32);
  }
}
