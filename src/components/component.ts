import { ComponentAction, componentActionVerdict } from '../enums/component-action.js';
import { ComponentMatch } from '../enums/component-match.js';
import { StageCost } from '../enums/stage-cost.js';
import { StageKind } from '../enums/stage-kind.js';
import { LogicError } from '../errors.js';
import { StageDescription } from '../inspection/stage-description.js';
import type { Visitor } from '../inspection/visitor.js';
import { enumTryFrom } from '../support/enum.js';
import { phpGet, phpList, trim } from '../support/php.js';
import { Condition, type ConditionData } from './condition.js';
import { InvalidComponentError } from './invalid-component.js';

/** A component as it is stored: the definition without the id. */
export interface ComponentData {
  name: string;
  description: string;
  match: ComponentMatch;
  action: ComponentAction;
  conditions: ConditionData[];
}

/** The number of characters (code points) of a text, as PHP mb_strlen() counts them. */
function characters(text: string): number {
  return Array.from(text).length;
}

/**
 * A component built in the panel without code: conditions on the
 * request, whether all or any of them must hold, and what to do with a
 * request that matches (allow, deny or challenge). ComponentStage runs
 * it as a stage of its own, at its own place in the pipeline, as
 * "component:<id>".
 *
 * The name and the description are plain text, shown escaped; neither
 * may hold control characters.
 */
export class Component {
  static readonly MAX_NAME = 100;

  static readonly MAX_DESCRIPTION = 500;

  static readonly MAX_CONDITIONS = 20;

  /** How many components a site may build. */
  static readonly MAX_COMPONENTS = 100;

  static readonly ID_PREFIX = 'component:';

  // eslint-disable-next-line no-control-regex -- control characters are what it refuses
  private static readonly CONTROL = /[\x00-\x08\x0B-\x1F\x7F]/;

  // eslint-disable-next-line no-control-regex -- control characters are what it refuses
  private static readonly CONTROL_LINE = /[\x00-\x1F\x7F]/;

  readonly conditions: readonly Condition[];

  /**
   * @param id A positive safe integer once stored, null before.
   * @throws {InvalidComponentError} when a field does not fit.
   */
  constructor(
    readonly id: number | null,
    readonly name: string,
    readonly description: string,
    readonly match: ComponentMatch,
    readonly action: ComponentAction,
    conditions: Iterable<Condition>,
  ) {
    this.conditions = Object.freeze([...conditions]);

    if (trim(name) === '' || characters(name) > Component.MAX_NAME || Component.CONTROL_LINE.test(name)) {
      throw new InvalidComponentError(
        `The name must be 1 to ${String(Component.MAX_NAME)} characters on one line.`,
        'name',
      );
    }

    if (characters(description) > Component.MAX_DESCRIPTION || Component.CONTROL.test(description)) {
      throw new InvalidComponentError(
        `The description must be at most ${String(Component.MAX_DESCRIPTION)} characters.`,
        'description',
      );
    }

    if (this.conditions.length === 0 || this.conditions.length > Component.MAX_CONDITIONS) {
      throw new InvalidComponentError(
        `A component needs 1 to ${String(Component.MAX_CONDITIONS)} conditions.`,
        'conditions',
      );
    }

    if (id !== null && (!Number.isSafeInteger(id) || id < 1)) {
      throw new InvalidComponentError('A component id is a positive number.', 'id');
    }

    Object.freeze(this);
  }

