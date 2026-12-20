import type { Component } from '../components/component.js';
import type { StageSource } from '../enums/stage-source.js';
import type { StageDescription } from '../inspection/stage-description.js';

/** The class of a stage the configuration lists (PHP `class-string`): any class, described or not. */
export type StageClass = abstract new (...args: never[]) => unknown;

/** Where a stage comes from besides its source (PHP named arguments). */
export interface PipelineEntryOptions {
  /** The class of a stage written in code. */
  stageClass?: StageClass | null;
  /** The component of a stage built in the panel. */
  component?: Component | null;
}

/**
 * One stage of the pipeline as the Rule components page shows it: what
 * it is, where it comes from, and whether it runs. A stage written in
 * code has its `stageClass`; a component built in the panel its
 * `component`.
 */
export class PipelineEntry {
  readonly stageClass: StageClass | null;
  readonly component: Component | null;

  constructor(
    readonly stage: StageDescription,
    readonly source: StageSource,
    readonly enabled: boolean,
    options: PipelineEntryOptions = {},
  ) {
    this.stageClass = options.stageClass ?? null;
    this.component = options.component ?? null;
    Object.freeze(this);
  }

  id(): string {
    return this.stage.id;
  }

  switched(enabled: boolean): PipelineEntry {
    return new PipelineEntry(this.stage, this.source, enabled, {
      stageClass: this.stageClass,
      component: this.component,
    });
  }
}
