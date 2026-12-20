import { beforeEach, describe, expect, it } from 'vitest';
import { UpdateSettings } from '../../src/actions/update-settings.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { SettingsUpdated } from '../../src/events/settings-updated.js';
import { InvalidSettingError } from '../../src/settings/invalid-setting.js';
import type { Settings } from '../../src/settings/settings.js';
import { SettingsSchema } from '../../src/settings/settings-schema.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { RecordingDispatcher } from '../fakes/recording-dispatcher.js';
import { ReversingSecretBox } from '../fakes/reversing-secret-box.js';

describe('UpdateSettings', () => {
  let store: InMemorySettingsRepository;
  let events: RecordingDispatcher;
  let update: UpdateSettings;

  const stored = async (): Promise<Record<string, unknown>> => Object.fromEntries(await store.all());

  beforeEach(() => {
    store = new InMemorySettingsRepository();
    events = new RecordingDispatcher();
    update = new UpdateSettings(store, SettingsSchema.defaults(), {
      static: { bans: { escalation: { within: 5, reset_after: 1800 } } },
      events,
    });
  });

  it('stores typed values and returns the settings in force', async () => {
    const settings = await update.run({ 'filters.frequency.per_minute': '30', 'pages.show_reason': 'true' });

    expect(await stored()).toEqual({ 'filters.frequency.per_minute': 30, 'pages.show_reason': true });
    expect(settings.get('filters.frequency.per_minute')).toBe(30);
    expect(settings.get('bans.escalation.reset_after')).toBe(1800);
    expect(events.events).toEqual([new SettingsUpdated(['filters.frequency.per_minute', 'pages.show_reason'], [])]);
  });

  it('forgets keys so the static value applies again', async () => {
    await update.run({ 'bans.escalation.within': 10, 'filters.cookie.limit': 3 });
    const settings = await update.run(new Map(), ['bans.escalation.within']);

    expect(await stored()).toEqual({ 'filters.cookie.limit': 3 });
    expect(settings.get('bans.escalation.within')).toBe(5);
    expect(events.events.at(-1)).toEqual(new SettingsUpdated([], ['bans.escalation.within']));
  });

  it.each<[string, Record<string, unknown>, string[], string | null]>([
    ['not editable', { stages: ['Evil'] }, [], null],
    ['out of range', { 'filters.cookie.limit': 2, 'filters.cookie.window': 0 }, [], 'filters.cookie.window'],
    ['inconsistent with the static value', { 'bans.escalation.within': 3600 }, [], 'bans.escalation.within'],
    ['forget an unknown key', {}, ['database.connection'], null],
    ['store and forget', { 'filters.cookie.limit': 4 }, ['filters.cookie.limit'], 'filters.cookie.limit'],
    ['a retention beyond a hundred years', { 'logs.retention_days': 36_501 }, [], 'logs.retention_days'],
  ])('writes nothing when a value is refused, naming the setting at fault (%s)', async (_name, values, forget, key) => {
    await store.put(new Map([['filters.cookie.limit', 3]]));

    const error = await update.run(values, forget).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(InvalidSettingError);
    expect((error as InvalidSettingError).key).toBe(key);
    expect(await stored()).toEqual({ 'filters.cookie.limit': 3 });
    expect(events.events).toEqual([]);
  });

  it('writes nothing when a value is refused, naming the setting at fault', async () => {
    await expect(update.run({}, ['filters.cookie.limit', 'stages'])).rejects.toThrow(
      '"stages" is not a setting that can be changed at run time.',
    );
    await expect(update.run({ 'filters.cookie.limit': 1 }, ['filters.cookie.limit'])).rejects.toThrow(
      'Setting "filters.cookie.limit" cannot be both stored and forgotten.',
    );
    expect(events.events).toEqual([]);
  });

  it('writes nothing and announces nothing when nothing changes', async () => {
    await store.put(new Map([['filters.cookie.limit', 3]]));

    expect((await update.run({})).get('filters.cookie.limit')).toBe(3);
    expect(events.events).toEqual([]);
  });

  it('lets a check refuse the settings before they are written', async () => {
    const seen: string[][] = [];
    const checked = new UpdateSettings(store, SettingsSchema.defaults(), {
      events,
      check: (settings: Settings, changed: string[]) => {
        seen.push(changed);

        if (settings.get('captcha.driver') === 'nope') {
          throw new InvalidArgumentError('no such driver');
        }
      },
    });

    await checked.run({ 'captcha.driver': 'turnstile', 'filters.cookie.limit': 3 });

    await expect(checked.run({ 'captcha.driver': 'nope' })).rejects.toThrow('no such driver');
    expect(await stored()).toEqual({ 'captcha.driver': 'turnstile', 'filters.cookie.limit': 3 });
    expect(seen).toEqual([['captcha.driver', 'filters.cookie.limit'], ['captcha.driver']]);
    expect(events.events).toHaveLength(1);
  });

  it('stores a credential sealed, and gives it back sealed', async () => {
    const box = new ReversingSecretBox();
    const sealing = new UpdateSettings(store, SettingsSchema.defaults(), { events, secrets: box });

    const settings = await sealing.run({
      'edge.providers.cloudflare.api_token': 'token',
      'edge.providers.aws.session_token': '',
    });

    expect([...(await store.all())]).toEqual([
      ['edge.providers.aws.session_token', null],
      ['edge.providers.cloudflare.api_token', 'sealed:nekot'],
    ]);
    expect(settings.get('edge.providers.cloudflare.api_token')).toBe('sealed:nekot');
    expect((await settings.secret('edge.providers.cloudflare.api_token', box))?.reveal()).toBe('token');
  });

  it('refuses to store a credential in clear', async () => {
    const error = await update
      .run({ 'edge.providers.cloudflare.api_token': 'token' })
      .catch((caught: unknown) => caught);

    expect(error).toEqual(
      new InvalidSettingError(
        'Setting "edge.providers.cloudflare.api_token" is a secret and is stored only encrypted, which needs a SecretBox.',
        'edge.providers.cloudflare.api_token',
      ),
    );
    expect(await stored()).toEqual({});
  });

  it('clears a credential without a box', async () => {
    await update.run({ 'edge.providers.cloudflare.api_token': null });

    expect(await stored()).toEqual({ 'edge.providers.cloudflare.api_token': null });
  });

  it('works without events or a check', async () => {
    const quiet = new UpdateSettings(store, SettingsSchema.defaults());

    expect((await quiet.run({ 'filters.cookie.limit': 2 })).get('filters.cookie.limit')).toBe(2);
    expect(events.events).toEqual([]);
  });
});
