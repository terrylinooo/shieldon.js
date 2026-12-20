/*
 * The alerts of the setup without a framework, wired the same way as
 * PHP's tests/Core/PlainPhpAlertsTest.php: only the HTTP client, the
 * SQLite connection and the clock differ.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AlertChannels } from '../src/alerts/alert-channels.js';
import { AlertComposer } from '../src/alerts/alert-composer.js';
import { AlertThrottle } from '../src/alerts/alert-throttle.js';
import { FetchWebhookPoster } from '../src/alerts/fetch-webhook-poster.js';
import { SendBanAlerts } from '../src/alerts/send-ban-alerts.js';
import { FrozenClock } from '../src/clock/frozen-clock.js';
import { EventDispatcher } from '../src/dispatch/event-dispatcher.js';
import { AlertKind } from '../src/enums/alert-kind.js';
import { Reason } from '../src/enums/reason.js';
import { IpBanned } from '../src/events/ip-banned.js';
import { Firewall } from '../src/firewall.js';
import { VisitorFactory } from '../src/http/visitor-factory.js';
import { FrequencyFilter } from '../src/inspection/filters/frequency-filter.js';
import { InspectionPipeline } from '../src/inspection/inspection-pipeline.js';
import { RuleListRule } from '../src/inspection/rules/rule-list-rule.js';
import { Rule } from '../src/rules/rule.js';
import { TemporaryBans } from '../src/rules/temporary-bans.js';
import { Database } from '../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../src/storage/sql/node-sqlite-connection.js';
import { SqlCounterStore } from '../src/storage/sql/sql-counter-store.js';
import { SqlRuleRepository } from '../src/storage/sql/sql-rule-repository.js';
import { SqlSchema } from '../src/storage/sql/sql-schema.js';
import { FakeHttpClient } from './fakes/fake-http-client.js';

let clock: FrozenClock;
let connection: NodeSqliteConnection;
let rules: SqlRuleRepository;
let http: FakeHttpClient;
let alerts: SendBanAlerts;
let events: EventDispatcher;
let firewall: Firewall;

beforeEach(async () => {
  clock = new FrozenClock(1_700_000_400);
  connection = await NodeSqliteConnection.open();
  const db = new Database(connection);
  await new SqlSchema(db).create();

  rules = new SqlRuleRepository(db, clock);
  const counters = new SqlCounterStore(db, clock);

  http = new FakeHttpClient();
  const webhooks = new FetchWebhookPoster({ fetch: http.fetch });

  alerts = SendBanAlerts.throttled(
    AlertChannels.fromSettings(webhooks, {
      slack_webhook_url: null,
      discord_webhook_url: '',
      telegram_bot_token: '123456:ABC-DEF',
      telegram_chat_id: '-1001234567890',
    }),
    new AlertThrottle(counters, clock, { window: 600 }),
    {
      writer: new AlertComposer({ site: 'example.com', timezone: 'UTC' }),
      kinds: [AlertKind.BanEscalated, AlertKind.TemporaryBan, AlertKind.ManualBan],
    },
  );

  events = new EventDispatcher(alerts.listeners());

  firewall = new Firewall(
    new InspectionPipeline([new RuleListRule(rules, clock), new FrequencyFilter(counters, clock, { perSecond: 2 })]),
    { events, temporaryBans: new TemporaryBans(rules, clock, 3600), clock },
  );
});

afterEach(async () => {
  await connection.close();
});

/** The first line of the text of every message posted. */
function bannedTexts(client: FakeHttpClient): string[] {
  return client.requests.map((_request, i) => String(client.json(i)['text']).split('\n')[0] ?? '');
}

/**
 * What BanIp (stage 6 actions) does with an address: store a manual ban,
 * then dispatch IpBanned. It stands in for `new BanIp(rules, clock, events)`
 * until the actions are ported.
 */
async function banIp(ip: string): Promise<void> {
  const rule = Rule.deny(ip, Reason.ManualBan, clock.now());
  await rules.save(rule);
  await events.dispatch(new IpBanned(rule, true));
}

describe('plain Node alerts', () => {
  it('alerts once per window about the bans the firewall stores, then sums up the rest', async () => {
    const factory = new VisitorFactory();

    for (const ip of ['192.0.2.1', '192.0.2.2', '192.0.2.3']) {
      const visitor = factory.fromServerParams({ REMOTE_ADDR: ip });

      for (let i = 0; i < 3; i++) {
        await firewall.inspect(visitor);
      }
    }

    await banIp('198.51.100.7');

    clock.advance(600);
    await alerts.flush();

    expect(bannedTexts(http)).toEqual([
      'example.com: 192.0.2.1 is banned for a while',
      'example.com: 198.51.100.7 was banned by an administrator',
      'example.com: 2 more temporary bans during this period',
    ]);
    expect(http.requests[0]?.url).toBe('https://api.telegram.org/bot123456:ABC-DEF/sendMessage');
  });
});
