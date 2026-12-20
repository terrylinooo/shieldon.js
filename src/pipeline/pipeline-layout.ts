import { StageKind } from '../enums/stage-kind.js';
import { InvalidArgumentError } from '../errors.js';
import type { PipelineEntry } from './pipeline-entry.js';

/** What is stored over the configuration (the settings pipeline.order, pipeline.enabled and pipeline.disabled). */
export interface StoredLayout {
  /** The stored order, or null (or left out) when none is stored. */
  order?: readonly string[] | null;
  /** The stored ids of the stages switched on over the configuration. */
  enabled?: readonly string[];
  /** The stored ids of the stages switched off over the configuration. */
  disabled?: readonly string[];
}

/** The stages switched the other way than the configuration has them. */
export interface LayoutOverrides {
  enabled: string[];
  disabled: string[];
}

/** The settings that store a layout: the values to store by key, and the keys to forget. */
export interface LayoutSettings {
  values: Map<string, string[]>;
  forget: string[];
}

/** Whether two lists hold the same strings in the same order (PHP `===` on lists). */
function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * The stages of the pipeline in the order they run, each switched on or
 * off: what the configuration gives (the default), with what was stored
 * at run time over it (the settings pipeline.order, pipeline.enabled and
 * pipeline.disabled, which the Rule components page saves).
 *
 * The stored settings hold only what differs from the configuration, so
 * a later change to the configuration still takes effect:
 *
 * - The default order is the configured stages, in their order and
 *   switched on; then each built-in stage the configuration leaves out,
 *   switched off, right after the built-in that comes before it in
 *   BuiltinStages.CLASSES; then the components built in the panel,
 *   switched off, before the first filter.
 * - Switches: a stage in pipeline.enabled is on, one in
 *   pipeline.disabled is off (it wins should a stage be in both), and
 *   any other follows the configuration. Adding a built-in to the
 *   configured stages switches it on, removing one switches it off,
 *   unless the page switched it the other way.
 * - Order: pipeline.order holds positions only, and is stored only when
 *   it differs from the default. A stage it does not name (a class added
 *   to the configuration, a new component) is put right after the stage
 *   that comes before it in the default order.
 * - An id the stored settings name that no stage has (a class removed
 *   from the configuration, a deleted component) is left out and listed
 *   in `unknown`.
 */
export class PipelineLayout {
  /** The stages in the order they run. */
  readonly entries: readonly PipelineEntry[];

  /** The ids in the default order. */
  readonly defaults: readonly string[];

  /** Ids the stored settings name that no stage has. */
  readonly unknown: readonly string[];

  /** Each id's position in the entries. */
  private readonly index: ReadonlyMap<string, number>;

  /** Whether each id is on by default. */
  private readonly defaultSwitches: ReadonlyMap<string, boolean>;

  private constructor(
    entries: readonly PipelineEntry[],
    defaults: readonly string[],
    defaultSwitches: ReadonlyMap<string, boolean>,
    /** Whether anything is stored over the configuration. */
    readonly stored: boolean,
    unknown: readonly string[],
  ) {
    this.entries = Object.freeze([...entries]);
    this.defaults = Object.freeze([...defaults]);
    this.defaultSwitches = defaultSwitches;
    this.unknown = Object.freeze([...unknown]);

    const index = new Map<string, number>();

    entries.forEach((entry, position) => {
      index.set(entry.id(), position);
    });

    this.index = index;
    Object.freeze(this);
  }

