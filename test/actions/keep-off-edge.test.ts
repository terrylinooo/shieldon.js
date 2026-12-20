import { beforeEach, describe, expect, it } from 'vitest';
import { KeepOffEdge } from '../../src/actions/keep-off-edge.js';
import { UpdateSettings } from '../../src/actions/update-settings.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { SettingsUpdated } from '../../src/events/settings-updated.js';
import { SettingsSchema } from '../../src/settings/settings-schema.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';

describe('KeepOffEdge', () => {
  let store: InMemorySettingsRepository;
  let events: RecordingDispatcher;
  let keep: KeepOffEdge;

  const stored = async (): Promise<Record<string, unknown>> => Object.fromEntries(await store.all());

  beforeEach(() => {
    store = new InMemorySettingsRepository();
    events = new RecordingDispatcher();
    keep = new KeepOffEdge(
      new UpdateSettings(store, SettingsSchema.defaults(), {
        static: { edge: { never_block: ['192.0.2.10'] } },
        events,
      }),
    );
  });

  it('adds addresses to never_block, keeping the list in force', async () => {
    const list = await keep.run(['198.51.100.7', '2001:db8::/48']);

    expect(list).toEqual(['192.0.2.10', '198.51.100.7', '2001:db8::/48']);
    expect(await stored()).toEqual({ 'edge.never_block': ['192.0.2.10', '198.51.100.7', '2001:db8::/48'] });
    expect(events.events).toEqual([new SettingsUpdated(['edge.never_block'], [])]);
    expect(KeepOffEdge.SETTING).toBe('edge.never_block');
  });

  it('stores nothing when every address is listed already', async () => {
    const list = await keep.run(['192.0.2.10/32', '::ffff:192.0.2.10']);

    expect(list).toEqual(['192.0.2.10']);
    expect(await stored()).toEqual({});
    expect(events.events).toEqual([]);
  });

  it('adds an address given twice once', async () => {
    expect(await keep.run(['198.51.100.7', '198.51.100.7/32'])).toEqual(['192.0.2.10', '198.51.100.7']);
  });

  it('refuses what is not an address, storing nothing', async () => {
    await expect(keep.run(['198.51.100.7', 'nope'])).rejects.toThrow(InvalidArgumentError);
    expect(await stored()).toEqual({});
  });

  it('refuses to work over a malformed list in force', async () => {
    const malformed = new KeepOffEdge(
      new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults(), {
        static: { edge: { never_block: 'nope' } },
      }),
    );

    await expect(malformed.run(['198.51.100.7'])).rejects.toThrow(InvalidArgumentError);
  });

  it('starts from an empty list when none is set', async () => {
    const empty = new KeepOffEdge(new UpdateSettings(new InMemorySettingsRepository(), SettingsSchema.defaults()));

    expect(await empty.run(['198.51.100.7'])).toEqual(['198.51.100.7']);
  });
});
