/*
 * EdgeSyncOnChange, the counterpart of PHP's QueueEdgeSync listener:
 * which events call for a sync, one run waiting at a time, and nothing
 * thrown into the request that dispatched the event.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EdgeSyncOnChange } from '../../src/edge/edge-sync-on-change.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { AllowRevoked } from '../../src/events/allow-revoked.js';
import { BanEscalated } from '../../src/events/ban-escalated.js';
import { ExpiredPruned } from '../../src/events/expired-pruned.js';
import { IpAllowed } from '../../src/events/ip-allowed.js';
import { IpBanned } from '../../src/events/ip-banned.js';
import { IpUnbanned } from '../../src/events/ip-unbanned.js';
import { SettingsUpdated } from '../../src/events/settings-updated.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Rule } from '../../src/rules/rule.js';
import { Settings } from '../../src/settings/settings.js';
import { SettingsSchema } from '../../src/settings/settings-schema.js';

const NOW = new Date(1_765_000_000_000);
const LATER = new Date(1_765_000_600_000);

function settings(stored: Record<string, unknown> = {}): { load(): Promise<Settings> } {
  return { load: () => Promise.resolve(Settings.resolve({}, stored, SettingsSchema.defaults())) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('EdgeSyncOnChange', () => {
  it('calls for a sync on what can change what the edge holds, as QueueEdgeSync', () => {
    const manual = Rule.deny('1.1.1.1', Reason.ManualBan, NOW);

    for (const [event, relevant] of [
      [new IpBanned(manual, true), true],
      [new IpBanned(Rule.deny('1.1.1.1', Reason.ManualBan, NOW, LATER), true), true],
      // A ban a stage asked for with an expiry, or a temporary ban, is never pushed.
      [new IpBanned(Rule.deny('1.1.1.1', Reason.Honeypot, NOW, LATER), false), false],
      [new IpBanned(new Rule('1.1.1.1', RuleType.TemporaryDeny, Reason.SecondlyLimit, NOW, LATER), false), false],
      [new IpUnbanned(manual), true],
      [new IpUnbanned(new Rule('1.1.1.1', RuleType.TemporaryDeny, Reason.SecondlyLimit, NOW, LATER)), false],
      [new IpAllowed(Rule.allow('1.1.1.1', NOW)), true],
      [new BanEscalated(new Visitor('1.1.1.1'), Reason.SecondlyLimit, 3, NOW), true],
      [new ExpiredPruned(2, 0), true],
      [new ExpiredPruned(0, 5), false],
      [new SettingsUpdated(['rules.ip.allow'], []), true],
      [new SettingsUpdated([], ['edge.never_block']), true],
      [new SettingsUpdated(['filters.frequency.per_second'], []), false],
      [new AllowRevoked(Rule.allow('1.1.1.1', NOW)), false],
      [{}, false],
    ] as const) {
      expect(EdgeSyncOnChange.relevant(event)).toBe(relevant);
    }
  });

  it('waits `delay` seconds, runs once for a burst, and lets a later change queue again', async () => {
    const run = vi.fn(() => Promise.resolve());
    const onChange = new EdgeSyncOnChange(run, settings(), { delay: 2 });
    const event = new IpAllowed(Rule.allow('1.1.1.1', NOW));

    await onChange.handle(event);
    await onChange.handle(event);
    expect(onChange.queue()).toBe(false);
    await vi.advanceTimersByTimeAsync(1999);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(onChange.pending()).toBe(false);

    expect(onChange.queue()).toBe(true);
    onChange.cancel();
    onChange.cancel();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does nothing while edge.sync_on_change is off, or for an event that changes nothing', async () => {
    const run = vi.fn(() => Promise.resolve());
    const off = new EdgeSyncOnChange(run, settings({ 'edge.sync_on_change': false }));
    const on = new EdgeSyncOnChange(run, settings());

    await off.handle(new ExpiredPruned(1, 0));
    await on.handle(new ExpiredPruned(0, 1));
    expect(off.pending()).toBe(false);
    expect(on.pending()).toBe(false);

    // Ten seconds by default.
    await on.handle(new ExpiredPruned(1, 0));
    await vi.advanceTimersByTimeAsync(9999);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('reports what the settings or the run threw, and never throws into the request', async () => {
    const reported: unknown[] = [];
    const report = (error: unknown): void => {
      reported.push(error);
    };
    const broken = new EdgeSyncOnChange(
      () => Promise.resolve(),
      { load: () => Promise.reject(new Error('settings down')) },
      { report },
    );
    const failing = new EdgeSyncOnChange(() => Promise.reject(new Error('edge down')), settings(), {
      report,
      delay: 0,
    });
    const silent = new EdgeSyncOnChange(() => Promise.reject(new Error('edge down')), settings(), { delay: 0 });
    const event = new ExpiredPruned(1, 0);

    await expect(broken.handle(event)).resolves.toBeUndefined();
    await failing.handle(event);
    await silent.handle(event);
    await vi.advanceTimersByTimeAsync(0);

    expect(reported.map((error) => (error as Error).message)).toEqual(['settings down', 'edge down']);
  });

  it('lists one listener for every event that can call for a sync', () => {
    const onChange = new EdgeSyncOnChange(() => Promise.resolve(), settings());
    const listeners = onChange.listeners();

    expect(listeners.map(([eventClass]) => eventClass)).toEqual([
      IpBanned,
      IpUnbanned,
      IpAllowed,
      BanEscalated,
      ExpiredPruned,
      SettingsUpdated,
    ]);
    expect(new Set(listeners.flatMap(([, list]) => list)).size).toBe(1);
  });

  it('refuses a negative delay', () => {
    for (const delay of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => new EdgeSyncOnChange(() => Promise.resolve(), settings(), { delay })).toThrow(InvalidArgumentError);
    }
  });
});