  /**
   * @param configured The configured stages in their order, on (their `enabled` is ignored).
   * @param builtins Every built-in stage, in the order of BuiltinStages.CLASSES; those configured already are skipped.
   * @param components The components built in the panel, by id.
   * @param stored What is stored over the configuration.
   *
   * @throws {InvalidArgumentError} when two different classes, one of them not describing itself, share an id.
   */
  static arrange(
    configured: readonly PipelineEntry[],
    builtins: readonly PipelineEntry[],
    components: readonly PipelineEntry[],
    stored: StoredLayout = {},
  ): PipelineLayout {
    PipelineLayout.refuseNameClashes([...configured, ...builtins, ...components]);

    const byId = new Map<string, PipelineEntry>();

    for (const entry of configured) {
      if (!byId.has(entry.id())) {
        byId.set(entry.id(), entry.switched(true));
      }
    }

    // Each left-out built-in goes right after the built-in before it.
    const after = new Map<string, string[]>();
    let previous = '';

    for (const entry of builtins) {
      const id = entry.id();

      if (!byId.has(id)) {
        byId.set(id, entry.switched(false));
        PipelineLayout.append(after, previous, id);
      }

      previous = id;
    }

    const defaults = PipelineLayout.followers(after, '');
    const listed = new Set<string>();

    for (const entry of configured) {
      if (!listed.has(entry.id())) {
        listed.add(entry.id());
        defaults.push(entry.id(), ...PipelineLayout.followers(after, entry.id()));
      }
    }

    const firstFilter = defaults.findIndex((id) => byId.get(id)?.stage.kind === StageKind.Filter);
    const fresh: string[] = [];

    for (const entry of components) {
      if (!byId.has(entry.id())) {
        byId.set(entry.id(), entry.switched(false));
        fresh.push(entry.id());
      }
    }

    defaults.splice(firstFilter === -1 ? defaults.length : firstFilter, 0, ...fresh);

    const switches = new Map(Array.from(byId, ([id, entry]) => [id, entry.enabled] as const));

    return PipelineLayout.merge(
      byId,
      defaults,
      switches,
      stored.order ?? null,
      stored.enabled ?? [],
      stored.disabled ?? [],
    );
  }

  /**
   * This layout in another order and with other switches, as the Rule
   * components page saves it: `order` must name every stage once, and
   * `disabled` only stages there are. Every stage not in `disabled` is on.
   *
   * @throws {InvalidArgumentError} when `order` is not every stage once, or `disabled` names a stage there is not.
   */
  rearranged(order: readonly unknown[], disabled: readonly unknown[]): PipelineLayout {
    const strings = order.filter((id): id is string => typeof id === 'string');
    const off = disabled.filter((id): id is string => typeof id === 'string');
    const given = new Set(strings);

    if (
      strings.length !== order.length ||
      given.size !== order.length ||
      given.size !== this.index.size ||
      strings.some((id) => !this.index.has(id))
    ) {
      throw new InvalidArgumentError('The order must name every stage of the pipeline once.');
    }

    if (off.length !== disabled.length || off.some((id) => !this.index.has(id))) {
      throw new InvalidArgumentError('Only a stage of the pipeline can be switched off.');
    }

    const offSet = new Set(off);
    const on: string[] = [];
    const offOverrides: string[] = [];

    for (const [id, byDefault] of this.defaultSwitches) {
      const wanted = !offSet.has(id);

      if (wanted && !byDefault) {
        on.push(id);
      } else if (!wanted && byDefault) {
        offOverrides.push(id);
      }
    }

    return PipelineLayout.merge(
      this.byId(),
      this.defaults,
      this.defaultSwitches,
      sameList(strings, this.defaults) ? null : strings,
      on,
      offOverrides,
    );
  }

  /** The layout the configuration gives on its own, with nothing stored. */
  reset(): PipelineLayout {
    return PipelineLayout.merge(this.byId(), this.defaults, this.defaultSwitches, null, [], []);
  }

  /**
   * A stage that does not describe itself is known by its class name
   * (StageDescription.forClass()), and JavaScript class names are not
   * unique the way PHP's fully qualified names are: two packages may each
   * have a `CountryRule`, every anonymous class is "Stage", and a
   * minifier renames classes. Two different classes under one id would
   * otherwise be merged silently, the second never run, so they are
   * refused. The same class listed twice runs once, as in PHP; two
   * described classes that pick the same id are merged, as in PHP.
   */
  private static refuseNameClashes(entries: readonly PipelineEntry[]): void {
    const classes = new Map<string, PipelineEntry>();

    for (const entry of entries) {
      if (entry.stageClass === null) {
        continue;
      }

      const first = classes.get(entry.id());

      if (first === undefined) {
        classes.set(entry.id(), entry);
      } else if (first.stageClass !== entry.stageClass && (!first.stage.described || !entry.stage.described)) {
        throw new InvalidArgumentError(
          `Two different stage classes are both known as "${entry.id()}": give each a static describe() with its own id.`,
        );
      }
    }
  }

