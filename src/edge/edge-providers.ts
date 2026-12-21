import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import { AwsWafScope } from '../enums/aws-waf-scope.js';
import { AzureMatchVariable } from '../enums/azure-match-variable.js';
import { AzureWafPolicyType } from '../enums/azure-waf-policy-type.js';
import { RuntimeError } from '../errors.js';
import { entriesOf } from '../support/entries.js';
import { enumTryFrom } from '../support/enum.js';
import { readRegularFile } from '../support/files.js';
import { asciiLower, asciiUpper, jsonText, trim } from '../support/php.js';
import { AwsWafIpSets } from './aws-waf-ip-sets.js';
import { AzureClientCredentials } from './azure-client-credentials.js';
import { AzureWafPolicy } from './azure-waf-policy.js';
import { CloudflareIpList } from './cloudflare-ip-list.js';
import { EdgeLog, type EdgeReport } from './edge-log.js';
import { GoogleAddressGroups } from './google-address-groups.js';
import { GoogleServiceAccount } from './google-service-account.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

/** Builds the driver of one provider; it throws (or rejects) when a setting is malformed. */
export type EdgeBlocklistFactory = () => EdgeBlocklist | Promise<EdgeBlocklist>;

/** Settings as they come from a configuration file or the environment. */
export type EdgeProviderSettings = Readonly<Record<string, unknown>>;

/** The settings each built-in provider reads, in order. */
const GROUPS: Readonly<Record<string, readonly string[]>> = {
  cloudflare: ['cloudflare_api_token', 'cloudflare_account_id', 'cloudflare_list_id'],
  aws: [
    'aws_access_key_id',
    'aws_secret_access_key',
    'aws_session_token',
    'aws_region',
    'aws_scope',
    'aws_ipv4_set_name',
    'aws_ipv4_set_id',
    'aws_ipv6_set_name',
    'aws_ipv6_set_id',
  ],
  google: ['google_credentials', 'google_project_id', 'google_location', 'google_ipv4_group', 'google_ipv6_group'],
  azure: [
    'azure_tenant_id',
    'azure_client_id',
    'azure_client_secret',
    'azure_subscription_id',
    'azure_resource_group',
    'azure_policy_name',
    'azure_policy_type',
    'azure_rule_prefix',
    'azure_first_priority',
    'azure_max_rules',
    'azure_values_per_rule',
    'azure_match_variable',
    'azure_ipv6',
  ],
};

/** The Azure settings that may be given as numbers. */
const NUMBERS = new Set(['azure_first_priority', 'azure_max_rules', 'azure_values_per_rule']);

type Values = Readonly<Record<string, string>>;

/** The setting `key`, '' when it was not given (every key of GROUPS is set). */
function value(s: Values, key: string): string {
  return s[key] ?? '';
}

function optional(text: string): string | null {
  return text === '' ? null : text;
}

/**
 * @throws {InvalidEdgeSettingError} naming the first key missing.
 */
function required(s: Values, keys: readonly string[], message: string): void {
  for (const key of keys) {
    if (value(s, key) === '') {
      throw new InvalidEdgeSettingError(message, key);
    }
  }
}

/**
 * @throws {InvalidEdgeSettingError} when the setting is not a whole number.
 */
function number(s: Values, key: string): number | null {
  const text = value(s, key);

  if (text === '') {
    return null;
  }

  if (!/^\d{1,9}$/.test(text)) {
    throw new InvalidEdgeSettingError(`${key} must be a whole number.`, key);
  }

  return Number(text);
}

/**
 * The built-in edge drivers, from settings as they come from a
 * configuration file or the environment, as AlertChannels does for the
 * alert channels.
 */
