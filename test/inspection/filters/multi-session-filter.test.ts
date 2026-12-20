import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { MultiSessionFilter } from '../../../src/inspection/filters/multi-session-filter.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../../src/storage/in-memory-counter-store.js';

let clock: FrozenClock;
let filter: MultiSessionFilter;

beforeEach(() => {
  clock = new FrozenClock(1_728_000_000);
  filter = new MultiSessionFilter(new InMemoryCounterStore(clock), { limit: 2, window: 600 });
});

function session(ip: string, sessionId: string): Visitor {
  return new Visitor(ip, { sessionId });
}

describe('MultiSessionFilter', () => {
  it('lets a browser that keeps its session through', async () => {
    for (let i = 0; i < 10; i++) {
      expect(await filter.inspect(session('192.0.2.1', 'abc'))).toBeNull();
    }
  });

  it('challenges a client that opens a new session on every request', async () => {
    expect(await filter.inspect(session('192.0.2.1', 's1'))).toBeNull();
    expect(await filter.inspect(session('192.0.2.1', 's2'))).toBeNull();

    const verdict = await filter.inspect(session('192.0.2.1', 's3'));

    expect(verdict?.action).toBe(Action.Challenge);
    expect(verdict?.reason).toBe(Reason.TooManySessions);
    expect(verdict?.context).toStrictEqual({ limit: 2, period: 600 });
    // The first sessions keep working.
    expect(await filter.inspect(session('192.0.2.1', 's1'))).toBeNull();
    // Another client is unaffected.
    expect(await filter.inspect(session('192.0.2.2', 's9'))).toBeNull();
  });

  it('forgets sessions idle longer than the window', async () => {
    await filter.inspect(session('192.0.2.1', 's1'));
    await filter.inspect(session('192.0.2.1', 's2'));
    clock.advance(601);

    expect(await filter.inspect(session('192.0.2.1', 's3'))).toBeNull();
  });

  it('ignores visitors without a session', async () => {
    for (let i = 0; i < 5; i++) {
      expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
      expect(await filter.inspect(session('192.0.2.1', ''))).toBeNull();
    }
  });

  it('rejects a limit or window below one', () => {
    expect(() => new MultiSessionFilter(new InMemoryCounterStore(), { limit: 0 })).toThrow(
      new InvalidArgumentError('The session limit and window must be at least 1.'),
    );
    expect(() => new MultiSessionFilter(new InMemoryCounterStore(), { window: 0 })).toThrow(InvalidArgumentError);
  });

  it('starts the client over after a passed challenge, and only that client', async () => {
    for (const id of ['s1', 's2', 's3']) {
      await filter.inspect(session('192.0.2.1', id));
    }

    await filter.inspect(session('192.0.2.2', 'o1'));
    await filter.inspect(session('192.0.2.2', 'o2'));
    await filter.reset(new Visitor('192.0.2.1'));

    expect(await filter.inspect(session('192.0.2.1', 's3'))).toBeNull();
    expect(await filter.inspect(session('192.0.2.1', 's4'))).toBeNull();
    expect((await filter.inspect(session('192.0.2.1', 's5')))?.reason).toBe(Reason.TooManySessions);
    expect((await filter.inspect(session('192.0.2.2', 'o3')))?.reason).toBe(Reason.TooManySessions);
  });
});