  private byId(): Map<string, PipelineEntry> {
    return new Map(this.entries.map((entry) => [entry.id(), entry] as const));
  }

  private static append(lists: Map<string, string[]>, key: string, id: string): void {
    const list = lists.get(key);

    if (list === undefined) {
      lists.set(key, [id]);
    } else {
      list.push(id);
    }
  }

  /** The built-ins that go after `id`, each followed by its own. */
  private static followers(after: ReadonlyMap<string, readonly string[]>, id: string): string[] {
    const ids: string[] = [];

    for (const next of after.get(id) ?? []) {
      ids.push(next, ...PipelineLayout.followers(after, next));
    }

    return ids;
  }

  private static merge(
    byId: ReadonlyMap<string, PipelineEntry>,
    defaults: readonly string[],
    switches: ReadonlyMap<string, boolean>,
    order: readonly string[] | null,
    enabled: readonly string[],
    disabled: readonly string[],
  ): PipelineLayout {
    const ids: string[] = [];
    const seen = new Set<string>();
    const unknown = new Set<string>();

    for (const id of order ?? []) {
      if (!byId.has(id)) {
        unknown.add(id);
      } else if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }

    // A stage the stored order does not name goes right after the stage
    // before it in the default order (first when none is).
    const follow = new Map<string, string[]>();
    let anchor = '';

    for (const id of defaults) {
      if (seen.has(id)) {
        anchor = id;
      } else {
        PipelineLayout.append(follow, anchor, id);
      }
    }

    const merged = [...(follow.get('') ?? [])];

    for (const id of ids) {
      merged.push(id, ...(follow.get(id) ?? []));
    }

    const on = new Set(enabled);
    const off = new Set(disabled);

    for (const id of [...enabled, ...disabled]) {
      if (!byId.has(id)) {
        unknown.add(id);
      }
    }

    // merged holds ids of byId only: the defaults, and the known ids of the order.
    const entries = merged.flatMap((id) => {
      const entry = byId.get(id);

      return entry === undefined
        ? []
        : [entry.switched(off.has(id) ? false : on.has(id) ? true : switches.get(id) === true)];
    });

    return new PipelineLayout(
      entries,
      defaults,
      switches,
      order !== null || enabled.length > 0 || disabled.length > 0,
      [...unknown],
    );
  }

  ids(): string[] {
    return [...this.index.keys()];
  }

  /** The stages switched on, in the order they run. */
  enabled(): PipelineEntry[] {
    return this.entries.filter((entry) => entry.enabled);
  }

  find(id: string): PipelineEntry | null {
    const position = this.index.get(id);

    return position === undefined ? null : (this.entries[position] ?? null);
  }

  isEnabled(id: string): boolean {
    return this.find(id)?.enabled ?? false;
  }

  /** Whether the order differs from the default one. */
  moved(): boolean {
    return !sameList(this.ids(), this.defaults);
  }

  /** The stages switched the other way than the configuration has them. */
  overrides(): LayoutOverrides {
    const overrides: LayoutOverrides = { enabled: [], disabled: [] };

    for (const entry of this.entries) {
      if (entry.enabled !== this.defaultSwitches.get(entry.id())) {
        (entry.enabled ? overrides.enabled : overrides.disabled).push(entry.id());
      }
    }

    return overrides;
  }

  /**
   * Whether the order or a switch differs from what the configuration
   * gives on its own.
   */
  differsFromDefault(): boolean {
    const overrides = this.overrides();

    return this.moved() || overrides.enabled.length > 0 || overrides.disabled.length > 0;
  }

  /**
   * The settings that store this layout over the configuration: the
   * order when it differs from the default, and the switches that
   * differ. What does not differ is forgotten, so it follows the
   * configuration again.
   */
  toSettings(): LayoutSettings {
    const overrides = this.overrides();
    const values = new Map<string, string[]>();
    const forget: string[] = [];

    for (const [key, ids] of [
      ['pipeline.order', this.moved() ? this.ids() : []],
      ['pipeline.enabled', overrides.enabled],
      ['pipeline.disabled', overrides.disabled],
    ] as const) {
      if (ids.length === 0) {
        forget.push(key);
      } else {
        values.set(key, ids);
      }
    }

    return { values, forget };
  }
}
