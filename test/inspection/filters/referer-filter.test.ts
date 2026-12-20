import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { RefererFilter } from '../../../src/inspection/filters/referer-filter.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../../src/storage/in-memory-counter-store.js';

let clock: FrozenClock;
let filter: RefererFilter;

beforeEach(() => {
  clock = new FrozenClock(1_728_000_000);
  filter = new RefererFilter(new InMemoryCounterStore(clock), clock, { limit: 2, window: 3600 });
});

describe('RefererFilter', () => {
  it('passes requests with a referer without counting them', async () => {
    for (let i = 0; i < 10; i++) {
      expect(
        await filter.inspect(new Visitor('192.0.2.1', { headers: { Referer: 'https://example.com/' } })),
      ).toBeNull();
    }
  });

  it('challenges a client that keeps arriving without a referer', async () => {
    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect(await filter.inspect(new Visitor('192.0.2.1', { headers: { Referer: ' ' } }))).toBeNull();

    const verdict = await filter.inspect(new Visitor('192.0.2.1'));

    expect(verdict?.action).toBe(Action.Challenge);
    expect(verdict?.reason).toBe(Reason.MissingReferer);
    expect(verdict?.context['retry_after']).toBe(3600);
    expect(await filter.inspect(new Visitor('192.0.2.2'))).toBeNull();
  });

  it('rejects a limit below one', () => {
    expect(() => new RefererFilter(new InMemoryCounterStore(), new FrozenClock(), { limit: 0 })).toThrow(
      new InvalidArgumentError('The referer limit must be at least 1, 0 given.'),
    );
  });

  it('starts the count of the client over when reset', async () => {
    for (let i = 0; i < 3; i++) {
      await filter.inspect(new Visitor('192.0.2.1'));
    }

    await filter.reset(new Visitor('192.0.2.1'));

    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect((await filter.inspect(new Visitor('192.0.2.1')))?.action).toBe(Action.Challenge);
  });
});
