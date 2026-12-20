import { describe, expect, it } from 'vitest';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { isResettable } from '../../src/inspection/resettable.js';
import type { Stage } from '../../src/inspection/stage.js';
import { Verdict } from '../../src/inspection/verdict.js';
import { Visitor } from '../../src/inspection/visitor.js';

// The PHP pipeline is tested through Firewall and the filters; these are
// the TypeScript checks of its own behaviour.
function stage(verdict: Verdict | null, seen: string[], name: string): Stage {
  return {
    inspect: () => {
      seen.push(name);

      return verdict;
    },
  };
}

describe('InspectionPipeline', () => {
  it('runs the stages in order until one decides', async () => {
    const seen: string[] = [];
    const pipeline = new InspectionPipeline([
      stage(null, seen, 'a'),
      { inspect: () => Promise.resolve(null) },
      stage(Verdict.deny(Reason.IpDenied), seen, 'b'),
      stage(null, seen, 'c'),
    ]);

    expect((await pipeline.inspect(new Visitor('192.0.2.1'))).action).toBe(Action.Deny);
    expect(seen).toEqual(['a', 'b']);
  });

  it('allows, undecided, a visitor no stage decides on', async () => {
    expect(await new InspectionPipeline().inspect(new Visitor('192.0.2.1'))).toEqual(Verdict.undecided());
  });

  it('passes a visitor on when a plain JavaScript stage returns undefined', async () => {
    const pipeline = new InspectionPipeline([
      { inspect: () => undefined as unknown as null },
      stage(Verdict.deny(Reason.IpDenied), [], 'b'),
    ]);

    expect((await pipeline.inspect(new Visitor('192.0.2.1'))).action).toBe(Action.Deny);
  });

  it('refuses a stage that returns something other than a Verdict or null', async () => {
    class LooseStage {
      inspect(): null {
        return { action: Action.Deny } as unknown as null;
      }
    }

    await expect(new InspectionPipeline([new LooseStage()]).inspect(new Visitor('192.0.2.1'))).rejects.toThrow(
      new TypeError('LooseStage.inspect() must return a Verdict or null.'),
    );
  });

  it('resets only the stages that keep counts', async () => {
    const reset: string[] = [];
    const counting = {
      inspect: () => null,
      reset: (visitor: Visitor) => {
        reset.push(visitor.ip);
      },
    };
    const pipeline = new InspectionPipeline([stage(null, [], 'plain'), counting]);

    await pipeline.reset(new Visitor('192.0.2.1'));

    expect(reset).toEqual(['192.0.2.1']);
    expect(isResettable(counting)).toBe(true);
    expect(isResettable({ inspect: () => null })).toBe(false);
  });
});
