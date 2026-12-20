import { ComponentAction } from '../enums/component-action.js';
import { Reason } from '../enums/reason.js';
import type { Stage } from '../inspection/stage.js';
import { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import type { Component } from './component.js';

/**
 * Runs a component built in the panel as a stage of the pipeline. A
 * request that matches it gets the component's action, with the reason
 * Reason.CustomRule and the component's name as the detail, so the logs
 * say which component decided. Anything else goes on to the next stage.
 *
 * Its conditions were checked and their ranges parsed when the Component
 * was made, so inspecting costs only the comparisons.
 */
export class ComponentStage implements Stage {
  constructor(readonly component: Component) {
    Object.freeze(this);
  }

  inspect(visitor: Visitor): Verdict | null {
    if (!this.component.matches(visitor)) {
      return null;
    }

    const detail = this.component.name;

    switch (this.component.action) {
      case ComponentAction.Allow:
        return Verdict.allow(Reason.CustomRule, detail);
      case ComponentAction.Deny:
        return Verdict.deny(Reason.CustomRule, { detail });
      case ComponentAction.Challenge:
        return Verdict.challenge(Reason.CustomRule, { detail });
    }
  }
}
