import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { EdgeBlocklist } from '../../src/contracts/edge-blocklist.js';
import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { AwsWafIpSets } from '../../src/edge/aws-waf-ip-sets.js';
import { AzureWafPolicy } from '../../src/edge/azure-waf-policy.js';
import { CloudflareIpList } from '../../src/edge/cloudflare-ip-list.js';
import { EdgeEntry } from '../../src/edge/edge-entry.js';
import { EdgeProviders, type EdgeProviderSettings } from '../../src/edge/edge-providers.js';
import { GoogleAddressGroups } from '../../src/edge/google-address-groups.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { FakeAwsWaf } from '../fakes/fake-aws-waf.js';
import { FakeAzure } from '../fakes/fake-azure.js';
import { FakeCloudflare } from '../fakes/fake-cloudflare.js';
import { FakeGoogleCloud } from '../fakes/fake-google-cloud.js';

type Reported = [string | null, string, string];

async function reportedFrom(
  http: EdgeHttp,
  settings: EdgeProviderSettings,
): Promise<[Map<string, EdgeBlocklist>, Reported[]]> {
  const reported: Reported[] = [];
  const edges = await EdgeProviders.fromSettings(http, settings, (error, name) => {
    reported.push([error instanceof InvalidEdgeSettingError ? error.key : null, name, error.message]);
  });

  return [edges, reported];
}

function edge(edges: Map<string, EdgeBlocklist>, name: string): EdgeBlocklist {
  const found = edges.get(name);

  if (found === undefined) {
    throw new Error(`No ${name} edge.`);
  }

  return found;
}

const AZURE = {
  azure_tenant_id: FakeAzure.TENANT,
  azure_client_id: FakeAzure.CLIENT,
  azure_client_secret: FakeAzure.SECRET,
  azure_subscription_id: FakeAzure.SUBSCRIPTION,
} as const;

