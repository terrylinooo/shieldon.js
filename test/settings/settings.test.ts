import { beforeEach, describe, expect, it } from 'vitest';
import type { SecretBox } from '../../src/contracts/secret-box.js';
import { SettingType } from '../../src/enums/setting-type.js';
import { InvalidArgumentError, RuntimeError } from '../../src/errors.js';
import { InvalidSettingError } from '../../src/settings/invalid-setting.js';
import { Setting } from '../../src/settings/setting.js';
import { Settings, type SettingsTree } from '../../src/settings/settings.js';
import { SettingsSchema } from '../../src/settings/settings-schema.js';
import { UnreadableSecretError } from '../../src/settings/unreadable-secret.js';
import { ReversingSecretBox } from '../fakes/reversing-secret-box.js';

/** A class the static settings name, as `stages` does in PHP. */
class StageClass {
  readonly id = 'stage';
}

describe('Settings', () => {
  let schema: SettingsSchema;
  let staticValues: SettingsTree;

  beforeEach(() => {
    schema = SettingsSchema.defaults();
    staticValues = {
      stages: [StageClass],
      filters: { frequency: { per_second: '5', per_minute: 60, per_hour: null } },
      rules: { ip: { allow: ['10.0.0.0/8'], deny_all: 'false' } },
      pages: { contact_url: '' },
    };
  });

  it('layers stored settings over the static configuration', () => {
    const settings = Settings.resolve(
      staticValues,
      { 'filters.frequency.per_minute': 30, 'bans.temporary_seconds': null, 'pages.show_reason': true },
      schema,
    );

    expect(settings.get('filters.frequency')).toEqual({ per_second: 5, per_minute: 30, per_hour: null });
    expect(settings.get('bans')).toEqual({ temporary_seconds: null });
    expect(settings.bool('pages.show_reason', false)).toBe(true);
    expect(settings.get('stages')).toEqual([StageClass]);
    expect(settings.isStored('filters.frequency.per_minute')).toBe(true);
    expect(settings.isStored('filters.frequency.per_second')).toBe(false);
  });

  it('types static values of editable keys, so environment strings work', () => {
    const settings = Settings.resolve(staticValues, new Map(), schema);

    expect(settings.nullableInt('filters.frequency.per_second')).toBe(5);
    expect(settings.bool('rules.ip.deny_all', true)).toBe(false);
    expect(settings.get('pages.contact_url', 'missing')).toBeNull();
    expect(settings.strings('rules.ip.allow')).toEqual(['10.0.0.0/8']);
    expect(settings.get('filters.cookie.limit', 'default')).toBe('default');
    expect(settings.section('filters.frequency')).toHaveProperty('per_minute');
  });

  it('ignores stored keys the schema does not know', () => {
    const settings = Settings.resolve(staticValues, { stages: ['Evil'], 'old.key': 1 }, schema);

    expect(settings.get('stages')).toEqual([StageClass]);
    expect(settings.get('old')).toBeNull();
  });

  it.each<[string, SettingsTree, Record<string, unknown>]>([
    ['stored zero limit', {}, { 'filters.frequency.per_minute': 0 }],
    ['stored string list', {}, { 'rules.ip.deny': 'not a list' }],
    ['stored bad CIDR', {}, { 'rules.ip.deny': ['192.0.2.0/33'] }],
    ['static bool', { rules: { ip: { deny_all: 'maybe' } } }, {}],
    ['static float', { filters: { cookie: { limit: 1.5 } } }, {}],
    ['escalation windows reversed', {}, { 'bans.escalation.within': 60, 'bans.escalation.reset_after': 30 }],
    ['unknown driver name', {}, { 'captcha.driver': '../evil' }],
    ['blank fragment', {}, { 'rules.user_agent.deny': [' '] }],
  ])('refuses a stored or static value that does not fit (%s)', (_name, given, stored) => {
    expect(() => Settings.resolve(given, stored, schema)).toThrow(InvalidArgumentError);
  });

  it('refuses a stored or static value that does not fit', () => {
    // The named cases above; the message names the source of the value with a prefix.
    expect(() => Settings.resolve({}, { 'filters.frequency.per_minute': 0 }, schema, 'shieldon.')).toThrow(
      'shieldon.filters.frequency.per_minute (stored) must be at least 1, 0 given.',
    );
    expect(() => Settings.resolve({ filters: { cookie: { limit: 0 } } }, {}, schema, 'shieldon.')).toThrow(
      'shieldon.filters.cookie.limit must be at least 1, 0 given.',
    );
  });

  it('reads typed values and refuses the wrong type', () => {
    const settings = Settings.resolve({ custom: 'text' }, {}, schema);

    expect(settings.int('filters.cookie.limit', 5)).toBe(5);
    expect(() => settings.int('custom', 1)).toThrow(new InvalidArgumentError('Setting "custom" must be an integer.'));
    expect(() => settings.bool('custom', true)).toThrow('Setting "custom" must be true or false.');
    expect(() => settings.nullableInt('custom')).toThrow('Setting "custom" must be an integer or null.');
    expect(settings.nullableInt('filters.cookie.limit')).toBeNull();
    expect(() => settings.section('custom')).toThrow('Setting "custom" must be an array.');
    expect(settings.section('nothing')).toEqual({});
    expect(() => Settings.resolve({ custom: 'text' }, {}, schema, 'app.').int('custom', 1)).toThrow(
      'app.custom must be an integer.',
    );
  });

  it('lets apps add settings', () => {
    const extended = schema.with(new Setting('app.max_items', SettingType.Int, { min: 1, max: 10 }));

    expect(Settings.resolve({}, { 'app.max_items': '7' }, extended).get('app.max_items')).toBe(7);
    expect(extended.has('app.max_items')).toBe(true);
    expect(schema.has('app.max_items')).toBe(false);
    expect(() => Settings.resolve({}, { 'app.max_items': 11 }, extended)).toThrow('between 1 and 10');
  });

  it.each<[SettingType, unknown, unknown]>([
    [SettingType.Bool, 'on', true],
    [SettingType.Bool, '0', false],
    [SettingType.Int, '-3', -3],
    [SettingType.NullableInt, null, null],
    [SettingType.String, 'x', 'x'],
    [SettingType.NullableString, '', null],
    [SettingType.Strings, ['a', 'b'], ['a', 'b']],
    [SettingType.IpRanges, ['2001:db8::/32', '192.0.2.1'], ['2001:db8::/32', '192.0.2.1']],
  ])('normalizes each type (%s %j)', (type, given, expected) => {
    expect(new Setting('a.b', type).normalize(given)).toEqual(expected);
  });

  it('normalizes each type', () => {
    // filter_var(FILTER_VALIDATE_BOOL) and (int) as PHP reads them.
    const bool = new Setting('a.b', SettingType.Bool);
    const int = new Setting('a.b', SettingType.Int);

    expect([' YES ', 'Off', 'no', '', '1', 'true'].map((value) => bool.normalize(value))).toEqual([
      true,
      false,
      false,
      false,
      true,
      true,
    ]);
    expect(bool.normalize(false)).toBe(false);
    expect(Object.is(int.normalize('-0'), 0)).toBe(true);
    expect(int.normalize(12)).toBe(12);
    expect(() => int.normalize('1.5')).toThrow('Setting "a.b" must be an integer.');
    expect(() => int.normalize(2 ** 53)).toThrow('Setting "a.b" must be an integer.');
    expect(() => int.normalize('1234567890123456789')).toThrow('Setting "a.b" must be an integer.');
    expect(() => new Setting('a.b', SettingType.NullableInt).normalize('x')).toThrow(
      'Setting "a.b" must be an integer or null.',
    );
    expect(() => new Setting('a.b', SettingType.Int, { max: 3 }).normalize(4)).toThrow(
      'Setting "a.b" must be at most 3, 4 given.',
    );
    expect(new Setting('a.b', SettingType.NullableString).normalize(null)).toBeNull();
    expect(new Setting('a.b', SettingType.Strings).normalize({})).toEqual([]);
  });

  it.each<[string, SettingType, unknown, string]>([
    ['string from an integer', SettingType.String, 5, 'Setting "a.b" must be a string of at most 2048 bytes.'],
    ['string too long', SettingType.String, 'x'.repeat(2049), 'Setting "a.b" must be a string of at most 2048 bytes.'],
    ['list with an integer', SettingType.Strings, ['a', 5], 'Setting "a.b" must be a string of at most 2048 bytes.'],
  ])('refuses a value of the wrong type (%s)', (_name, type, given, message) => {
    expect(() => new Setting('a.b', type).normalize(given)).toThrow(new InvalidSettingError(message, 'a.b'));
  });

  it('refuses a value of the wrong type', () => {
    // Bytes, not UTF-16 code units, as strlen() counts them.
    expect(() => new Setting('a.b', SettingType.String).normalize('é'.repeat(1025))).toThrow(
      'must be a string of at most 2048 bytes',
    );
    expect(() => new Setting('a.b', SettingType.Strings).normalize(Array.from({ length: 10_001 }, () => 'a'))).toThrow(
      'Setting "a.b" must be a list of strings.',
    );
    expect(() => new Setting('a.b', SettingType.Bool).normalize(1)).toThrow('Setting "a.b" must be true or false.');
  });

  it.each<[string, unknown]>([
    ['a string', 'text'],
    ['a map', { a: 'b' }],
    ['a list with a number', ['a', 1]],
  ])('refuses a list of strings that is not a list (%s)', (_name, value) => {
    expect(() => Settings.resolve({ custom: value }, {}, schema).strings('custom')).toThrow(
      new InvalidArgumentError('Setting "custom" must be a list of strings.'),
    );
  });

  it('refuses a list of strings that is not a list', () => {
    expect(Settings.resolve({}, {}, schema).strings('custom')).toEqual([]);
  });

  it('accepts only the choices of a setting that lists them', () => {
    const one = new Setting('a.b', SettingType.String, { choices: ['one', 'two'] });
    const many = new Setting('a.c', SettingType.Strings, { choices: ['one', 'two'] });

    expect(one.normalize('two')).toBe('two');
    expect(many.normalize(['two', 'one'])).toEqual(['two', 'one']);
    expect(() => one.normalize('three')).toThrow(
      new InvalidSettingError('Setting "a.b" does not accept "three".', 'a.b'),
    );
    expect(() => many.normalize(['one', 'three'])).toThrow('Setting "a.c" does not accept "three".');
  });

  it('offers the notification events as choices', () => {
    expect(schema.setting('notifications.events').choices).toEqual([
      'ban_escalated',
      'temporary_ban',
      'manual_ban',
      'honeypot_ban',
      'probe_ban',
      'stage_ban',
    ]);
  });

  it('refuses a key that is not editable', () => {
    expect(() => schema.setting('stages')).toThrow('not a setting that can be changed');

    try {
      schema.setting('stages');
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidSettingError);
      expect((error as InvalidSettingError).key).toBeNull();
      expect((error as Error).message).toBe('"stages" is not a setting that can be changed at run time.');
    }
  });

  it.each<[string, unknown, string[]]>([
    ['string', ' Cloudflare, aws,,cloudflare ', ['cloudflare', 'aws']],
    ['list', ['Google', 'azure'], ['google', 'azure']],
    ['null', null, []],
    ['empty', '', []],
  ])('reads names from a list or a string separated by commas (%s)', (_name, given, expected) => {
    expect(new Setting('a.b', SettingType.Names).normalize(given)).toEqual(expected);
  });

  it('reads names from a list or a string separated by commas', () => {
    expect(() => new Setting('a.b', SettingType.Names).normalize(Array.from({ length: 10_001 }, () => 'a'))).toThrow(
      'must be a list of names',
    );
    expect(() => new Setting('a.b', SettingType.Names).normalize(['x'.repeat(2049)])).toThrow(
      'must be a list of names',
    );
  });

  it('refuses names that are not strings, or not among its choices', () => {
    const setting = new Setting('a.b', SettingType.Names, { choices: ['one', 'two'] });

    expect(setting.normalize('Two,one')).toEqual(['two', 'one']);
    expect(() => setting.normalize('one,three,four')).toThrow(
      new InvalidSettingError('Setting "a.b" does not accept "three", "four".', 'a.b'),
    );
    expect(() => setting.normalize([1])).toThrow(
      'Setting "a.b" must be a list of names, or names separated by commas.',
    );
    expect(() => setting.normalize({ a: 'one' })).toThrow('must be a list of names');
  });

  it('takes a secret as a string or null, and never quotes it', () => {
    const setting = new Setting('a.b', SettingType.Secret);
    const message = 'Setting "a.b" must be a string of at most 65536 bytes, or null.';

    expect(setting.normalize('token')).toBe('token');
    expect(setting.normalize('')).toBeNull();
    expect(setting.normalize(null)).toBeNull();
    expect(setting.normalize('x'.repeat(65_536))).toBe('x'.repeat(65_536));
    expect(() => setting.normalize(['token'])).toThrow(new InvalidSettingError(message, 'a.b'));
    expect(() => setting.normalize('y'.repeat(65_537))).toThrow(new InvalidSettingError(message, 'a.b'));
  });

  it('lets the edge firewalls be set up at run time', () => {
    const settings = Settings.resolve(
      { edge: { drivers: 'cloudflare,gcp', max_entries: '50', providers: { azure: { ipv6: 'false' } } } },
      {},
      schema,
    );

    expect(settings.get('edge.drivers')).toEqual(['cloudflare', 'gcp']);
    expect(settings.get('edge.max_entries')).toBe(50);
    expect(settings.get('edge.providers.azure.ipv6')).toBe(false);
    expect(schema.setting('edge.providers.cloudflare.api_token').type).toBe(SettingType.Secret);
    expect(schema.setting('edge.providers.aws.scope').type).toBe(SettingType.NullableString);
    expect(() => Settings.resolve({ edge: { max_entries: 0 } }, {}, schema)).toThrow('between 1 and 1000000');
    expect(Object.keys(SettingsSchema.EDGE_PROVIDERS)).toEqual(['cloudflare', 'aws', 'google', 'azure']);
  });

  it('gives a credential in a Secret: the static one as it is, a stored one opened', async () => {
    const box = new ReversingSecretBox();
    const settings = Settings.resolve(
      {
        edge: {
          providers: { cloudflare: { api_token: 'from-config' }, aws: { secret_access_key: 'from-config' } },
        },
      },
      {
        'edge.providers.aws.secret_access_key': box.seal('from-store'),
        'edge.providers.azure.client_secret': null,
      },
      schema,
    );

    expect((await settings.secret('edge.providers.cloudflare.api_token', null))?.reveal()).toBe('from-config');
    expect((await settings.secret('edge.providers.aws.secret_access_key', box))?.reveal()).toBe('from-store');
    expect(await settings.secret('edge.providers.azure.client_secret', null)).toBeNull();
    expect(await settings.secret('edge.providers.google.credentials', box)).toBeNull();
  });

  it.each<[string, SecretBox | null, string]>([
    [
      'sealed elsewhere',
      new ReversingSecretBox(),
      'Setting "edge.providers.aws.secret_access_key" was stored encrypted with another key (was the encryption key, APP_KEY in Laravel, changed?) or altered: enter it again.',
    ],
    [
      'no box',
      null,
      'Setting "edge.providers.aws.secret_access_key" is stored sealed and needs a SecretBox to be opened.',
    ],
  ])('refuses a stored credential it cannot open, naming it (%s)', async (_name, box, message) => {
    const settings = Settings.resolve({}, { 'edge.providers.aws.secret_access_key': 'not sealed' }, schema);
    const error = await settings.secret('edge.providers.aws.secret_access_key', box).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnreadableSecretError);
    expect(error).toBeInstanceOf(RuntimeError);
    expect((error as UnreadableSecretError).message).toBe(message);
    expect((error as UnreadableSecretError).key).toBe('edge.providers.aws.secret_access_key');
    expect((error as UnreadableSecretError).message).not.toContain('not sealed');
  });

  it('refuses a stored credential it cannot open, naming it', async () => {
    // What the box caught stays the cause; any other failure of the box is passed on as it is.
    const cause = new Error('bad tag');
    const settings = Settings.resolve({}, { 'edge.providers.aws.secret_access_key': 'x' }, schema);
    const failing = (error: Error): SecretBox => ({ seal: (value) => value, open: () => Promise.reject(error) });
    const caught = await settings
      .secret('edge.providers.aws.secret_access_key', failing(UnreadableSecretError.sealedElsewhere(null, cause)))
      .catch((error: unknown) => error);

    expect((caught as UnreadableSecretError).cause).toBe(cause);
    expect((caught as UnreadableSecretError).key).toBe('edge.providers.aws.secret_access_key');
    expect(UnreadableSecretError.sealedElsewhere().message).toMatch(/^A stored secret was stored encrypted/);
    await expect(settings.secret('edge.providers.aws.secret_access_key', failing(cause))).rejects.toBe(cause);
  });

  it('refuses a credential that is not a string', async () => {
    await expect(Settings.resolve({ custom: ['a'] }, {}, schema).secret('custom', null)).rejects.toThrow(
      new InvalidArgumentError('Setting "custom" must be a string or null.'),
    );
  });

  it('keeps the settings apart from the configuration they were built from', () => {
    const config = { rules: { ip: { allow: ['10.0.0.0/8'] } }, custom: { list: [1] }, nested: [{ a: 1 }] };
    const settings = Settings.resolve(config, { 'rules.ip.deny': ['192.0.2.1'] }, schema);

    config.rules.ip.allow.push('192.0.2.0/24');
    config.custom.list.push(2);

    expect(settings.get('rules.ip.allow')).toEqual(['10.0.0.0/8']);
    expect(settings.get('custom.list')).toEqual([1]);
    expect(settings.get('nested.0.a')).toBe(1);
    expect(Object.isFrozen(settings.all())).toBe(true);
    expect(Object.isFrozen(settings.get('rules.ip.deny'))).toBe(true);
    expect(settings.all()).toEqual({
      rules: { ip: { allow: ['10.0.0.0/8'], deny: ['192.0.2.1'] } },
      custom: { list: [1] },
      nested: [{ a: 1 }],
    });
  });

  it('puts a value under a key the configuration holds as something else', () => {
    const settings = Settings.resolve(
      { filters: 'off', rules: [1] },
      { 'filters.cookie.limit': 3, 'rules.ip.deny_all': true },
      schema,
    );

    expect(settings.get('filters')).toEqual({ cookie: { limit: 3 } });
    expect(settings.get('rules')).toEqual({ 0: 1, ip: { deny_all: true } });
  });

  it('checks the bounds and the pattern of a setting', () => {
    expect(() => new Setting('a.b', SettingType.Int, { min: 1.5 })).toThrow('Setting "a.b" must have integer bounds.');
    expect(() => new Setting('a.b', SettingType.String, { pattern: /x/g })).toThrow('without the g or y flag');
    expect(() => new Setting('a.b', SettingType.String, { pattern: /x/y })).toThrow('without the g or y flag');
    expect(() => new Setting('1a', SettingType.String)).toThrow(InvalidArgumentError);
    expect(Object.isFrozen(new Setting('a.b', SettingType.String))).toBe(true);
  });

  it('checks escalation windows only when both are integers', () => {
    expect(Settings.resolve({ bans: { escalation: { within: 60 } } }, {}, schema).get('bans.escalation.within')).toBe(
      60,
    );
    expect(SettingsSchema.MAX_EDGE_ENTRIES).toBe(1_000_000);
    expect([...schema.all().keys()]).toEqual([...schema.all().keys()].sort());
  });
});
