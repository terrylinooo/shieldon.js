import { Component } from '../../src/components/component.js';
import { Condition } from '../../src/components/condition.js';
import { ComponentAction } from '../../src/enums/component-action.js';
import { ComponentMatch } from '../../src/enums/component-match.js';
import { ConditionField } from '../../src/enums/condition-field.js';
import { ConditionOperator } from '../../src/enums/condition-operator.js';
import { StageSource } from '../../src/enums/stage-source.js';
import { StageDescription } from '../../src/inspection/stage-description.js';
import { BuiltinStages } from '../../src/pipeline/builtin-stages.js';
import { PipelineEntry, type StageClass } from '../../src/pipeline/pipeline-entry.js';
import { PipelineLayout, type StoredLayout } from '../../src/pipeline/pipeline-layout.js';

/** A class that is no stage and does not describe itself, as PHP's `stdClass` in the tests. */
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a bare class is the point
export class stdClass {}

/** Builds pipeline layouts for the tests, as an app's configuration would. */
export const Pipelines = {
  /**
   * @param configured Classes, or descriptions of app stages.
   */
  layout(
    configured: readonly (StageClass | StageDescription)[],
    components: readonly Component[] = [],
    stored: StoredLayout = {},
  ): PipelineLayout {
    return PipelineLayout.arrange(
      configured.map((stage) => Pipelines.entry(stage)),
      BuiltinStages.CLASSES.map((stage) => Pipelines.entry(stage)),
      components.map((component) => new PipelineEntry(component.describe(), StageSource.Panel, false, { component })),
      stored,
    );
  },

  entry(stage: StageClass | StageDescription): PipelineEntry {
    if (stage instanceof StageDescription) {
      return new PipelineEntry(stage, StageSource.App, true);
    }

    const describe = (stage as { describe?: unknown }).describe;
    const description =
      typeof describe === 'function'
        ? (describe.call(stage) as StageDescription)
        : StageDescription.forClass(stage.name);

    return new PipelineEntry(
      description,
      BuiltinStages.isBuiltin(stage) ? StageSource.Builtin : StageSource.App,
      true,
      { stageClass: stage },
    );
  },

  component(id: number, action: ComponentAction = ComponentAction.Deny, name = 'Block admin'): Component {
    return new Component(id, name, '', ComponentMatch.All, action, [
      new Condition(ConditionField.Path, ConditionOperator.Prefix, '/admin'),
    ]);
  },
};
