import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Alert } from '../../src/alerts/alert.js';
import { AlertChannels } from '../../src/alerts/alert-channels.js';
import { AlertComposer } from '../../src/alerts/alert-composer.js';
import { AlertFailedError } from '../../src/alerts/alert-failed.js';
import { AlertLog, type AlertReport } from '../../src/alerts/alert-log.js';
import { AlertThrottle } from '../../src/alerts/alert-throttle.js';
import { DiscordWebhookSender } from '../../src/alerts/discord-webhook-sender.js';
import { InvalidAlertSettingError } from '../../src/alerts/invalid-alert-setting.js';
import { SendBanAlerts } from '../../src/alerts/send-ban-alerts.js';
import { SlackWebhookSender } from '../../src/alerts/slack-webhook-sender.js';
import type { Suppressed } from '../../src/alerts/suppressed.js';
import { TelegramBotSender } from '../../src/alerts/telegram-bot-sender.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Timestamp } from '../../src/clock/timestamp.js';
import type { AlertSender } from '../../src/contracts/alert-sender.js';
import type { AlertWriter } from '../../src/contracts/alert-writer.js';
import type { CounterStore } from '../../src/contracts/counter-store.js';
import type { WebhookPoster } from '../../src/contracts/webhook-poster.js';
import { EventDispatcher } from '../../src/dispatch/event-dispatcher.js';
import { AlertKind } from '../../src/enums/alert-kind.js';
import { Reason } from '../../src/enums/reason.js';
import { RuntimeError } from '../../src/errors.js';
import { BanEscalated } from '../../src/events/ban-escalated.js';
import { IpBanned } from '../../src/events/ip-banned.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { RecordingSender } from '../fakes/recording-sender.js';

/** What `run` writes to standard error (PHP's error log). */
async function errorLogOf(run: () => unknown): Promise<string> {
  let written = '';
  const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
    written += String(chunk);

    return true;
  });

  try {
    await run();
    // Let a report callback's rejection be logged.
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    spy.mockRestore();
  }

  return written;
}

function escalated(ip = '192.0.2.1'): BanEscalated {
  return new BanEscalated(new Visitor(ip), Reason.SecondlyLimit, 10, Timestamp.at(1_700_000_000));
}

function manualBan(ip = '192.0.2.9'): IpBanned {
  return new IpBanned(Rule.deny(ip, Reason.ManualBan, Timestamp.at(1_700_000_000)), true);
}

/** A poster that keeps the services it was asked to post to. */
class ChannelsPoster implements WebhookPoster {
  readonly channels: string[] = [];

  readonly urls: string[] = [];

  post(channel: string, url: string): Promise<void> {
    this.channels.push(channel);
    this.urls.push(url);

    return Promise.resolve();
  }
}

let clock: FrozenClock;
let sender: RecordingSender;
let failures: [string, string][];
let report: AlertReport;

beforeEach(() => {
  clock = new FrozenClock(1_700_000_400);
  sender = new RecordingSender();
  failures = [];
  report = (error, channel) => {
    failures.push([channel, error.message]);
  };
});

