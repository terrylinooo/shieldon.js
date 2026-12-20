import { beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../../../src/clock/frozen-clock.js';
import { Action } from '../../../src/enums/action.js';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { CookieFilter } from '../../../src/inspection/filters/cookie-filter.js';
import { Visitor } from '../../../src/inspection/visitor.js';
import { InMemoryCounterStore } from '../../../src/storage/in-memory-counter-store.js';

let clock: FrozenClock;
let filter: CookieFilter;

beforeEach(() => {
  clock = new FrozenClock(1_728_000_000);
  filter = new CookieFilter(new InMemoryCounterStore(clock), clock, { limit: 2, window: 60 });
});

describe('CookieFilter', () => {
  it('passes visitors that carry the cookie, without counting them', async () => {
    for (let i = 0; i < 10; i++) {
      expect(await filter.inspect(new Visitor('192.0.2.1', { headers: { Cookie: 'a=b; ssjd=1; c=d' } }))).toBeNull();
    }

    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
  });

  it('challenges a client that keeps coming without the cookie', async () => {
    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
    expect(await filter.inspect(new Visitor('192.0.2.1', { headers: { Cookie: 'ssjd=0' } }))).toBeNull();

    const verdict = await filter.inspect(new Visitor('192.0.2.1', { headers: { Cookie: 'other=1' } }));

    expect(verdict?.action).toBe(Action.Challenge);
    expect(verdict?.reason).toBe(Reason.MissingJsCookie);
    expect(verdict?.context).toStrictEqual({ limit: 2, period: 60, retry_after: 60 });
  });

  it('forgives after the window', async () => {
    for (let i = 0; i < 3; i++) {
      await filter.inspect(new Visitor('192.0.2.1'));
    }

    clock.advance(60);

    expect(await filter.inspect(new Visitor('192.0.2.1'))).toBeNull();
  });

  it.each(['', ';;;', 'ssjd', '=1', 'ssjd1'])(
    'ignores malformed cookie headers instead of failing (%j)',
    async (header) => {
      expect(await filter.inspect(new Visitor('192.0.2.1', { headers: { Cookie: header } }))).toBeNull();
    },
  );

  it('renders the script that sets the cookie', () => {
    const named = new CookieFilter(new InMemoryCounterStore(), new FrozenClock(), { name: 'js_ok', value: 'yes-1' });

    expect(named.script()).toBe(
      '<script>document.cookie="js_ok=yes-1; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>',
    );
    expect(named.script('a"b').startsWith('<script nonce="a&quot;b">')).toBe(true);
    expect(named.script("<&'>").startsWith('<script nonce="&lt;&amp;&#039;&gt;">')).toBe(true);
    expect(named.script('')).toBe(named.script());
  });

  it.each([
    ['', '1'],
    ['a b', '1'],
    ['ssjd', '";alert(1);"'],
    ['ssjd', ''],
    ['a=b', '1'],
    ['ssjd', 'x'.repeat(65)],
    ['ssjd\n', '1'],
    ['ssjd', '1\n'],
  ])('only accepts plain tokens as the cookie name and value (%j, %j)', (name, value) => {
    expect(() => new CookieFilter(new InMemoryCounterStore(), new FrozenClock(), { name, value })).toThrow(
      InvalidArgumentError,
    );
  });

  it.each([
    [0, 60],
    [5, 0],
  ])('rejects a limit or window below one (%i, %i)', (limit, window) => {
    expect(() => new CookieFilter(new InMemoryCounterStore(), new FrozenClock(), { limit, window })).toThrow(
      InvalidArgumentError,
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
