import { describe, expect, it } from 'vitest';
import { AlertChannels } from '../../src/alerts/alert-channels.js';
import { DeferredAlerts } from '../../src/alerts/deferred-alerts.js';
import { SendBanAlerts } from '../../src/alerts/send-ban-alerts.js';
import { Timestamp } from '../../src/clock/timestamp.js';
import { EventDispatcher } from '../../src/dispatch/event-dispatcher.js';
import { AlertKind } from '../../src/enums/alert-kind.js';
import { Reason } from '../../src/enums/reason.js';
import { BanEscalated } from '../../src/events/ban-escalated.js';
import { IpBanned } from '../../src/events/ip-banned.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Rule } from '../../src/rules/rule.js';
import { RecordingSender } from '../fakes/recording-sender.js';

describe('DeferredAlerts', () => {
  it('sends nothing until send(), then each held ban once, in order', async () => {
    const sender = new RecordingSender();
    const deferred = new DeferredAlerts(
      SendBanAlerts.unthrottled(new AlertChannels({ test: sender }), {
        kinds: [AlertKind.BanEscalated, AlertKind.ManualBan],
      }),
    );
    const events = new EventDispatcher(deferred.listeners());

    await events.dispatch(
      new BanEscalated(new Visitor('192.0.2.1'), Reason.SecondlyLimit, 10, Timestamp.at(1_700_000_000)),
    );
    await events.dispatch(new IpBanned(Rule.deny('192.0.2.9', Reason.ManualBan, Timestamp.at(1_700_000_000)), true));

    expect(sender.alerts).toEqual([]);

    await deferred.send();
    await deferred.send();

    expect(sender.subjects()).toEqual([
      'Shieldon: 192.0.2.1 is now banned for good',
      'Shieldon: 192.0.2.9 was banned by an administrator',
    ]);
  });

  it('lists itself for the events SendBanAlerts handles', () => {
    const deferred = new DeferredAlerts(SendBanAlerts.unthrottled(new AlertChannels({})));
    const listeners = deferred.listeners();

    expect(listeners.map(([eventClass]) => eventClass)).toEqual([IpBanned, BanEscalated]);
    expect(listeners[0]?.[1]).toHaveLength(1);
    expect(listeners[1]?.[1][0]).toBe(listeners[0]?.[1][0]);
    expect(deferred.listeners()[0]?.[1][0]).toBe(listeners[0]?.[1][0]);
  });
});
