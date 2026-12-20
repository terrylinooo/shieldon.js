import { Action } from '../enums/action.js';
import type { StageCost } from '../enums/stage-cost.js';
import { StageKind } from '../enums/stage-kind.js';
import { InvalidArgumentError } from '../errors.js';
import { trim } from '../support/php.js';

/** A stage's name and description in another language. */
export interface StageTranslation {
  name?: string;
  description?: string;
}

/** What a StageDescription is built from (PHP named arguments). */
export interface StageDescriptionOptions {
  id: string;
  name: string;
  description?: string;
  kind?: StageKind;
  /** The verdicts the stage can return. */
  verdicts?: Iterable<Action>;
  cost?: StageCost | null;
  /** The settings the stage reads, as prefixes of their keys ("rules.ip."); the panel shows them on the stage's card. */
  settings?: readonly string[];
  /** The name and description in other languages, by locale ("zh_TW"). */
  translations?: Readonly<Record<string, StageTranslation>>;
  /** False for a plain Stage: nothing is known about its verdicts and cost. */
  described?: boolean;
  /** Whether its denies may ask the Firewall to ban the visitor (Verdict.deny(reason, { ban })), which the order check warns about below a stage that can allow. */
  bans?: boolean;
}

/** The number of characters (code points) of a text, as PHP mb_strlen() counts them. */
function characters(text: string): number {
  return Array.from(text).length;
}

/**
 * What a stage of the inspection pipeline is: its id, its name and an
 * explanation for people, and what the order judge needs to know about
 * it (its kind, the verdicts it can return and its cost).
 *
 * A stage that does not describe itself (a plain Stage) gets forClass():
 * its class name as id and name, and nothing known about what it does.
 * A JavaScript class name is not unique the way a PHP class name is:
 * two packages may each have a `CountryRule`, every anonymous class is
 * "Stage", and a minifier renames classes, so a stored order or switch
 * stops matching. PipelineLayout refuses two different classes under one
 * id; an app stage meant for production should describe itself.
 */
export class StageDescription {
  /**
   * The id a DescribedStage may take: lower case letters, digits, "_",
   * "." and "-", starting with a letter. Class names and "component:"
   * ids stay apart from it.
   */
  static readonly ID = /^[a-z][a-z0-9_.-]{0,63}$/;

  /** Any id of the pipeline: a DescribedStage's, a class name, or "component:<n>". */
  static readonly ANY_ID = /^[A-Za-z_][A-Za-z0-9_.:\\-]{0,190}$/;

  static readonly MAX_NAME = 100;

  static readonly MAX_DESCRIPTION = 2000;

  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly kind: StageKind;
  readonly verdicts: readonly Action[];
  readonly cost: StageCost | null;
  readonly settings: readonly string[];
  readonly translations: Readonly<Record<string, StageTranslation>>;
  readonly described: boolean;
  readonly bans: boolean;

  /**
   * @throws {InvalidArgumentError} when the id, the name or the description does not fit.
   */
  constructor(options: StageDescriptionOptions) {
    const { id, name, description = '' } = options;

    if (!StageDescription.ANY_ID.test(id)) {
      throw new InvalidArgumentError(`"${id}" is not a stage id: use letters, digits, "_", ".", ":", "\\" and "-".`);
    }

    if (
      trim(name) === '' ||
      characters(name) > StageDescription.MAX_NAME ||
      characters(description) > StageDescription.MAX_DESCRIPTION
    ) {
      throw new InvalidArgumentError(
        `Stage "${id}" needs a name of at most ${String(StageDescription.MAX_NAME)} characters and a description of at most ${String(StageDescription.MAX_DESCRIPTION)}.`,
      );
    }

    this.id = id;
    this.name = name;
    this.description = description;
    this.kind = options.kind ?? StageKind.Custom;
    this.verdicts = Object.freeze([...new Set(options.verdicts ?? [])]);
    this.cost = options.cost ?? null;
    this.settings = Object.freeze([...(options.settings ?? [])]);
    this.translations = Object.freeze({ ...(options.translations ?? {}) });
    this.described = options.described ?? true;
    this.bans = options.bans ?? false;
    Object.freeze(this);
  }

  /** What is known of a plain Stage: its class name (not unique, nor stable under a minifier; see above). */
  static forClass(className: string): StageDescription {
    return new StageDescription({ id: className, name: StageDescription.shortName(className), described: false });
  }

  /** The class name without its namespace (the part after the last "\\"). */
  static shortName(className: string): string {
    const position = className.lastIndexOf('\\');

    return position === -1 ? className : className.slice(position + 1);
  }

  can(action: Action): boolean {
    return this.verdicts.includes(action);
  }

  /** Whether it can deny, challenge or queue a visitor. */
  blocks(): boolean {
    return this.can(Action.Deny) || this.can(Action.Challenge) || this.can(Action.Queue);
  }

  /** The name and the description in `locale`, falling back to their own. */
  localized(locale: string): { name: string; description: string } {
    const translation = Object.hasOwn(this.translations, locale) ? this.translations[locale] : undefined;

    return {
      name: translation?.name ?? this.name,
      description: translation?.description ?? this.description,
    };
  }
}