  /**
   * @param data `{name, description?, match, action, conditions: [{field, operator, value?, header?, negate?}]}`
   * @throws {InvalidComponentError} when it does not fit, naming the field at fault ("conditions.2.value").
   */
  static fromArray(data: unknown, id: number | null = null): Component {
    const name = phpGet(data, 'name') ?? null;
    const description = phpGet(data, 'description') ?? '';
    const match = enumTryFrom(ComponentMatch, phpGet(data, 'match'));
    const action = enumTryFrom(ComponentAction, phpGet(data, 'action'));
    const conditions = phpList(phpGet(data, 'conditions'));

    if (typeof name !== 'string') {
      throw new InvalidComponentError('The name must be text.', 'name');
    }

    if (typeof description !== 'string') {
      throw new InvalidComponentError('The description must be text.', 'description');
    }

    if (match === null) {
      throw new InvalidComponentError('Choose whether all conditions must hold, or any.', 'match');
    }

    if (action === null) {
      throw new InvalidComponentError('Choose what to do: allow, deny or challenge.', 'action');
    }

    if (conditions === null || conditions.length > Component.MAX_CONDITIONS) {
      throw new InvalidComponentError(
        `A component needs 1 to ${String(Component.MAX_CONDITIONS)} conditions.`,
        'conditions',
      );
    }

    const list = conditions.map((condition, index) => {
      try {
        return Condition.fromArray(condition);
      } catch (error) {
        throw error instanceof InvalidComponentError ? error.under(`conditions.${String(index)}`) : error;
      }
    });

    return new Component(id, trim(name), trim(description), match, action, list);
  }

  /** The definition without the id, as it is stored. */
  toArray(): ComponentData {
    return {
      name: this.name,
      description: this.description,
      match: this.match,
      action: this.action,
      conditions: this.conditions.map((condition) => condition.toArray()),
    };
  }

  withId(id: number): Component {
    return new Component(id, this.name, this.description, this.match, this.action, this.conditions);
  }

  /**
   * Its id in the pipeline, "component:<id>".
   *
   * @throws {LogicError} when it has no id yet (it is not stored).
   */
  stageId(): string {
    if (this.id === null) {
      throw new LogicError('A component has no stage id before it is stored.');
    }

    return `${Component.ID_PREFIX}${String(this.id)}`;
  }

  /** The component id a stage id names, or null when it names no component. */
  static idOf(stageId: string): number | null {
    if (!stageId.startsWith(Component.ID_PREFIX)) {
      return null;
    }

    const id = stageId.slice(Component.ID_PREFIX.length);

    return /^[1-9][0-9]{0,17}$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : null;
  }

  /**
   * How the pipeline shows and judges it. Checking a component reads
   * the request alone, in memory.
   */
  describe(): StageDescription {
    return new StageDescription({
      id: this.stageId(),
      name: this.name,
      description: this.description,
      kind: StageKind.Custom,
      verdicts: [componentActionVerdict(this.action)],
      cost: StageCost.Memory,
    });
  }

  /**
   * Whether a request meets the conditions, read the safe way for what
   * the component does. A path with "//", "." or ".." inside reads two
   * ways (RequestPath): the router may send "/x/../webhooks" to a route
   * of its own, while the resolved path is "/webhooks". So:
   *
   * - a component that allows lets a request through only when its
   *   conditions hold on both readings, so "/x/../webhooks" cannot
   *   borrow an allow written for "/webhooks";
   * - one that denies or challenges blocks it when they hold on either,
   *   so "/x/../admin" is still blocked by a deny on "/admin".
   *
   * A negated path condition follows: a deny on "POST and not /api/*"
   * blocks "POST /login/../api/x", which reads "/login/../api/x" to the
   * router. A path that reads one way is checked once.
   */
  matches(visitor: Visitor): boolean {
    const resolved = this.meets(visitor, visitor.normalizedPath);

    if (visitor.routerPath === visitor.normalizedPath) {
      return resolved;
    }

    return this.action === ComponentAction.Allow
      ? resolved && this.meets(visitor, visitor.routerPath)
      : resolved || this.meets(visitor, visitor.routerPath);
  }

  private meets(visitor: Visitor, path: string): boolean {
    for (const condition of this.conditions) {
      const holds = condition.matches(visitor, path);

      if (this.match === ComponentMatch.Any && holds) {
        return true;
      }

      if (this.match === ComponentMatch.All && !holds) {
        return false;
      }
    }

    return this.match === ComponentMatch.All;
  }
}
