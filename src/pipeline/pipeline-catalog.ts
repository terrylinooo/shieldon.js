import { ComponentStage } from '../components/component-stage.js';
import { Component } from '../components/component.js';
import type { ComponentRepository } from '../contracts/component-repository.js';
import { StageSource } from '../enums/stage-source.js';
import type { Stage } from '../inspection/stage.js';
import type { Settings } from '../settings/settings.js';
import type { BuiltinStageFactory } from './builtin-stage-factory.js';
import { BuiltinStages } from './builtin-stages.js';
import { PipelineEntry } from './pipeline-entry.js';
import { PipelineLayout } from './pipeline-layout.js';
import type { StageRegistry } from './stage-registry.js';

/**
 * Which stages the pipeline can run, in which order it runs them, and how
 * each is built (PHP `PipelineCatalog`, with the container's bindings of
 * `ShieldonServiceProvider`): the app's stages (a StageRegistry), which
 * stay the default order; Shieldon's own stages they leave out, switched
 * off; and the components built in the panel. What the Rule components
 * page stored over the configuration (`pipeline.order`,
 * `pipeline.enabled`, `pipeline.disabled`) goes over them; see
 * PipelineLayout.
 *
 * The firewall's pipeline (ArrangedPipeline), the panel's pages, its
 * order check and its dry run all read and build the pipeline here, so
 * they never disagree on what runs.
 *
 * Nothing is built to describe it: a stage is described by its
 * registration, so a stage switched off never runs its constructor.
 */
export class PipelineCatalog {
  constructor(
    readonly registry: StageRegistry,
    readonly components: ComponentRepository,
    readonly builtins: BuiltinStageFactory,
  ) {
    Object.freeze(this);
  }

  /**
   * The layout under `settings` with `components` (every stored one by
   * default): what the panel shows.
   *
   * @throws {InvalidArgumentError} when two different stage classes share an id.
   * @throws {InvalidComponentError} (rejects) when `components` is left out and a stored component does not fit.
   */
  async layout(settings: Settings, components?: readonly Component[]): Promise<PipelineLayout> {
    return this.arrange(settings, components ?? (await this.components.all()));
  }

  /**
   * The layout the firewall runs: the same stages switched on as
   * layout(), but only the components switched on are read. A site that
   * runs none reads nothing for them.
   *
   * @throws {InvalidComponentError} (rejects) when a component switched on does not fit.
   */
  async running(settings: Settings): Promise<PipelineLayout> {
    const ids = PipelineCatalog.componentsOn(settings);

    return this.arrange(settings, ids.length === 0 ? [] : await this.components.only(ids));
  }

  /**
   * The layout under `settings` with `components`.
   *
   * @throws {InvalidArgumentError} when two different stage classes share an id.
   */
  arrange(settings: Settings, components: readonly Component[]): PipelineLayout {
    return PipelineLayout.arrange(
      this.registry.stages.map((stage) => stage.entry),
      BuiltinStages.CLASSES.map(
        (stageClass) => new PipelineEntry(stageClass.describe(), StageSource.Builtin, true, { stageClass }),
      ),
      components.map((component) => new PipelineEntry(component.describe(), StageSource.Panel, false, { component })),
      {
        order: settings.isStored('pipeline.order') ? settings.strings('pipeline.order') : null,
        enabled: settings.strings('pipeline.enabled'),
        disabled: settings.strings('pipeline.disabled'),
      },
    );
  }

  /**
   * The stage `entry` of `layout` stands for, built: a component's
   * ComponentStage, the app's instance or its factory's stage, or
   * Shieldon's own stage built from `settings`.
   *
   * @throws {TypeError} (rejects) when an app's factory gives something that is not a Stage.
   */
  async build(entry: PipelineEntry, layout: PipelineLayout, settings: Settings): Promise<Stage> {
    if (entry.component !== null) {
      return new ComponentStage(entry.component);
    }

    const id = entry.id();
    const create = this.registry.find(id)?.create ?? null;

    if (create === null) {
      return this.builtins.build(id, settings, PipelineCatalog.crawlersCheckedBefore(layout, id));
    }

    const stage: unknown = await create({ settings, layout });

    if (typeof stage !== 'object' || stage === null || typeof (stage as Partial<Stage>).inspect !== 'function') {
      throw new TypeError(`stages.${id}: the factory must give a Stage (an object with inspect()).`);
    }

    return stage as Stage;
  }

  /** Every stage of `layout` switched on, built, in the order they run. */
  async stages(layout: PipelineLayout, settings: Settings): Promise<Stage[]> {
    const stages: Stage[] = [];

    for (const entry of layout.enabled()) {
      stages.push(await this.build(entry, layout, settings));
    }

    return stages;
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

  /**
   * Whether the trusted crawlers' stage runs before the stage `id` (the
   * honeypot, the probes), so a crawler reaching it unverified is one
   * that stage could not check (PHP `crawlersCheckedBefore()`).
   */
  static crawlersCheckedBefore(layout: PipelineLayout, id: string): boolean {
    const ids = layout.ids();
    const bots = ids.indexOf(BuiltinStages.TRUSTED_BOTS);
    const position = ids.indexOf(id);

    return layout.isEnabled(BuiltinStages.TRUSTED_BOTS) && position !== -1 && bots < position;
  }
}
