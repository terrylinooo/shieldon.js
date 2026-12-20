/*
 * The server of docs/without-a-framework.md, wired the same way, so the
 * example there keeps working: only the database file, the clock and the
 * port differ. The first three cases are PHP's tests/Core/PlainPhpSetupTest.php
 * (they inspect through the Firewall, as the PHP front controller does);
 * the last drives the example's HTTP server end to end.
 */
import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ResolveChallenge } from '../src/actions/resolve-challenge.js';
import { FrozenClock } from '../src/clock/frozen-clock.js';
import { Action } from '../src/enums/action.js';
import { RuleType } from '../src/enums/rule-type.js';
import { Firewall } from '../src/firewall.js';
import { VisitorFactory } from '../src/http/visitor-factory.js';
import { FrequencyFilter } from '../src/inspection/filters/frequency-filter.js';
import { InspectionPipeline } from '../src/inspection/inspection-pipeline.js';
import { IpRule } from '../src/inspection/rules/ip-rule.js';
import { RuleListRule } from '../src/inspection/rules/rule-list-rule.js';
import { UserAgentRule } from '../src/inspection/rules/user-agent-rule.js';
import type { Visitor } from '../src/inspection/visitor.js';
import { shieldonHandler } from '../src/middleware/node-handler.js';
import { TemporaryBans } from '../src/rules/temporary-bans.js';
import { Database } from '../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../src/storage/sql/node-sqlite-connection.js';
import { SqlCounterStore } from '../src/storage/sql/sql-counter-store.js';
import { SqlRuleRepository } from '../src/storage/sql/sql-rule-repository.js';
import { SqlSchema } from '../src/storage/sql/sql-schema.js';
import { FakeCaptcha } from './fakes/fake-captcha.js';

let clock: FrozenClock;
let connection: NodeSqliteConnection;
let rules: SqlRuleRepository;
let counters: SqlCounterStore;
let pipeline: InspectionPipeline;
let firewall: Firewall;
let visitor: Visitor;
let server: Server | null;

beforeEach(async () => {
  clock = new FrozenClock(1_700_000_000);
  connection = await NodeSqliteConnection.open(':memory:');
  const db = new Database(connection);
  await new SqlSchema(db).create();

  rules = new SqlRuleRepository(db, clock);
  counters = new SqlCounterStore(db, clock);

  pipeline = new InspectionPipeline([
    new IpRule({ allow: ['127.0.0.1'] }),
    new RuleListRule(rules, clock),
    new UserAgentRule({ deny: ['Ahrefs', 'MJ12bot'] }),
    new FrequencyFilter(counters, clock, { perSecond: 5, perMinute: 60 }),
  ]);

  firewall = new Firewall(pipeline, { temporaryBans: new TemporaryBans(rules, clock, 3600), clock });

  visitor = new VisitorFactory().fromServerParams({
    REMOTE_ADDR: '192.0.2.10',
    HTTP_USER_AGENT: 'Mozilla/5.0',
    REQUEST_METHOD: 'GET',
    REQUEST_URI: '/',
  });
  server = null;
});

afterEach(async () => {
  if (server !== null) {
    server.close();
    await once(server, 'close');
  }

  await connection.close();
});

describe('plain Node setup', () => {
  it('lets a visitor through until a limit trips, then keeps them challenged', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await firewall.inspect(visitor)).isAllowed()).toBe(true);
    }

    const verdict = await firewall.inspect(visitor);

    expect(verdict.action).toBe(Action.Challenge);
    expect(verdict.visibleContext()).toEqual({ retry_after: 3600 });
    expect((await rules.find('192.0.2.10'))?.type).toBe(RuleType.TemporaryDeny);

    // A minute later the filter window is over, but the ban is not.
    clock.advance(60);

    expect((await firewall.inspect(visitor)).action).toBe(Action.Challenge);
  });

  it('lets the visitor back in once they solve the challenge', async () => {
    for (let i = 0; i < 6; i++) {
      await firewall.inspect(visitor);
    }

    await new ResolveChallenge(rules, pipeline).run(visitor, new FakeCaptcha(), { answer: 'human' });

    expect((await firewall.inspect(visitor)).isAllowed()).toBe(true);
  });

  it('denies a listed crawler and never challenges the allowed address', async () => {
    const factory = new VisitorFactory();

    const crawler = factory.fromServerParams({
      REMOTE_ADDR: '192.0.2.11',
      HTTP_USER_AGENT: 'Mozilla/5.0 (compatible; AhrefsBot/7.0)',
    });
    const local = factory.fromServerParams({ REMOTE_ADDR: '127.0.0.1' });

    expect((await firewall.inspect(crawler)).action).toBe(Action.Deny);

    for (let i = 0; i < 10; i++) {
      expect((await firewall.inspect(local)).isAllowed()).toBe(true);
    }
  });

  it('serves the app behind the firewall, challenges a crawler of pages and lets it back in', async () => {
    // The example's server, with the test's pipeline and the fake CAPTCHA.
    server = createServer(
      shieldonHandler(
        {
          firewall,
          // List your load balancer or CDN here, or the client IP is the socket's address.
          visitors: new VisitorFactory({ trustedProxies: ['127.0.0.1'] }),
          captcha: new FakeCaptcha(),
          resolve: new ResolveChallenge(rules, pipeline),
          // Where the challenge form's rate limit is counted, shared by every process.
          counters,
          clock,
        },
        (_req: IncomingMessage, res: ServerResponse) => {
          res.end('Hello');
        },
      ),
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const headers = { 'x-forwarded-for': '192.0.2.10' };
    const statuses: number[] = [];

    for (let i = 0; i < 6; i++) {
      statuses.push((await fetch(`${base}/`, { headers })).status);
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 403]);

    const passed = await fetch(`${base}/shieldon/challenge`, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'answer=human&return=%2F',
    });

    expect(passed.status).toBe(303);
    // The challenge form's rate limit counts in the shared SQL store.
    expect(await counters.get('shieldon:challenge:60:28333333:192.0.2.10')).toBe(1);
    expect(await (await fetch(`${base}/`, { headers })).text()).toBe('Hello');
  });
});
