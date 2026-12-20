import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { InvalidArgumentError } from '../../errors.js';
import { asciiLower, trim } from '../../support/php.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import { Fragments } from './fragments.js';

/** The lists of a HeaderRule (PHP named arguments). */
export interface HeaderRuleOptions {
  /** Header name => a fragment or fragments; a header containing one of them (case-insensitive) is denied. */
  deny?: Readonly<Record<string, string | Iterable<string>>>;
  /** Headers every browser sends; a request that lacks one, or sends it blank, is denied (2.x strict mode). */
  require?: Iterable<string>;
}

function headerName(name: unknown): string {
  if (typeof name !== 'string' || trim(name) === '') {
    throw new InvalidArgumentError('Header names must be non-blank strings.');
  }

  return asciiLower(trim(name));
}

/**
 * Denies requests by their headers.
 *
 * - `deny` maps a header name to fragments; a header containing one of
 *   them (case-insensitive) is denied.
 * - `require` lists headers every browser sends, such as Accept,
 *   Accept-Language and Accept-Encoding (2.x strict mode); a request that
 *   lacks one of them, or sends it blank, is denied.
 */
export class HeaderRule implements Stage {
  /** Lower-cased header name => fragments. */
  private readonly deny: ReadonlyMap<string, readonly string[]>;

  /** Lower-cased header names. */
  private readonly require: readonly string[];

  /**
   * @throws {InvalidArgumentError} when a header name or fragment is blank.
   */
  constructor(options: HeaderRuleOptions = {}) {
    const deny = new Map<string, readonly string[]>();

    for (const [name, fragments] of Object.entries(options.deny ?? {})) {
      deny.set(headerName(name), Fragments.from(typeof fragments === 'string' ? [fragments] : fragments, 'header'));
    }

    this.deny = deny;
    this.require = Object.freeze([...(options.require ?? [])].map(headerName));
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'header',
      name: 'Headers',
      description:
        'Denies a request when a header on the deny list contains one of its strings, or a required header is missing or blank. Header names and strings are compared without regard to letter case, and a string matches anywhere in the value, as plain text. Both lists are empty by default. Checked in memory.',
      kind: StageKind.Rule,
      verdicts: [Action.Deny],
      cost: StageCost.Memory,
      settings: ['rules.header.'],
    });
  }

  inspect(visitor: Visitor): Verdict | null {
    for (const [name, fragments] of this.deny) {
      const value = visitor.header(name);

      if (value !== null && Fragments.find(value, fragments) !== null) {
        return Verdict.deny(Reason.HeaderDenied, { detail: name });
      }
    }

    for (const name of this.require) {
      if (trim(visitor.header(name) ?? '') === '') {
        return Verdict.deny(Reason.HeaderDenied, { detail: `missing ${name}` });
      }
    }

    return null;
  }
}