describe('EdgeProviders', () => {
  it('builds Cloudflare from its three settings', async () => {
    const edges = await EdgeProviders.fromSettings(new FakeCloudflare(), {
      cloudflare_api_token: ` ${FakeCloudflare.TOKEN} `,
      cloudflare_account_id: FakeCloudflare.ACCOUNT,
      cloudflare_list_id: FakeCloudflare.LIST,
      slack_webhook_url: 'ignored',
    });

    expect([...edges.keys()]).toEqual(['cloudflare']);
    expect(edge(edges, 'cloudflare')).toBeInstanceOf(CloudflareIpList);
    expect((await edge(edges, 'cloudflare').read()).count()).toBe(0);
  });

  it('leaves out a provider without settings, quietly', async () => {
    const [edges, reported] = await reportedFrom(new FakeCloudflare(), {
      cloudflare_api_token: '',
      cloudflare_list_id: null,
      cloudflare_account_id: 42,
    });

    expect(edges.size).toBe(0);
    expect(reported).toEqual([]);
  });

  it.each<[string, EdgeProviderSettings, string]>([
    [
      'no list',
      { cloudflare_api_token: FakeCloudflare.TOKEN, cloudflare_account_id: FakeCloudflare.ACCOUNT },
      'cloudflare_list_id',
    ],
    [
      'no token',
      { cloudflare_account_id: FakeCloudflare.ACCOUNT, cloudflare_list_id: FakeCloudflare.LIST },
      'cloudflare_api_token',
    ],
    [
      'bad account',
      {
        cloudflare_api_token: FakeCloudflare.TOKEN,
        cloudflare_account_id: 'acme',
        cloudflare_list_id: FakeCloudflare.LIST,
      },
      'cloudflare_account_id',
    ],
  ])(
    'leaves out and reports a provider whose settings are incomplete or malformed (%s)',
    async (_name, settings, key) => {
      const [edges, reported] = await reportedFrom(new FakeCloudflare(), settings);

      expect(edges.size).toBe(0);
      expect(reported).toHaveLength(1);
      expect(reported[0]?.[0]).toBe(key);
      expect(reported[0]?.[1]).toBe('cloudflare');
      expect(reported[0]?.[2]).not.toContain(FakeCloudflare.TOKEN);
    },
  );

  it('builds providers of your own, keeping the ones that work', async () => {
    let written = '';
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
      written += String(chunk);

      return true;
    });
    let edges: Map<string, EdgeBlocklist>;

    try {
      edges = await EdgeProviders.build({
        broken: () => {
          throw new InvalidEdgeSettingError('The broken edge needs a key.', 'broken_key');
        },
        cloudflare: () =>
          new CloudflareIpList(new FakeCloudflare(), FakeCloudflare.ACCOUNT, FakeCloudflare.LIST, FakeCloudflare.TOKEN),
        rejecting: () => Promise.reject(new InvalidEdgeSettingError('The rejecting edge needs a key.')),
        odd: () => {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- a factory may throw anything
          throw 'secret text';
        },
      });
    } finally {
      spy.mockRestore();
    }

    expect([...edges.keys()]).toEqual(['cloudflare']);
    expect(written).toContain('Shieldon could not set up the edge provider "broken": The broken edge needs a key.');
    expect(written).toContain(
      'Shieldon could not set up the edge provider "rejecting": The rejecting edge needs a key.',
    );
    expect(written).toContain('Shieldon could not set up the edge provider "odd": RuntimeError');
    expect(written).not.toContain('secret text');
    expect(
      (
        await EdgeProviders.build(
          new Map([
            [
              'cloudflare',
              () =>
                new CloudflareIpList(
                  new FakeCloudflare(),
                  FakeCloudflare.ACCOUNT,
                  FakeCloudflare.LIST,
                  FakeCloudflare.TOKEN,
                ),
            ],
          ]),
        )
      ).size,
    ).toBe(1);
  });

  it('builds AWS WAF from its settings', async () => {
    const api = new FakeAwsWaf('CLOUDFRONT');

    const edges = await EdgeProviders.fromSettings(api, {
      aws_access_key_id: FakeAwsWaf.KEY,
      aws_secret_access_key: FakeAwsWaf.SECRET,
      aws_region: 'us-east-1',
      aws_scope: 'cloudfront',
      aws_ipv4_set_name: 'shieldon-v4',
      aws_ipv4_set_id: FakeAwsWaf.V4_ID,
      aws_ipv6_set_name: ' ',
    });

    expect([...edges.keys()]).toEqual(['aws']);
    expect(edge(edges, 'aws')).toBeInstanceOf(AwsWafIpSets);
    expect((await edge(edges, 'aws').read()).count()).toBe(0);
    expect(edge(edges, 'aws').normalize(new EdgeEntry('2001:db8::1'))).toBeNull();

    const regional = await EdgeProviders.fromSettings(new FakeAwsWaf(), {
      aws_access_key_id: FakeAwsWaf.KEY,
      aws_secret_access_key: FakeAwsWaf.SECRET,
      aws_session_token: 'session-token',
      aws_region: 'us-east-1',
      aws_ipv6_set_name: 'shieldon-v6',
      aws_ipv6_set_id: FakeAwsWaf.V6_ID,
    });

    expect((await edge(regional, 'aws').read()).count()).toBe(0);
  });

  it('builds Google Cloud Armor from a JSON key or the path of one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gsa'));
    const file = join(dir, 'key.json');
    writeFileSync(file, FakeGoogleCloud.serviceAccountKey());
    let fromJson: Map<string, EdgeBlocklist>;
    let fromFile: Map<string, EdgeBlocklist>;

    try {
      fromJson = await EdgeProviders.fromSettings(new FakeGoogleCloud(), {
        google_credentials: FakeGoogleCloud.serviceAccountKey(),
        google_ipv4_group: 'shieldon-v4',
      });
      fromFile = await EdgeProviders.fromSettings(new FakeGoogleCloud(), {
        google_credentials: file,
        google_ipv6_group: 'shieldon-v6',
        google_project_id: 'acme-prod',
        google_location: 'global',
      });
    } finally {
      rmSync(dir, { recursive: true });
    }

    expect(edge(fromJson, 'google')).toBeInstanceOf(GoogleAddressGroups);
    expect((await edge(fromJson, 'google').read()).count()).toBe(0);
    expect((await edge(fromFile, 'google').read()).count()).toBe(0);
  });

  it('refuses a key file that is not UTF-8, as json_decode() does', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gsa'));
    const file = join(dir, 'key.json');
    // Bad bytes in a field the key does not need: a lenient decode would read them as U+FFFD and accept the key.
    const key = JSON.parse(FakeGoogleCloud.serviceAccountKey()) as Record<string, unknown>;
    const json = Buffer.from(JSON.stringify({ ...key, note: '##' }));
    json.set([0xff, 0xfe], json.indexOf('##'));
    writeFileSync(file, json);

    try {
      const [edges, reported] = await reportedFrom(new FakeGoogleCloud(), {
        google_credentials: file,
        google_ipv4_group: 'shieldon-v4',
      });

      expect(edges.size).toBe(0);
      expect(reported).toEqual([
        ['google_credentials', 'google', "The Google credentials must be a service account's JSON key."],
      ]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('builds Azure WAF from its settings', async () => {
    const settings = { ...AZURE, azure_resource_group: 'rg-web' };

    const frontDoor = await EdgeProviders.fromSettings(new FakeAzure(), {
      ...settings,
      azure_policy_name: 'ShieldonPolicy',
      azure_ipv6: true,
      azure_match_variable: 'RemoteAddr',
      azure_max_rules: 20,
    });
    const gateway = await EdgeProviders.fromSettings(new FakeAzure(false), {
      ...settings,
      azure_policy_name: 'shieldon-policy',
      azure_policy_type: 'Application_Gateway',
      azure_rule_prefix: 'Bans',
      azure_first_priority: '50',
      azure_max_rules: '5',
      azure_values_per_rule: 600,
    });

    expect(edge(frontDoor, 'azure')).toBeInstanceOf(AzureWafPolicy);
    expect((await edge(frontDoor, 'azure').read()).count()).toBe(0);
    expect(edge(frontDoor, 'azure').normalize(new EdgeEntry('2001:db8::1'))).not.toBeNull();
    expect(edge(frontDoor, 'azure').batchSize()).toBe(12_000);
    expect((await edge(gateway, 'azure').read()).count()).toBe(0);
    expect(edge(gateway, 'azure').batchSize()).toBe(3000);
  });

  it.each<[string, EdgeProviderSettings, string, string]>([
    [
      'aws without secret',
      { aws_access_key_id: FakeAwsWaf.KEY, aws_region: 'us-east-1' },
      'aws',
      'aws_secret_access_key',
    ],
    [
      'aws bad scope',
      {
        aws_access_key_id: FakeAwsWaf.KEY,
        aws_secret_access_key: FakeAwsWaf.SECRET,
        aws_region: 'us-east-1',
        aws_scope: 'global',
      },
      'aws',
      'aws_scope',
    ],
    [
      'aws without set',
      { aws_access_key_id: FakeAwsWaf.KEY, aws_secret_access_key: FakeAwsWaf.SECRET, aws_region: 'us-east-1' },
      'aws',
      'aws_ipv4_set_name',
    ],
    ['google without key', { google_ipv4_group: 'shieldon-v4' }, 'google', 'google_credentials'],
    [
      'google missing file',
      { google_credentials: '/nonexistent/key.json', google_ipv4_group: 'shieldon-v4' },
      'google',
      'google_credentials',
    ],
    [
      'google key path a directory',
      { google_credentials: tmpdir(), google_ipv4_group: 'shieldon-v4' },
      'google',
      'google_credentials',
    ],
    [
      'azure without secret',
      { azure_tenant_id: FakeAzure.TENANT, azure_client_id: FakeAzure.CLIENT },
      'azure',
      'azure_client_secret',
    ],
    [
      'azure bad type',
      { ...AZURE, azure_resource_group: 'rg', azure_policy_name: 'p', azure_policy_type: 'cdn' },
      'azure',
      'azure_policy_type',
    ],
    [
      'azure bad variable',
      { ...AZURE, azure_resource_group: 'rg', azure_policy_name: 'p', azure_match_variable: 'XFF' },
      'azure',
      'azure_match_variable',
    ],
    [
      'azure bad number',
      { ...AZURE, azure_resource_group: 'rg', azure_policy_name: 'p', azure_max_rules: 'ten' },
      'azure',
      'azure_max_rules',
    ],
  ])(
    'leaves out and reports a cloud provider whose settings are incomplete or malformed (%s)',
    async (_label, settings, name, key) => {
      const [edges, reported] = await reportedFrom(new FakeCloudflare(), settings);

      expect(edges.size).toBe(0);
      expect(reported).toHaveLength(1);
      expect(reported[0]?.[0]).toBe(key);
      expect(reported[0]?.[1]).toBe(name);

      for (const secret of [FakeAwsWaf.SECRET, FakeAzure.SECRET, 'PRIVATE KEY']) {
        expect(reported[0]?.[2]).not.toContain(secret);
      }
    },
  );

  it.skipIf(process.platform === 'win32')(
    'refuses a key path that is a FIFO or a device at once, without reading it',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'gsa'));
      const fifo = join(dir, 'key.fifo');
      execFileSync('mkfifo', [fifo]);

      try {
        for (const path of [fifo, '/dev/zero']) {
          const [edges, reported] = await reportedFrom(new FakeGoogleCloud(), {
            google_credentials: path,
            google_ipv4_group: 'shieldon-v4',
          });

          expect(edges.size).toBe(0);
          expect(reported).toEqual([
            [
              'google_credentials',
              'google',
              "google_credentials must be a service account's JSON key or the path of a readable file holding it.",
            ],
          ]);
        }
      } finally {
        rmSync(dir, { recursive: true });
      }
    },
    5000,
  );
});
