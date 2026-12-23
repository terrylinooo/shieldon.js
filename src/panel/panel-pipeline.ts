import { ComponentStage } from '../components/component-stage.js';
import { Component } from '../components/component.js';
import type { ComponentRepository } from '../contracts/component-repository.js';
import { StageSource } from '../enums/stage-source.js';
import { describeStage } from '../inspection/described-stage.js';
import type { InspectionPipeline } from '../inspection/inspection-pipeline.js';
import type { Stage } from '../inspection/stage.js';
import { BuiltinStages } from '../pipeline/builtin-stages.js';
import { PipelineEntry, type StageClass } from '../pipeline/pipeline-entry.js';
import { PipelineLayout } from '../pipeline/pipeline-layout.js';
import type { Settings } from '../settings/settings.js';
import { InvalidArgumentError } from '../errors.js';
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
 * Which stages the pipeline can run, and in which order (PHP
 * `PipelineCatalog` and `PipelineChanges::current()`): the stages of the
 * app's pipeline (the `pipeline` option), which are the configuration and
 * its default order; Shieldon's own stages it leaves out, switched off;
 * and the components built in the panel. What the Rule components page
 * stored over them (`pipeline.order`, `pipeline.enabled`,
 * `pipeline.disabled`) goes over that; see PipelineLayout.
 *
 * The app's pipeline is read for its stages' classes and descriptions
 * only, never run; a component stage in it is the component's, read
 * from the component store instead.
 *
 * @internal Not exported from the package root.
 */
export class PanelPipeline {
  constructor(
    private readonly settings: PanelSettings,
    readonly components: ComponentRepository,
    private readonly pipeline: InspectionPipeline | null,
  ) {}

  /** The pipeline as it stands now, read afresh. */
  async current(): Promise<PipelineState> {
    const settings = await this.settings.load();
    const [components, broken] = await this.components.survey();

    return { settings, layout: this.layout(settings, components), broken };
  }

  /**
   * The layout under `settings` with `components`.
   *
   * @throws {InvalidArgumentError} when two different stage classes of the app's pipeline share an id.
   */
  layout(settings: Settings, components: readonly Component[]): PipelineLayout {
    return PipelineLayout.arrange(
      this.configured().map(([stageClass, stage]) => PanelPipeline.entry(stageClass, stage)),
      BuiltinStages.CLASSES.map(
        (stageClass) => new PipelineEntry(stageClass.describe(), StageSource.Builtin, true, { stageClass }),
      ),
      components.map(
        (component) => new PipelineEntry(component.describe(), StageSource.Panel, false, { component }),
      ),
      {
        order: settings.isStored('pipeline.order') ? settings.strings('pipeline.order') : null,
        enabled: settings.strings('pipeline.enabled'),
        disabled: settings.strings('pipeline.disabled'),
      },
    );
  }

  /**
   * The stage of the app's pipeline `entry` stands for, to run in a dry run.
   *
   * @throws {InvalidArgumentError} when the app's pipeline has none (a component, or a built-in stage it leaves out).
   */
  stageOf(entry: PipelineEntry): Stage {
    const found = this.configured().find(([stageClass]) => stageClass === entry.stageClass);

    if (found === undefined) {
      throw new InvalidArgumentError(`${entry.id()} is not a stage of the app's pipeline.`);
    }

    return found[1];
  }

  /** The ids of the components the stored switches turn on (PHP `PipelineCatalog::componentsOn()`). */
  static componentsOn(settings: Settings): number[] {
    const off = new Set(settings.strings('pipeline.disabled'));

    return settings
      .strings('pipeline.enabled')
      .filter((stageId) => !off.has(stageId))
      .map((stageId) => Component.idOf(stageId))
      .filter((id): id is number => id !== null);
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

    return sha256Hex(`${JSON.stringify(stored)}|${await this.components.version()}`).slice(0, 32);
  }

  /** The stages of the app's pipeline written in code, each with its class: the configuration. */
  private configured(): [StageClass, Stage][] {
    return (this.pipeline?.list() ?? [])
      .filter((stage) => !(stage instanceof ComponentStage))
      .map((stage) => [stage.constructor as StageClass, stage]);
  }

  /** The entry of a stage of the app's pipeline: Shieldon's own or the app's, described or known by its class name. */
  private static entry(stageClass: StageClass, stage: Stage): PipelineEntry {
    return new PipelineEntry(
      describeStage(stage),
      BuiltinStages.isBuiltin(stageClass) ? StageSource.Builtin : StageSource.App,
      true,
      { stageClass },
    );
  }
}