export class EdgeProviders {
  /**
   * - "cloudflare_api_token", "cloudflare_account_id" and
   *   "cloudflare_list_id", all three needed: the "cloudflare" provider.
   * - "aws_access_key_id", "aws_secret_access_key", "aws_region", and
   *   "aws_ipv4_set_name" with "aws_ipv4_set_id", "aws_ipv6_set_name"
   *   with "aws_ipv6_set_id" or both pairs; optional "aws_session_token"
   *   and "aws_scope" ("REGIONAL", the default, or "CLOUDFRONT"): the
   *   "aws" provider.
   * - "google_credentials" (a service account's JSON key, or the path of
   *   the file holding it), and "google_ipv4_group", "google_ipv6_group"
   *   or both; optional "google_project_id" (the key's by default) and
   *   "google_location" ("global"): the "google" provider.
   * - "azure_tenant_id", "azure_client_id", "azure_client_secret",
   *   "azure_subscription_id", "azure_resource_group" and
   *   "azure_policy_name"; optional "azure_policy_type" ("front_door",
   *   the default, or "application_gateway"), "azure_rule_prefix",
   *   "azure_first_priority", "azure_max_rules", "azure_values_per_rule",
   *   "azure_match_variable" ("SocketAddr" or "RemoteAddr") and
   *   "azure_ipv6" (true or "1"): the "azure" provider.
   *
   * Values are strings, but for the three Azure numbers (integers too)
   * and azure_ipv6 (true too); anything else counts as missing. A
   * provider whose settings are all empty or missing is left out,
   * quietly; one that is set but malformed or incomplete is left out and
   * reported as build() does. Other keys are ignored.
   */
  static fromSettings(
    http: EdgeHttp,
    settings: EdgeProviderSettings,
    report: EdgeReport | null = null,
  ): Promise<Map<string, EdgeBlocklist>> {
    const factories = new Map<string, EdgeBlocklistFactory>();

    for (const [name, keys] of Object.entries(GROUPS)) {
      const values: Record<string, string> = {};

      for (const key of keys) {
        const given = Object.hasOwn(settings, key) ? settings[key] : null;

        // Strings only, but for the numbers and the switch of Azure.
        values[key] =
          typeof given === 'string'
            ? trim(given)
            : typeof given === 'number' && Number.isSafeInteger(given) && NUMBERS.has(key)
              ? String(given)
              : given === true && key === 'azure_ipv6'
                ? '1'
                : '';
      }

      if (Object.values(values).join('') === '') {
        continue;
      }

      factories.set(name, () => EdgeProviders.make(name, http, values));
    }

    return EdgeProviders.build(factories, report);
  }

  /**
   * The providers whose drivers could be built, leaving out the others:
   * what a factory throws (or rejects with) goes to `report` with the
   * provider's name, or to the process's standard error without it.
   *
   * @param factories Keyed by the provider's name: a Map, or a plain object.
   */
  static async build(
    factories: ReadonlyMap<string, EdgeBlocklistFactory> | Readonly<Record<string, EdgeBlocklistFactory>>,
    report: EdgeReport | null = null,
  ): Promise<Map<string, EdgeBlocklist>> {
    const edges = new Map<string, EdgeBlocklist>();

    for (const [name, factory] of entriesOf(factories)) {
      try {
        edges.set(name, await factory());
      } catch (error) {
        await EdgeLog.report(
          report,
          error instanceof Error ? error : new RuntimeError('A value that is not an Error was thrown.'),
          name,
          `set up the edge provider "${name}"`,
        );
      }
    }

    return edges;
  }

  private static make(name: string, http: EdgeHttp, s: Values): EdgeBlocklist | Promise<EdgeBlocklist> {
    switch (name) {
      case 'cloudflare':
        return EdgeProviders.cloudflare(http, s);
      case 'aws':
        return EdgeProviders.aws(http, s);
      case 'google':
        return EdgeProviders.google(http, s);
      default:
        return EdgeProviders.azure(http, s);
    }
  }

  private static cloudflare(http: EdgeHttp, s: Values): EdgeBlocklist {
    required(
      s,
      ['cloudflare_api_token', 'cloudflare_account_id', 'cloudflare_list_id'],
      'The Cloudflare edge needs cloudflare_api_token, cloudflare_account_id and cloudflare_list_id.',
    );

    return new CloudflareIpList(
      http,
      value(s, 'cloudflare_account_id'),
      value(s, 'cloudflare_list_id'),
      value(s, 'cloudflare_api_token'),
    );
  }

