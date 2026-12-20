import { Action } from '../enums/action.js';
import { Reason } from '../enums/reason.js';
import { LogicError } from '../errors.js';
import type { BanRequest } from './ban-request.js';

/** Machine-readable facts of a verdict, by key (PHP `array<string, int|string>`). */
export type VerdictContext = Readonly<Record<string, number | string>>;

/** The optional parts of a deny or challenge (PHP named arguments). */
export interface VerdictOptions {
  detail?: string | null;
  context?: VerdictContext;
}

/** The optional parts of a deny, which may ask for a ban. */
export interface DenyOptions extends VerdictOptions {
  /** The ban the Firewall should store for the visitor (RequestedBans), if any. */
  ban?: BanRequest | null;
}

/** A frozen copy of a context, keeping its key order. */
function frozen(context: VerdictContext): VerdictContext {
  return Object.freeze({ ...context });
}

/**
 * The outcome of an inspection.
 *
 * `detail` is a short, human-readable note for logs (the matched pattern,
 * the bot name). `context` carries machine-readable facts a responder may
 * use, such as `retry_after` (seconds) or a queue `position`. Neither is
 * meant to be shown to visitors as is: responders show only
 * visibleContext(). `ban` is the ban a deny asks the Firewall to store
 * (BanRequest), or null. `undecided` marks the allow of a pipeline no
 * stage returned a verdict to (undecided()), as opposed to a stage's own
 * allow, with or without a reason.
 */
export class Verdict {
  /**
   * The context keys a visitor may see: `retry_after` (seconds until the
   * block ends) and `position` (place in the queue). Every other key, such
   * as RuleListRule.STORED_RULE or a filter's `limit`, stays internal.
   */
  static readonly VISIBLE_CONTEXT: readonly string[] = Object.freeze(['retry_after', 'position']);

  readonly context: VerdictContext;

  private constructor(
    readonly action: Action,
    readonly reason: Reason | null = null,
    readonly detail: string | null = null,
    context: VerdictContext = {},
    readonly ban: BanRequest | null = null,
    readonly undecided = false,
  ) {
    if (ban !== null && action !== Action.Deny) {
      throw new LogicError(`Only a deny verdict asks for a ban, not ${action}.`);
    }

    this.context = frozen(context);
    Object.freeze(this);
  }

  /**
   * The allow of a pipeline every stage passed: no stage decided, so a
   * stage looking again later (Firewall.inspectWith()) may.
   */
  static undecided(): Verdict {
    return new Verdict(Action.Allow, null, null, {}, null, true);
  }

  static allow(reason: Reason | null = null, detail: string | null = null): Verdict {
    return new Verdict(Action.Allow, reason, detail);
  }

  static deny(reason: Reason, options: DenyOptions = {}): Verdict {
    return new Verdict(Action.Deny, reason, options.detail ?? null, options.context ?? {}, options.ban ?? null);
  }

  static challenge(reason: Reason, options: VerdictOptions = {}): Verdict {
    return new Verdict(Action.Challenge, reason, options.detail ?? null, options.context ?? {});
  }

  static queue(reason: Reason = Reason.OnlineLimitReached, context: VerdictContext = {}): Verdict {
    return new Verdict(Action.Queue, reason, null, context);
  }

  /**
   * This verdict with `context` merged over its own: its keys first, then
   * the keys of the old context it does not hold (PHP `$context + $old`).
   */
  withContext(context: VerdictContext): Verdict {
    const merged: Record<string, number | string> = { ...context };

    for (const [key, value] of Object.entries(this.context)) {
      if (!Object.hasOwn(merged, key)) {
        Object.defineProperty(merged, key, { value, enumerable: true, writable: true, configurable: true });
      }
    }

    return new Verdict(this.action, this.reason, this.detail, merged, this.ban, this.undecided);
  }

  /** The part of the context a responder may show to the visitor. */
  visibleContext(): VerdictContext {
    return frozen(
      Object.fromEntries(Object.entries(this.context).filter(([key]) => Verdict.VISIBLE_CONTEXT.includes(key))),
    );
  }

  isAllowed(): boolean {
    return this.action === Action.Allow;
  }
}