describe('SendBanAlerts', () => {
  it('sends an alert for the kinds it is told to, permanent bans by default', async () => {
    const alerts = SendBanAlerts.unthrottled(new AlertChannels({ test: sender }));

    await alerts.handle(escalated());
    await alerts.handle(manualBan());
    await alerts.handle({ rule: manualBan().rule });

    expect(sender.subjects()).toEqual(['Shieldon: 192.0.2.1 is now banned for good']);
  });

  it('sends every alert without a throttle', async () => {
    const alerts = SendBanAlerts.unthrottled(new AlertChannels({ test: sender }), {
      kinds: [AlertKind.BanEscalated, AlertKind.ManualBan],
    });

    await alerts.handle(escalated('192.0.2.1'));
    await alerts.handle(escalated('192.0.2.2'));
    await alerts.handle(manualBan());
    await alerts.flush();

    expect(sender.alerts).toHaveLength(3);
  });

  it("holds back repeats and sends the summary with the next window's first alert", async () => {
    const alerts = SendBanAlerts.throttled(
      new AlertChannels({ test: sender }),
      new AlertThrottle(new InMemoryCounterStore(clock), clock),
    );

    for (let i = 1; i <= 5; i++) {
      await alerts.handle(escalated(`192.0.2.${String(i)}`));
    }

    clock.advance(600);
    await alerts.handle(escalated('192.0.2.99'));

    expect(sender.subjects()).toEqual([
      'Shieldon: 192.0.2.1 is now banned for good',
      'Shieldon: 4 more bans made permanent during this period',
      'Shieldon: 192.0.2.99 is now banned for good',
    ]);
  });

  it('sends a due summary when flushed', async () => {
    const alerts = SendBanAlerts.throttled(
      new AlertChannels({ test: sender }),
      new AlertThrottle(new InMemoryCounterStore(clock), clock),
    );

    await alerts.handle(escalated('192.0.2.1'));
    await alerts.handle(escalated('192.0.2.2'));
    await alerts.flush();
    clock.advance(600);
    await alerts.flush();
    await alerts.flush();

    expect(sender.subjects()).toEqual([
      'Shieldon: 192.0.2.1 is now banned for good',
      'Shieldon: 1 more ban made permanent during this period',
    ]);
  });

  it('keeps sending to the other channels when one fails, and reports the failure', async () => {
    const alerts = SendBanAlerts.unthrottled(
      new AlertChannels({ slack: new RecordingSender(AlertFailedError.status('Slack', 500)), test: sender }),
      { report },
    );

    await alerts.handle(escalated());

    expect(sender.alerts).toHaveLength(1);
    expect(failures).toEqual([['slack', 'Slack answered with HTTP 500.']]);
  });

  it("sends nothing and reports when the throttle's store fails", async () => {
    const down = (): Promise<never> => Promise.reject(new RuntimeError('store down'));
    const store: CounterStore = {
      increment: down,
      get: down,
      forget: () => Promise.resolve(),
      touch: () => Promise.resolve(1),
      forgetPool: () => Promise.resolve(),
    };

    const alerts = SendBanAlerts.throttled(new AlertChannels({ test: sender }), new AlertThrottle(store, clock), {
      report,
    });

    await alerts.handle(escalated());
    await alerts.flush();

    expect(sender.alerts).toEqual([]);
    expect(failures).toEqual([
      ['@throttle', 'store down'],
      ['@throttle', 'store down'],
    ]);
  });

  it('writes failures to the PHP error log without a reporter', async () => {
    const log = await errorLogOf(() =>
      SendBanAlerts.unthrottled(
        new AlertChannels({ slack: new RecordingSender(AlertFailedError.unreachable('Slack')) }),
      ).handle(escalated()),
    );

    expect(log).toContain('Shieldon could not send an alert through slack: Slack could not be reached.');
  });

  it('logs a reporter that throws instead of throwing into the request', async () => {
    const throwing: AlertReport = () => {
      throw new RuntimeError('reporter broken: secret');
    };

    const log = await errorLogOf(async () => {
      const alerts = SendBanAlerts.throttled(
        new AlertChannels({ slack: new RecordingSender(AlertFailedError.status('Slack', 500)) }),
        new AlertThrottle(new InMemoryCounterStore(clock), clock),
        { report: throwing },
      );

      await alerts.handle(escalated('192.0.2.1'));
      await alerts.handle(escalated('192.0.2.2'));
      clock.advance(600);
      await alerts.flush();
    });

    expect(
      log.split('Shieldon could not send an alert through slack, and the report closure failed too.').length - 1,
    ).toBe(2);
    expect(log).not.toContain('secret');
  });

  it('logs a reporter that rejects instead of rejecting into the request', async () => {
    const rejecting: AlertReport = () => Promise.reject(new RuntimeError('reporter broken: secret'));

    const log = await errorLogOf(() =>
      SendBanAlerts.unthrottled(
        new AlertChannels({ slack: new RecordingSender(AlertFailedError.status('Slack', 500)) }),
        { report: rejecting },
      ).handle(escalated()),
    );

    expect(log).toBe('Shieldon could not send an alert through slack, and the report closure failed too.\n');
  });

  it('waits for an async reporter before handle() and flush() resolve', async () => {
    const reported: string[] = [];
    const slow: AlertReport = async (_error, source) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      reported.push(source);
    };
    const alerts = SendBanAlerts.throttled(
      new AlertChannels({ slack: new RecordingSender(AlertFailedError.status('Slack', 500)) }),
      new AlertThrottle(new InMemoryCounterStore(clock), clock),
      { report: slow },
    );

    await alerts.handle(escalated('192.0.2.1'));
    expect(reported).toEqual(['slack']);

    await alerts.handle(escalated('192.0.2.2'));
    clock.advance(600);
    await alerts.flush();
    expect(reported).toEqual(['slack', 'slack']);
  });

  it('reports a writer that throws and sends nothing for it', async () => {
    const writer: AlertWriter = {
      forBan: () => {
        throw new RuntimeError('no translation');
      },
      summary: (suppressed: Suppressed) => new Alert(suppressed.kind, `${String(suppressed.count)} more`, ''),
      test: () => new Alert(null, 'test', ''),
    };

    const alerts = SendBanAlerts.unthrottled(new AlertChannels({ test: sender }), { writer, report });
    await alerts.handle(escalated());

    expect(sender.alerts).toEqual([]);
    expect(failures).toEqual([['@writer', 'no translation']]);
  });

  it('awaits a writer that answers with a promise', async () => {
    const writer: AlertWriter = {
      forBan: () => Promise.resolve(new Alert(AlertKind.BanEscalated, 'loaded later', '')),
      summary: () => Promise.reject(new RuntimeError('unused')),
      test: () => Promise.reject(new RuntimeError('unused')),
    };

    await SendBanAlerts.unthrottled(new AlertChannels({ test: sender }), { writer }).handle(escalated());

    expect(sender.subjects()).toEqual(['loaded later']);
  });

  it('uses the composer it is given', async () => {
    await SendBanAlerts.unthrottled(new AlertChannels({ test: sender }), {
      writer: new AlertComposer({ site: 'example.com' }),
    }).handle(escalated());

    expect(sender.subjects()).toEqual(['example.com: 192.0.2.1 is now banned for good']);
  });

  it('lists itself for the events it handles', async () => {
    const alerts = SendBanAlerts.unthrottled(new AlertChannels({ test: sender }));
    const listeners = alerts.listeners();

    expect(listeners.map(([eventClass]) => eventClass)).toEqual([IpBanned, BanEscalated]);
    expect(listeners[0]?.[1]).toHaveLength(1);
    expect(listeners[1]?.[1][0]).toBe(listeners[0]?.[1][0]);
    expect(alerts.listeners()[0]?.[1][0]).toBe(listeners[0]?.[1][0]);

    await new EventDispatcher(listeners).dispatch(escalated());

    expect(sender.subjects()).toEqual(['Shieldon: 192.0.2.1 is now banned for good']);
  });

  it('reports how each channel went', async () => {
    const failure = new RuntimeError('custom channel down');
    const channels = new AlertChannels({ ok: sender, broken: new RecordingSender(failure) });

    expect(channels.names()).toEqual(['ok', 'broken']);
    expect(await channels.send(new AlertComposer().test(Timestamp.at(0)))).toEqual(
      new Map([
        ['ok', null],
        ['broken', failure],
      ]),
    );
  });

  it('reports a sender that throws something that is not an error, without quoting it', async () => {
    const odd: AlertSender = {
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a sender of your own may reject with anything
      send: () => Promise.reject('https://hooks.slack.com/services/T0/B0/secret'),
    };

    const results = await new AlertChannels({ odd }).send(new Alert(null, 'S', 'I'));
    const log = await errorLogOf(() => SendBanAlerts.unthrottled(new AlertChannels({ odd })).handle(escalated()));

    expect(results.get('odd')).toBeInstanceOf(RuntimeError);
    expect(results.get('odd')?.message).toBe('A value that is not an Error was thrown.');
    expect(log).toBe('Shieldon could not send an alert through odd: RuntimeError\n');
  });

  it('does nothing, and touches no store, without channels', async () => {
    const counters = new InMemoryCounterStore(clock);
    const alerts = SendBanAlerts.throttled(AlertChannels.build({}), new AlertThrottle(counters, clock));

    await alerts.handle(escalated());
    await alerts.flush();

    expect(
      await counters.get(`shieldon:alert:default:ban_escalated:600:${String(Math.trunc(1_700_000_400 / 600))}`),
    ).toBe(0);
  });

  it('sends one summary of every late window, then the alert, per ban', async () => {
    const counters = new InMemoryCounterStore(clock);
    const alerts = SendBanAlerts.throttled(new AlertChannels({ test: sender }), new AlertThrottle(counters, clock));
    const next = `shieldon:alert:default:ban_escalated:600:${String(Math.trunc(1_700_000_400 / 600) + 1)}`;

    await alerts.handle(escalated('192.0.2.1'));
    await alerts.handle(escalated('192.0.2.2'));
    clock.advance(600);
    await counters.increment(next, 4200);
    await counters.increment(next, 4200);
    clock.advance(600);
    await alerts.handle(escalated('192.0.2.3'));

    expect(sender.subjects()).toEqual([
      'Shieldon: 192.0.2.1 is now banned for good',
      'Shieldon: 2 more bans made permanent during this period',
      'Shieldon: 192.0.2.3 is now banned for good',
    ]);
  });

  it('names its throttle and its intent', async () => {
    const unthrottled = SendBanAlerts.unthrottled(new AlertChannels({ test: sender }), {
      kinds: [AlertKind.ManualBan],
    });

    await unthrottled.handle(manualBan());
    await unthrottled.handle(manualBan());
    await unthrottled.handle(escalated());

    expect(sender.subjects()).toEqual([
      'Shieldon: 192.0.2.9 was banned by an administrator',
      'Shieldon: 192.0.2.9 was banned by an administrator',
    ]);
  });

  it('logs only the class of an exception Core does not vouch for', async () => {
    class LeakyError extends Error {}
    const leaky = new LeakyError('cURL error 28 for https://hooks.slack.com/services/T0/B0/secret');
    const anonymous = new (class extends Error {})('https://api.telegram.org/bot123:secret/sendMessage');

    const log = await errorLogOf(() =>
      SendBanAlerts.unthrottled(
        new AlertChannels({ custom: new RecordingSender(leaky), other: new RecordingSender(anonymous) }),
      ).handle(escalated()),
    );

    expect(log).toContain('Shieldon could not send an alert through custom: LeakyError');
    expect(log).toContain('Shieldon could not send an alert through other: an exception');
    expect(log).not.toContain('secret');
    expect(log).not.toContain('hooks.slack.com');
  });

  it('builds the channels it can and leaves out a malformed one, without throwing', async () => {
    const poster = new ChannelsPoster();
    const factories = {
      slack: () => new SlackWebhookSender(poster, 'https://hooks.slack.com/services/T0/B0/secret'),
      telegram: () => new TelegramBotSender(poster, '123456secret', '-1001'),
      discord: () => new DiscordWebhookSender(poster, 'https://discord.com/api/webhooks/1/secret'),
    };

    let channels: AlertChannels | null = null;
    const log = await errorLogOf(async () => {
      channels = AlertChannels.build(factories);
      await SendBanAlerts.unthrottled(channels).handle(escalated());
    });

    expect((channels as AlertChannels | null)?.names()).toEqual(['slack', 'discord']);
    expect(poster.channels).toEqual(['Slack', 'Discord']);
    expect(log).toContain(
      'Shieldon could not set up the alert channel "telegram": The Telegram bot token must look like "123456:ABC-DEF...".',
    );
    expect(log).not.toContain('secret');

    AlertChannels.build(factories, report);

    expect(failures).toEqual([['telegram', 'The Telegram bot token must look like "123456:ABC-DEF...".']]);
  });

  it('logs a setup failure whose report closure throws', async () => {
    const log = await errorLogOf(() =>
      AlertChannels.build(
        {
          custom: () => {
            throw new RuntimeError('secret');
          },
        },
        () => {
          throw new RuntimeError('secret');
        },
      ),
    );

    expect(log).toContain('Shieldon could not set up the alert channel "custom", and the report closure failed too.');
    expect(log).not.toContain('secret');
  });

  it.each<[string, ReadonlyMap<string, AlertSender> | Readonly<Record<string, AlertSender>>]>([
    ['empty', { '': new RecordingSender() }],
    ['reserved', { '@throttle': new RecordingSender() }],
    ['a list', [new RecordingSender()] as unknown as Readonly<Record<string, AlertSender>>],
    ['a numeric name', { '123': new RecordingSender() }],
    ['a negative number in a Map', new Map([['-5', new RecordingSender()]])],
  ])('refuses a channel name that is empty, a number or reserved (%s)', (_name, senders) => {
    expect(() => new AlertChannels(senders)).toThrow(
      new InvalidAlertSettingError(
        'An alert channel\'s name must not be empty, a number or start with "@", which SendBanAlerts keeps for its own reports.',
      ),
    );
  });

  it('accepts names PHP keeps as strings, though they look like numbers', () => {
    const names = ['0123', '1.5', '-0', '9223372036854775808', ' 1'];
    const channels = new AlertChannels(new Map(names.map((name) => [name, sender])));

    expect(channels.names()).toEqual(names);
  });

  it('leaves out a channel with a numeric name when it builds them, and reports it', () => {
    const channels = AlertChannels.build({ '5': () => new RecordingSender() }, report);

    expect(channels.isEmpty()).toBe(true);
    expect(failures[0]?.[0]).toBe('5');
    expect(failures[0]?.[1]).toMatch(/^An alert channel's name must not be empty, a number or start with "@"/);
  });

  it('leaves out a channel with a reserved name when it builds them, and reports it', () => {
    let built = false;

    const channels = AlertChannels.build(
      new Map([
        [
          '@writer',
          () => {
            built = true;

            return new RecordingSender();
          },
        ],
        ['test', () => sender],
      ]),
      report,
    );

    expect(channels.names()).toEqual(['test']);
    expect(built).toBe(false);
    expect(failures[0]?.[0]).toBe('@writer');
    expect(failures[0]?.[1]).toMatch(/^An alert channel's name must not be empty, a number or start with "@"/);
  });

  it.each<[string, Record<string, string | null | undefined>, string[], [string, string][]]>([
    ['nothing', {}, [], []],
    [
      'empty and null values',
      { slack_webhook_url: '', discord_webhook_url: null, telegram_bot_token: ' ', telegram_chat_id: undefined },
      [],
      [],
    ],
    [
      'every channel',
      {
        slack_webhook_url: 'https://hooks.slack.com/services/T0/B0/secret',
        discord_webhook_url: ' https://discord.com/api/webhooks/1/secret ',
        telegram_bot_token: '123456:secret',
        telegram_chat_id: '-1001',
        mail_to: 'ignored@example.com',
      },
      ['slack', 'discord', 'telegram'],
      [],
    ],
    [
      'a malformed URL',
      {
        slack_webhook_url: 'http://hooks.slack.com/secret',
        discord_webhook_url: 'https://discord.com/api/webhooks/1/secret',
      },
      ['discord'],
      [['slack', 'The Slack webhook URL must be an https URL.']],
    ],
    [
      'telegram without its chat',
      { telegram_bot_token: '123456:secret' },
      [],
      [['telegram', 'The Telegram channel needs both telegram_bot_token and telegram_chat_id.']],
    ],
    [
      'telegram without its token',
      { telegram_chat_id: '-1001', telegram_api_base: 'https://tg.example.com' },
      [],
      [['telegram', 'The Telegram channel needs both telegram_bot_token and telegram_chat_id.']],
    ],
    [
      'telegram with a malformed token',
      { telegram_bot_token: 'secret', telegram_chat_id: '-1001' },
      [],
      [['telegram', 'The Telegram bot token must look like "123456:ABC-DEF...".']],
    ],
  ])(
    'builds the configured channels from settings, leaving out the empty ones quietly and reporting the bad ones (%s)',
    async (_name, settings, names, expected) => {
      const poster = new ChannelsPoster();
      const channels = AlertChannels.fromSettings(poster, settings, report);
      await channels.send(new AlertComposer().test(Timestamp.at(0)));

      expect(channels.names()).toEqual(names);
      expect(poster.channels).toEqual(names.map((name) => name.charAt(0).toUpperCase() + name.slice(1)));
      expect(failures).toEqual(expected);

      for (const [, message] of failures) {
        expect(message).not.toContain('secret');
      }
    },
  );

  it('posts to the Telegram Bot API server the settings name', async () => {
    const poster = new ChannelsPoster();

    await AlertChannels.fromSettings(poster, {
      telegram_bot_token: '123456:ABC',
      telegram_chat_id: '-1001',
      telegram_api_base: 'https://tg.example.com/',
    }).send(new AlertComposer().test(Timestamp.at(0)));

    expect(poster.urls).toEqual(['https://tg.example.com/bot123456:ABC/sendMessage']);
  });

  it('reads only its own settings, not those an object inherits', () => {
    const settings = Object.create({ slack_webhook_url: 'https://hooks.slack.com/services/T0/B0/x' }) as Record<
      string,
      string
    >;

    expect(AlertChannels.fromSettings(new ChannelsPoster(), settings).isEmpty()).toBe(true);
  });

  it.each([
    ['no token', { telegram_chat_id: '-1001' }, 'telegram_bot_token'],
    ['no chat', { telegram_bot_token: '123456:secret' }, 'telegram_chat_id'],
  ])('names the missing Telegram setting (%s)', (_name, settings, key) => {
    const keys: (string | null)[] = [];

    AlertChannels.fromSettings(new ChannelsPoster(), settings, (error) => {
      keys.push(error instanceof InvalidAlertSettingError ? error.key : null);
    });

    expect(keys).toEqual([key]);
  });

  it('takes the kinds by their values too, once each', async () => {
    const alerts = SendBanAlerts.unthrottled(new AlertChannels({ test: sender }), {
      kinds: ['manual_ban', AlertKind.ManualBan, 'ban_escalated'],
    });

    await alerts.handle(manualBan());
    await alerts.handle(escalated());

    expect(sender.subjects()).toEqual([
      'Shieldon: 192.0.2.9 was banned by an administrator',
      'Shieldon: 192.0.2.1 is now banned for good',
    ]);
  });

  it.each<[string, unknown, string]>([
    ['a misspelled value', 'manual_bans', '"manual_bans"'],
    ['a number', 1, 'int'],
  ])('refuses an unknown kind, so a typo never silences the alerts (%s)', (_name, kind, named) => {
    let thrown: unknown = null;

    try {
      SendBanAlerts.unthrottled(new AlertChannels({}), { kinds: [AlertKind.BanEscalated, kind as string] });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(InvalidAlertSettingError);
    expect((thrown as InvalidAlertSettingError).key).toBe('kinds');
    expect((thrown as InvalidAlertSettingError).message).toBe(
      `Unknown alert kind ${named}; use an AlertKind or one of ban_escalated, temporary_ban, manual_ban, honeypot_ban, probe_ban, stage_ban.`,
    );
  });

  it('names the channel next to the service in the error log, to tell two webhooks of one service apart', async () => {
    const log = await errorLogOf(() =>
      SendBanAlerts.unthrottled(
        new AlertChannels({
          ops: new RecordingSender(AlertFailedError.status('Slack', 404)),
          security: new RecordingSender(AlertFailedError.status('Slack', 404)),
        }),
      ).handle(escalated()),
    );

    expect(log).toContain('Shieldon could not send an alert through ops: Slack answered with HTTP 404.');
    expect(log).toContain('Shieldon could not send an alert through security: Slack answered with HTTP 404.');
  });

  it('describes a failure safely for a logger of your own', () => {
    expect(AlertLog.describe(AlertFailedError.status('Slack', 404))).toBe('Slack answered with HTTP 404.');
    expect(AlertLog.describe(new RuntimeError('https://hooks.slack.com/services/T0/B0/secret'))).toBe('RuntimeError');
    expect(AlertLog.describe(new InvalidAlertSettingError('The alert scope must be ...', 'scope'))).toBe(
      'The alert scope must be ...',
    );
    expect(AlertLog.describe('https://hooks.slack.com/services/T0/B0/secret')).toBe('an exception');
    expect(AlertLog.describe(Object.create(null))).toBe('an exception');
  });
});