  private static aws(http: EdgeHttp, s: Values): EdgeBlocklist {
    required(
      s,
      ['aws_access_key_id', 'aws_secret_access_key', 'aws_region'],
      'The AWS WAF edge needs aws_access_key_id, aws_secret_access_key, aws_region and an IP set.',
    );
    const scope =
      value(s, 'aws_scope') === '' ? AwsWafScope.Regional : enumTryFrom(AwsWafScope, asciiUpper(value(s, 'aws_scope')));

    if (scope === null) {
      throw new InvalidEdgeSettingError('aws_scope must be REGIONAL or CLOUDFRONT.', 'aws_scope');
    }

    return new AwsWafIpSets(
      http,
      value(s, 'aws_access_key_id'),
      value(s, 'aws_secret_access_key'),
      value(s, 'aws_region'),
      {
        scope,
        ipv4SetName: optional(value(s, 'aws_ipv4_set_name')),
        ipv4SetId: optional(value(s, 'aws_ipv4_set_id')),
        ipv6SetName: optional(value(s, 'aws_ipv6_set_name')),
        ipv6SetId: optional(value(s, 'aws_ipv6_set_id')),
        sessionToken: optional(value(s, 'aws_session_token')),
      },
    );
  }

  /**
   * The text of a key file, or '' when `path` is not a readable regular
   * file (PHP's is_file() && is_readable()). Bytes that are not UTF-8
   * give a lone U+FFFD, which is not JSON: json_decode() refuses them, so
   * GoogleServiceAccount refuses the key, where a lenient decode could
   * read it with U+FFFD in place of the bad bytes.
   */
  private static async readKeyFile(path: string): Promise<string> {
    const bytes = await readRegularFile(path);

    return bytes === null ? '' : (jsonText(bytes) ?? '\uFFFD');
  }

  private static async google(http: EdgeHttp, s: Values): Promise<EdgeBlocklist> {
    required(s, ['google_credentials'], 'The Google Cloud Armor edge needs google_credentials and an address group.');
    let key = value(s, 'google_credentials');

    if (!key.startsWith('{')) {
      key = await EdgeProviders.readKeyFile(key);

      if (key === '') {
        throw new InvalidEdgeSettingError(
          "google_credentials must be a service account's JSON key or the path of a readable file holding it.",
          'google_credentials',
        );
      }
    }

    return new GoogleAddressGroups(http, new GoogleServiceAccount(key), {
      ipv4Group: optional(value(s, 'google_ipv4_group')),
      ipv6Group: optional(value(s, 'google_ipv6_group')),
      projectId: optional(value(s, 'google_project_id')),
      location: value(s, 'google_location') === '' ? 'global' : value(s, 'google_location'),
    });
  }

  private static azure(http: EdgeHttp, s: Values): EdgeBlocklist {
    required(
      s,
      [
        'azure_tenant_id',
        'azure_client_id',
        'azure_client_secret',
        'azure_subscription_id',
        'azure_resource_group',
        'azure_policy_name',
      ],
      'The Azure WAF edge needs azure_tenant_id, azure_client_id, azure_client_secret, azure_subscription_id, azure_resource_group and azure_policy_name.',
    );
    const type =
      value(s, 'azure_policy_type') === ''
        ? AzureWafPolicyType.FrontDoor
        : enumTryFrom(AzureWafPolicyType, asciiLower(value(s, 'azure_policy_type')));

    if (type === null) {
      throw new InvalidEdgeSettingError(
        'azure_policy_type must be front_door or application_gateway.',
        'azure_policy_type',
      );
    }

    const variable =
      value(s, 'azure_match_variable') === ''
        ? AzureMatchVariable.SocketAddr
        : enumTryFrom(AzureMatchVariable, value(s, 'azure_match_variable'));

    if (variable === null) {
      throw new InvalidEdgeSettingError(
        'azure_match_variable must be SocketAddr or RemoteAddr.',
        'azure_match_variable',
      );
    }

    return new AzureWafPolicy(
      http,
      new AzureClientCredentials(
        value(s, 'azure_tenant_id'),
        value(s, 'azure_client_id'),
        value(s, 'azure_client_secret'),
      ),
      value(s, 'azure_subscription_id'),
      value(s, 'azure_resource_group'),
      value(s, 'azure_policy_name'),
      {
        type,
        rulePrefix: value(s, 'azure_rule_prefix') === '' ? 'ShieldonBans' : value(s, 'azure_rule_prefix'),
        firstPriority: number(s, 'azure_first_priority') ?? 90,
        maxRules: number(s, 'azure_max_rules') ?? 10,
        valuesPerRule: number(s, 'azure_values_per_rule'),
        matchVariable: variable,
        ipv6: ['1', 'true', 'yes', 'on'].includes(asciiLower(value(s, 'azure_ipv6'))),
      },
    );
  }
}
