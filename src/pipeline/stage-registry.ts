import { ComponentStage } from '../components/component-stage.js';
import { StageSource } from '../enums/stage-source.js';
import { InvalidArgumentError } from '../errors.js';
import { describedStageOf, describeStage, type DescribedStage } from '../inspection/described-stage.js';
import type { Stage } from '../inspection/stage.js';
import { StageDescription } from '../inspection/stage-description.js';
import type { Settings } from '../settings/settings.js';
import { BuiltinStages } from './builtin-stages.js';
import { PipelineEntry, type StageClass } from './pipeline-entry.js';
import type { PipelineLayout } from './pipeline-layout.js';

/** What a stage's factory is given: the settings in force and the layout it is built for. */
export interface StageContext {
  readonly settings: Settings;
  readonly layout: PipelineLayout;
}

/**
 * Builds a stage. Called only while the stage is switched on, and again
 * only when the settings or the switched-on components change, so a
 * stage switched off never runs its constructor.
 */
export type StageFactory = (context: StageContext) => Stage | Promise<Stage>;

/** A stage of the app's built by a factory. */
export interface StageRegistration {
  create: StageFactory;
  /**
   * What the panel shows of the stage without building it: its class,
   * when it describes itself (a static describe() giving the id it is
   * registered under), or its description. Left out, the stage is known
   * by its id only, and the order check knows nothing about it.
   */
  describe?: DescribedStage | StageDescription;
}

/**
 * One stage of the app's, under its id: `true` for Shieldon's own stage
 * of that id, built from the settings; a Stage instance, used as it is;
 * or a StageRegistration, built by its factory. An instance or a factory
 * under the id of one of Shieldon's own stages replaces how it is built.
 */
export type StageSpec = true | Stage | StageRegistration;

/** The app's stages by id, in their default order (PHP `shieldon.stages`). */
export type StageMap = Readonly<Record<string, StageSpec>>;

/** A stage the registry knows: what the panel shows of it, and how it is built (null: Shieldon builds its own from the settings). */
export interface RegisteredStage {
  readonly entry: PipelineEntry;
  readonly create: StageFactory | null;
}

function isRegistration(spec: object): spec is StageRegistration {
  return typeof (spec as Partial<StageRegistration>).create === 'function';
}

function isStage(spec: object): spec is Stage {
  return typeof (spec as Partial<Stage>).inspect === 'function';
}

/**
 * The stages an app gives, in their default order, each with how it is
 * built: the configuration a PipelineCatalog arranges (PHP
 * `shieldon.stages` with the container's bindings).
 */
export class StageRegistry {
  /**
   * The stages of the PHP package's config/shieldon.php, in its order:
   * what Shieldon.create() runs when the configuration gives no `stages`.
   */
  static readonly DEFAULT: StageMap = Object.freeze({
    ip: true,
    rule_list: true,
    trusted_bots: true,
    honeypot: true,
    probes: true,
    user_agent: true,
    header: true,
    frequency: true,
  });

  readonly stages: readonly RegisteredStage[];

  private constructor(stages: readonly RegisteredStage[]) {
    this.stages = Object.freeze([...stages]);
    Object.freeze(this);
  }

  /**
   * The registry of an app's stages by id.
   *
   * @throws {InvalidArgumentError} naming the stage at fault: an id that does not fit, `true` for an id that is not one of Shieldon's own, a value that is no stage, or a description of another id.
   */
  static from(stages: StageMap): StageRegistry {
    const given: unknown = stages;

    if (typeof given !== 'object' || given === null || Array.isArray(given)) {
      throw new InvalidArgumentError('stages must map stage ids to stages.');
    }

    return new StageRegistry(Object.entries(stages).map(([id, spec]) => StageRegistry.register(id, spec)));
  }

  /**
   * The stages of a pipeline built by hand, as the panel shows them: each
   * known by its own description (or its class name), used as it is. A
   * ComponentStage in it is left out: the components come from their
   * repository.
   */
  static of(stages: Iterable<Stage>): StageRegistry {
    return new StageRegistry(
      [...stages]
        .filter((stage) => !(stage instanceof ComponentStage))
        .map((stage) => {
          const stageClass = stage.constructor as StageClass;

          return {
            entry: new PipelineEntry(
              describeStage(stage),
              BuiltinStages.isBuiltin(stageClass) ? StageSource.Builtin : StageSource.App,
              true,
              { stageClass },
            ),
            create: () => stage,
          };
        }),
    );
  }

  /** The stage registered under `id`; null for none. */
  find(id: string): RegisteredStage | null {
    return this.stages.find((stage) => stage.entry.id() === id) ?? null;
  }

  private static register(id: string, spec: unknown): RegisteredStage {
    if (!StageDescription.ID.test(id)) {
      throw new InvalidArgumentError(
        `stages: "${id}" is not a stage id: use lower case letters, digits, "_", "." and "-", starting with a letter.`,
      );
    }

    const builtin = BuiltinStages.classOf(id);

    if (spec === true) {
      if (builtin === null) {
        throw new InvalidArgumentError(
          `stages.${id}: true stands for one of Shieldon's own stages, and "${id}" is none.`,
        );
      }

      return {
        entry: new PipelineEntry(builtin.describe(), StageSource.Builtin, true, { stageClass: builtin }),
        create: null,
      };
    }

    if (typeof spec !== 'object' || spec === null || (!isRegistration(spec) && !isStage(spec))) {
      throw new InvalidArgumentError(`stages.${id} must be true, a Stage or { create, describe? }.`);
    }

    const [described, stageClass, create]: [StageDescription | null, StageClass | null, StageFactory] = isRegistration(
      spec,
    )
      ? StageRegistry.registration(id, spec)
      : [describedStageOf(spec)?.describe() ?? null, StageRegistry.classOf(spec), () => spec];

    if (described !== null && described.id !== id) {
      throw new InvalidArgumentError(
        `stages.${id}: the stage describes itself as "${described.id}"; register it under that id.`,
      );
    }

    if (builtin !== null) {
      return {
        entry: new PipelineEntry(builtin.describe(), StageSource.Builtin, true, { stageClass: builtin }),
        create,
      };
    }

    return {
      entry: new PipelineEntry(
        described ?? new StageDescription({ id, name: id, described: false }),
        StageSource.App,
        true,
        { stageClass },
      ),
      create,
    };
  }

  /** The class of a stage instance; null for a plain object. */
  private static classOf(stage: Stage): StageClass | null {
    const constructor = stage.constructor as StageClass | undefined;

    return constructor === undefined || constructor === Object ? null : constructor;
  }

  private static registration(
    id: string,
    spec: StageRegistration,
  ): [StageDescription | null, StageClass | null, StageFactory] {
    const { describe } = spec;
    const create: StageFactory = (context) => spec.create(context);

    if (describe === undefined) {
      return [null, null, create];
    }

    if (describe instanceof StageDescription) {
      return [describe, null, create];
    }

    const stageClass: unknown = describe;

    if (typeof stageClass !== 'function' || typeof (stageClass as Partial<DescribedStage>).describe !== 'function') {
      throw new InvalidArgumentError(
        `stages.${id}.describe must be a stage class with a static describe(), or a StageDescription.`,
      );
    }

    return [describe.describe(), stageClass as StageClass, create];
  }
}
