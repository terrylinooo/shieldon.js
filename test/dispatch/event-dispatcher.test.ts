import { describe, expect, it } from 'vitest';
import type { StoppableEvent } from '../../src/contracts/event-dispatcher.js';
import { EventDispatcher, listen } from '../../src/dispatch/event-dispatcher.js';

class Countable {
  count = 0;
}

class ArrayObject extends Countable {}

class Unrelated {
  readonly kind = 'unrelated';
}

describe('EventDispatcher', () => {
  it("calls the listeners of the event's class and its parents, in order", async () => {
    const calls: string[] = [];
    const event = new ArrayObject();
    const dispatcher = new EventDispatcher([
      listen(
        ArrayObject,
        () => calls.push('first'),
        () => calls.push('second'),
      ),
      listen(Countable, () => calls.push('interface')),
      listen(Unrelated, () => calls.push('unrelated')),
    ]);

    expect(await dispatcher.dispatch(event)).toBe(event);
    expect(calls).toEqual(['first', 'second', 'interface']);
  });

  it('stops when a stoppable event says so', async () => {
    class Stoppable implements StoppableEvent {
      calls = 0;

      isPropagationStopped(): boolean {
        return this.calls >= 1;
      }
    }

    const event = new Stoppable();
    const listener = (e: Stoppable): void => {
      e.calls++;
    };

    await new EventDispatcher([listen(Stoppable, listener, listener)]).dispatch(event);

    expect(event.calls).toBe(1);
  });

  it('does nothing without listeners', async () => {
    const event = {};

    expect(await new EventDispatcher().dispatch(event)).toBe(event);
  });

  it("runs a class's listeners in map order, and the classes in the order they first appear", async () => {
    const calls: string[] = [];
    const listener = (name: string) => (): void => {
      calls.push(name);
    };

    await new EventDispatcher(
      [listen(ArrayObject, listener('alerts'))],
      new Map([listen(Countable, listener('count'))]),
      [listen(ArrayObject, listener('log'))],
    ).dispatch(new ArrayObject());

    expect(calls).toEqual(['alerts', 'log', 'count']);
  });

  it('awaits each listener before the next, and rejects with what a listener throws', async () => {
    const calls: string[] = [];
    const slow = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      calls.push('slow');
    };

    await new EventDispatcher([listen(Countable, slow, () => calls.push('fast'))]).dispatch(new Countable());
    expect(calls).toEqual(['slow', 'fast']);

    const failing = new EventDispatcher([
      listen(Countable, () => {
        throw new Error('listener failed');
      }),
    ]);
    await expect(failing.dispatch(new Countable())).rejects.toThrow('listener failed');
  });
});
