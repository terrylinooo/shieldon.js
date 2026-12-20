import { Action } from './action.js';

/**
 * What a component built in the panel does with a request that matches it.
 */
export const ComponentAction = {
  /** Let it through, skipping every later stage. */
  Allow: 'allow',
  /** Refuse it. */
  Deny: 'deny',
  /** Show the CAPTCHA (and ban the address for a while, as any challenge does). */
  Challenge: 'challenge',
} as const;

export type ComponentAction = (typeof ComponentAction)[keyof typeof ComponentAction];

/** The firewall's verdict for a matching request (PHP `ComponentAction::verdict()`). */
export function componentActionVerdict(action: ComponentAction): Action {
  switch (action) {
    case ComponentAction.Allow:
      return Action.Allow;
    case ComponentAction.Deny:
      return Action.Deny;
    case ComponentAction.Challenge:
      return Action.Challenge;
  }
}
