import { describe, expect, it } from 'vitest';
import { CountersReset } from '../../src/events/counters-reset.js';
import { ExpiredPruned } from '../../src/events/expired-pruned.js';
import { SettingsUpdated } from '../../src/events/settings-updated.js';

describe('events', () => {
  it('carry what happened, frozen', () => {
    const keys = ['filters.frequency.per_minute'];
    const settings = new SettingsUpdated(keys, []);
    keys.push('changed later');

    expect(new CountersReset('192.0.2.1')).toEqual({ ip: '192.0.2.1' });
    expect(new ExpiredPruned(3, 40)).toEqual({ rules: 3, logs: 40 });
    expect(settings).toEqual({ stored: ['filters.frequency.per_minute'], forgotten: [] });

    for (const event of [new CountersReset('192.0.2.1'), new ExpiredPruned(0, 0), settings]) {
      expect(Object.isFrozen(event)).toBe(true);
    }

    expect(Object.isFrozen(settings.stored)).toBe(true);
  });
});
