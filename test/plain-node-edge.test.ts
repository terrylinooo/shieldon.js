/*
 * The edge firewall of the setup without a framework, wired the same way
 * as the example PHP's tests/Core/PlainPhpEdgeTest.php runs: FetchEdgeHttp
 * over a fetch that answers as Cloudflare, settings from the environment,
 * and a SQLite rule store.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FrozenClock } from '../src/clock/frozen-clock.js';
import type { HttpClient } from '../src/contracts/http-client.js';
import { DesiredBlocklist } from '../src/edge/desired-blocklist.js';
import { EdgeProviders } from '../src/edge/edge-providers.js';
import { EdgeSafety } from '../src/edge/edge-safety.js';
import { EdgeSync } from '../src/edge/edge-sync.js';
import { FetchEdgeHttp } from '../src/edge/fetch-edge-http.js';
import { Reason } from '../src/enums/reason.js';
import { Rule } from '../src/rules/rule.js';
import { Database } from '../src/storage/sql/database.js';
import { NodeSqliteConnection } from '../src/storage/sql/node-sqlite-connection.js';
import { SqlRuleRepository } from '../src/storage/sql/sql-rule-repository.js';
import { SqlSchema } from '../src/storage/sql/sql-schema.js';
import { FakeCloudflare } from './fakes/fake-cloudflare.js';

const ENV = ['SHIELDON_CLOUDFLARE_API_TOKEN', 'SHIELDON_CLOUDFLARE_ACCOUNT_ID', 'SHIELDON_CLOUDFLARE_LIST_ID'] as const;

let clock: FrozenClock;
let connection: NodeSqliteConnection;
let rules: SqlRuleRepository;
let cloudflare: FakeCloudflare;
let client: HttpClient;

/** "content-type" as "Content-Type", the casing the fake (like PSR-7) keeps. */
function headerName(name: string): string {
  return name.replace(/(^|-)([a-z])/g, (_match, dash: string, letter: string) => dash + letter.toUpperCase());
}

/** The example: one summary line per provider, as the script prints them. */
async function runEdgeExample(
  argv: readonly string[],
  config = { ip_allow: ['127.0.0.1', '5.5.5.5'] },
): Promise<string> {
  const http = new FetchEdgeHttp({ fetch: client, timeout: 10_000 });

  const sync = new EdgeSync(
    new DesiredBlocklist(rules, {
      // Never pushed: your own servers and load balancers, and the list IpRule allows.
      safety: new EdgeSafety({ neverBlock: ['198.51.100.10', '2001:db8::10'], allowed: config.ip_allow }),
      maxEntries: 5000, // the most recent bans first; keep it within your plan's list limit
    }),
    await EdgeProviders.fromSettings(http, {
      cloudflare_api_token: process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] ?? null,
      cloudflare_account_id: process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] ?? null,
      cloudflare_list_id: process.env['SHIELDON_CLOUDFLARE_LIST_ID'] ?? null,
    }),
  );

  let output = '';

  // node shieldon-edge.js --dry-run shows the difference and changes nothing.
  for (const result of (await sync.run(argv.includes('--dry-run'))).values()) {
    output += `${result.summary()}\n`;
  }

  return output;
}

beforeEach(async () => {
  clock = new FrozenClock(1_765_000_000);
  connection = await NodeSqliteConnection.open();
  const db = new Database(connection);
  await new SqlSchema(db).create();
  rules = new SqlRuleRepository(db, clock);

  cloudflare = new FakeCloudflare();
  cloudflare.pendingPolls = 0;
  client = async (url, init) => {
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, name) => {
      headers[headerName(name)] = value;
    });
    const answer = await cloudflare.send(
      'Cloudflare',
      init.method ?? 'GET',
      url,
      headers,
      typeof init.body === 'string' ? init.body : '',
    );

    return new Response(answer.body === '' ? null : answer.body, { status: answer.status, headers: answer.headers });
  };

  process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] = FakeCloudflare.TOKEN;
  process.env['SHIELDON_CLOUDFLARE_ACCOUNT_ID'] = FakeCloudflare.ACCOUNT;
  process.env['SHIELDON_CLOUDFLARE_LIST_ID'] = FakeCloudflare.LIST;
});

afterEach(async () => {
  for (const name of ENV) {
    Reflect.deleteProperty(process.env, name);
  }

  await connection.close();
});

describe('plain Node edge firewall', () => {
  it('pushes the permanent bans to Cloudflare, leaving out the protected ones', async () => {
    const now = clock.now();
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, now));
    await rules.save(Rule.deny('8.8.8.8', Reason.SecondlyLimit, new Date(now.getTime() - 60_000)));
    await rules.save(Rule.deny('198.51.100.10', Reason.ManualBan, now));
    await rules.save(Rule.deny('5.5.5.5', Reason.ManualBan, now));
    await rules.save(Rule.temporaryDeny('9.9.9.9', Reason.SecondlyLimit, now, new Date(now.getTime() + 3600_000)));
    cloudflare.seed(['4.4.4.4']);

    const dry = await runEdgeExample(['shieldon-edge.js', '--dry-run']);

    expect(dry).toBe(
      'cloudflare (Cloudflare): dry run, would add 2 and remove 1, 0 unchanged; left out: 1 reserved, 1 allowed\n',
    );
    expect(cloudflare.ips()).toEqual(['4.4.4.4']);

    const run = await runEdgeExample(['shieldon-edge.js']);

    expect(run).toBe('cloudflare (Cloudflare): 2 added, 1 removed, 0 unchanged; left out: 1 reserved, 1 allowed\n');
    expect(cloudflare.ips()).toEqual(['1.1.1.1', '8.8.8.8']);
  });

  it('reports a failure with the token redacted, and pushes nothing without settings', async () => {
    await rules.save(Rule.deny('1.1.1.1', Reason.ManualBan, clock.now()));
    process.env['SHIELDON_CLOUDFLARE_API_TOKEN'] = 'wrong-token';

    expect(await runEdgeExample(['shieldon-edge.js'])).toBe(
      'cloudflare (Cloudflare): 0 added, 0 removed, 0 unchanged; failed: Cloudflare answered with HTTP 403: 10000 Authentication error\n',
    );

    for (const name of ENV) {
      Reflect.deleteProperty(process.env, name);
    }

    expect(await runEdgeExample(['shieldon-edge.js'])).toBe('');
    expect(cloudflare.requests).toHaveLength(1);
  });
});
