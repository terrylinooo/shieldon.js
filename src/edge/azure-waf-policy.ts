import { SystemClock } from '../clock/system-clock.js';
import type { Clock } from '../contracts/clock.js';
import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import { AzureMatchVariable } from '../enums/azure-match-variable.js';
import { AzureWafPolicyType } from '../enums/azure-waf-policy-type.js';
import { IpFamily } from '../enums/ip-family.js';
import { rawUrlEncode, trim } from '../support/php.js';
import type { AzureClientCredentials } from './azure-client-credentials.js';
import { EdgeEntry } from './edge-entry.js';
import { EdgeJson } from './edge-json.js';
import type { EdgeResponse } from './edge-response.js';
import { EdgeSet } from './edge-set.js';
import { EdgeSyncFailedError } from './edge-sync-failed.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';
import { assertInts, sleepPause, type EdgePause } from './pause.js';

/** The settings of an AzureWafPolicy. */
export interface AzureWafPolicyOptions {
  /** Front Door (the default) or Application Gateway. */
  type?: AzureWafPolicyType;
  /** The names of Shieldon's rules, before their number: letters and digits, starting with a letter; "ShieldonBans" by default. */
  rulePrefix?: string;
  /** The priority of the first of Shieldon's rules, 90 by default; the next `maxRules` - 1 are reserved for the others. */
  firstPriority?: number;
  /** The most rules Shieldon keeps, 1 to 100; 10 by default. */
  maxRules?: number;
  /** Ranges per rule: 600 on Front Door and 540 on Application Gateway by default, at most 600. */
  valuesPerRule?: number | null;
  /** The address a Front Door rule compares (SocketAddr by default); Application Gateway rules compare RemoteAddr. */
  matchVariable?: AzureMatchVariable;
  /** Push IPv6 bans too (Front Door only); off by default, since the Front Door reference does not say whether IPMatch takes them. */
  ipv6?: boolean;
  clock?: Clock;
  /** The wait between two reads of a policy still being updated, and before a write is tried again; 1000 ms by default. */
  pollMillis?: number;
  /** Reads before the update is reported as still running; 120 by default. */
  maxPolls?: number;
  /** Waits the given milliseconds; a timer by default. */
  pause?: EdgePause;
}

/** A JSON object as Azure sent it: kept as is, so what is written back keeps "{}" where Azure sent one. */
type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An own property of a JSON object, or null (PHP `property_exists()`, a missing one and JSON null alike). */
function prop(object: unknown, name: string): unknown {
  return isObject(object) && Object.hasOwn(object, name) ? object[name] : null;
}

/**
 * The answer's JSON object, or null. Read through json(), so a body that
 * is not UTF-8 holds none, as json_decode() refuses it.
 */
function decode(response: EdgeResponse): JsonObject | null {
  const decoded: unknown = response.json();

  return isObject(decoded) ? decoded : null;
}

/**
 * Custom rules of an Azure WAF policy, on Front Door or on Application
 * Gateway, that block the banned addresses with an IPMatch condition,
 * through Azure Resource Manager:
 *
 * - Front Door: Microsoft.Network/FrontDoorWebApplicationFirewallPolicies,
 *   whose PUT may answer 202 and finish later.
 * - Application Gateway: Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies.
 *
 * A policy is read and written whole. The driver owns the custom rules
 * named "{rulePrefix}1", "{rulePrefix}2", ... with the priorities from
 * `firstPriority` up, and leaves every other rule and setting as it reads
 * them. One rule holds at most `valuesPerRule` ranges, so the entries are
 * split across as many rules as they need, up to `maxRules`.
 *
 * Limits: 100 custom rules per policy on both; 600 IP ranges per custom
 * rule on Front Door; 540 IP ranges per match condition on Application
 * Gateway, 600 with CRS 3.2 or DRS. Priorities are unique in a policy,
 * from 1 to 100 on Application Gateway, whose IPMatch takes IPv4 only.
 *
 * apply() reads the policy again, applies the batch to the rules as they
 * are then, and writes it with the etag it read, in the body and in
 * If-Match. When Azure refuses a write as a conflict (HTTP 409 or 412)
 * the driver reads and tries again, up to MAX_ATTEMPTS, and when it does
 * not check, the last write wins and the next run converges.
 *
 * Signs in with an Entra ID app's client secret (AzureClientCredentials);
 * the app needs read and write on the one policy.
 */
export class AzureWafPolicy implements EdgeBlocklist {
  static readonly PROVIDER = 'Azure WAF';

  static readonly ARM = 'https://management.azure.com';

  static readonly FRONT_DOOR_API = '2024-02-01';

  static readonly APPLICATION_GATEWAY_API = '2024-05-01';

  /** Custom rules a policy holds at most. */
  static readonly MAX_RULES = 100;

  /** IP ranges one rule holds at most (Front Door; Application Gateway with CRS 3.2 or DRS). */
  static readonly MAX_VALUES = 600;

  /** IP ranges one Application Gateway match condition holds with CRS 3.1 or older, the default there. */
  static readonly APPLICATION_GATEWAY_VALUES = 540;

  /** Writes of one batch, the first included. */
  static readonly MAX_ATTEMPTS = 3;

  readonly valuesPerRule: number;

  private readonly type: AzureWafPolicyType;

  private readonly rulePrefix: string;

  private readonly firstPriority: number;

  private readonly maxRules: number;

  private readonly matchVariable: AzureMatchVariable;

  private readonly ipv6: boolean;

  private readonly clock: Clock;

  private readonly pollMillis: number;

  private readonly maxPolls: number;

  private readonly pause: EdgePause;

  /**
   * @throws {InvalidEdgeSettingError} when an id, a name or a number is malformed.
   * @throws {TypeError} when a number is not an integer.
   */
  constructor(
    private readonly http: EdgeHttp,
    private readonly credentials: AzureClientCredentials,
    private readonly subscriptionId: string,
    private readonly resourceGroup: string,
    private readonly policyName: string,
    options: AzureWafPolicyOptions = {},
  ) {
    const {
      rulePrefix = 'ShieldonBans',
      firstPriority = 90,
      maxRules = 10,
      pollMillis = 1000,
      maxPolls = 120,
    } = options;
    const type = options.type ?? AzureWafPolicyType.FrontDoor;
    assertInts({ firstPriority, maxRules, pollMillis, maxPolls });

    if (!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(subscriptionId)) {
      throw new InvalidEdgeSettingError('The Azure subscription id must be a GUID.', 'azure_subscription_id');
    }

    if (!/^[-\p{L}\p{N}_.()]{0,89}[-\p{L}\p{N}_()]$/u.test(resourceGroup)) {
      throw new InvalidEdgeSettingError(
        'The Azure resource group must be 1 to 90 letters, digits, periods, underscores, hyphens and parentheses, not ending in a period.',
        'azure_resource_group',
      );
    }

    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(policyName)) {
      throw new InvalidEdgeSettingError(
        'The Azure WAF policy name must be 1 to 128 letters, digits, periods, underscores and hyphens.',
        'azure_policy_name',
      );
    }

    if (!/^[A-Za-z][A-Za-z0-9]{0,99}$/.test(rulePrefix)) {
      throw new InvalidEdgeSettingError(
        'The Azure rule prefix must be letters and digits, starting with a letter, at most 100.',
        'azure_rule_prefix',
      );
    }

    if (maxRules < 1 || maxRules > AzureWafPolicy.MAX_RULES) {
      throw new InvalidEdgeSettingError('The Azure WAF rules Shieldon keeps must be 1 to 100.', 'azure_max_rules');
    }

    const isGateway = type === AzureWafPolicyType.ApplicationGateway;

    if (firstPriority < (isGateway ? 1 : 0) || (isGateway && firstPriority + maxRules - 1 > 100)) {
      throw new InvalidEdgeSettingError(
        'The Azure rule priorities must be at least 0, and from 1 to 100 on Application Gateway, all of them.',
        'azure_first_priority',
      );
    }

    const valuesPerRule =
      options.valuesPerRule ?? (isGateway ? AzureWafPolicy.APPLICATION_GATEWAY_VALUES : AzureWafPolicy.MAX_VALUES);
    assertInts({ valuesPerRule });

    if (valuesPerRule < 1 || valuesPerRule > AzureWafPolicy.MAX_VALUES || pollMillis < 0 || maxPolls < 1) {
      throw new InvalidEdgeSettingError(
        'The Azure ranges per rule must be 1 to 600, the poll interval at least 0 and the polls at least 1.',
        'azure_values_per_rule',
      );
    }

    this.valuesPerRule = valuesPerRule;
    this.type = type;
    this.rulePrefix = rulePrefix;
    this.firstPriority = firstPriority;
    this.maxRules = maxRules;
    this.matchVariable = options.matchVariable ?? AzureMatchVariable.SocketAddr;
    this.ipv6 = options.ipv6 ?? false;
    this.clock = options.clock ?? new SystemClock();
    this.pollMillis = pollMillis;
    this.maxPolls = maxPolls;
    this.pause = options.pause ?? sleepPause;
    Object.freeze(this);
  }

  provider(): string {
    return AzureWafPolicy.PROVIDER;
  }

  /** The policy is written whole, so one batch may be as large as the rules hold. */
  batchSize(): number {
    return this.capacity();
  }

  normalize(entry: EdgeEntry): EdgeEntry | null {
    if (entry.family === IpFamily.V4) {
      return entry;
    }

    return this.ipv6 && this.type === AzureWafPolicyType.FrontDoor ? entry : null;
  }

  async read(): Promise<EdgeSet> {
    const [policy, etag] = await this.get();
    const [held, repeated] = this.held(policy);

    return new EdgeSet(held.values(), { versions: { policy: etag }, duplicates: repeated });
  }

  async apply(current: EdgeSet, add: readonly EdgeEntry[], remove: readonly EdgeEntry[]): Promise<EdgeSet> {
    for (let attempt = 1; ; attempt++) {
      const [policy, etag] = await this.get();
      const [held] = this.held(policy);

      for (const entry of remove) {
        held.delete(entry.cidr);
      }

      for (const entry of add) {
        held.set(entry.cidr, entry);
      }

      if (held.size > this.capacity()) {
        throw EdgeSyncFailedError.tooMany(
          AzureWafPolicy.PROVIDER,
          held.size,
          this.capacity(),
          'raise azure_max_rules (a policy holds 100 custom rules) or lower max_entries.',
        );
      }

      this.setRules(policy, [...this.others(policy), ...this.build([...held.values()])]);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };

      if (etag !== '') {
        headers['If-Match'] = etag;
      }

      const response = await this.send('PUT', headers, EdgeJson.encode(policy));

      if (response.isSuccessful()) {
        return current.with(add, remove, { policy: await this.settle(response) });
      }

      if (attempt < AzureWafPolicy.MAX_ATTEMPTS && [409, 412].includes(response.status)) {
        await this.pause(this.pollMillis);
        continue;
      }

      throw AzureWafPolicy.refused(response);
    }
  }

  /** The most entries the rules hold. */
  capacity(): number {
    return this.maxRules * this.valuesPerRule;
  }

  /**
   * The etag of the policy once the write is done: at once for a 200 or
   * 201 that says so, after polling the policy for a 202 or an update
   * still in progress.
   *
   * @throws {EdgeSyncFailedError} when the update failed or is still running after the last poll.
   */
  private async settle(response: EdgeResponse): Promise<string> {
    let policy = decode(response);
    let pending = response.status === 202 || policy === null;

    for (let poll = 0; ; poll++) {
      const state = prop(prop(policy, 'properties'), 'provisioningState');

      if (state === 'Failed' || state === 'Canceled') {
        throw EdgeSyncFailedError.operationFailed(AzureWafPolicy.PROVIDER, `the policy update ended ${state}`);
      }

      if (!pending && (state === null || state === 'Succeeded')) {
        const etag = prop(policy, 'etag');

        return typeof etag === 'string' ? etag : '';
      }

      if (poll >= this.maxPolls) {
        throw EdgeSyncFailedError.stillPending(
          AzureWafPolicy.PROVIDER,
          Math.trunc((this.pollMillis * this.maxPolls) / 1000),
        );
      }

      await this.pause(this.pollMillis);
      [policy] = await this.get();
      pending = false;
    }
  }

  /** The policy as Azure holds it, and its etag ('' without one). */
  private async get(): Promise<[JsonObject, string]> {
    const response = await this.send('GET', { Accept: 'application/json' });
    const policy = decode(response);

    if (!response.isSuccessful()) {
      throw AzureWafPolicy.refused(response);
    }

    if (policy === null || !isObject(prop(policy, 'properties'))) {
      throw EdgeSyncFailedError.unexpected(AzureWafPolicy.PROVIDER, 'a policy without properties');
    }

    const etag = prop(policy, 'etag') ?? response.header('etag');

    return [policy, typeof etag === 'string' ? etag : ''];
  }

  /**
   * The entries Shieldon's rules hold, keyed by CIDR, and the values that
   * repeat one.
   *
   * @throws {EdgeSyncFailedError} when a value cannot be read.
   */
  private held(policy: JsonObject): [Map<string, EdgeEntry>, string[]] {
    const held = new Map<string, EdgeEntry>();
    const repeated: string[] = [];
    const valuesKey = this.type === AzureWafPolicyType.FrontDoor ? 'matchValue' : 'matchValues';

    for (const rule of this.rules(policy)) {
      if (!this.isOurs(rule)) {
        continue;
      }

      const conditions = prop(rule, 'matchConditions');

      for (const condition of Array.isArray(conditions) ? (conditions as unknown[]) : []) {
        const values = prop(condition, valuesKey);

        if (prop(condition, 'operator') !== 'IPMatch' || !Array.isArray(values)) {
          continue;
        }

        for (const value of values as unknown[]) {
          let entry: EdgeEntry;

          try {
            entry = new EdgeEntry(typeof value === 'string' ? value : '');
          } catch {
            throw EdgeSyncFailedError.unexpected(
              AzureWafPolicy.PROVIDER,
              "a value of Shieldon's rules that is not an IP address",
            );
          }

          if (held.has(entry.cidr)) {
            repeated.push(value as string);
            continue;
          }

          held.set(entry.cidr, entry);
        }
      }
    }

    return [held, repeated];
  }

  /**
   * The policy's custom rules that are not Shieldon's, as they are.
   *
   * @throws {EdgeSyncFailedError} when one of them holds a priority reserved for Shieldon's rules.
   */
  private others(policy: JsonObject): unknown[] {
    const others: unknown[] = [];
    const last = this.firstPriority + this.maxRules - 1;

    for (const rule of this.rules(policy)) {
      if (this.isOurs(rule)) {
        continue;
      }

      const priority = prop(rule, 'priority');

      if (
        typeof priority === 'number' &&
        Number.isInteger(priority) &&
        priority >= this.firstPriority &&
        priority <= last
      ) {
        const name = prop(rule, 'name');

        throw EdgeSyncFailedError.unexpected(
          AzureWafPolicy.PROVIDER,
          `the custom rule "${typeof name === 'string' ? name.slice(0, 128) : ''}" has priority ${String(
            priority,
          )}, which is kept for Shieldon's rules (${String(this.firstPriority)} to ${String(
            last,
          )}); move it or change azure_first_priority`,
        );
      }

      others.push(rule);
    }

    return others;
  }

  /** Shieldon's rules for `entries`, `valuesPerRule` each. */
  private build(entries: readonly EdgeEntry[]): JsonObject[] {
    const rules: JsonObject[] = [];

    for (let i = 0; i * this.valuesPerRule < entries.length; i++) {
      const values = entries
        .slice(i * this.valuesPerRule, (i + 1) * this.valuesPerRule)
        .map((entry) => entry.notation());
      const name = `${this.rulePrefix}${String(i + 1)}`;
      const priority = this.firstPriority + i;

      rules.push(
        this.type === AzureWafPolicyType.FrontDoor
          ? {
              name,
              priority,
              enabledState: 'Enabled',
              ruleType: 'MatchRule',
              matchConditions: [
                { matchVariable: this.matchVariable, operator: 'IPMatch', negateCondition: false, matchValue: values },
              ],
              action: 'Block',
            }
          : {
              name,
              priority,
              state: 'Enabled',
              ruleType: 'MatchRule',
              matchConditions: [
                { matchVariables: [{ variableName: 'RemoteAddr' }], operator: 'IPMatch', matchValues: values },
              ],
              action: 'Block',
            },
      );
    }

    return rules;
  }

  private isOurs(rule: unknown): boolean {
    const name = prop(rule, 'name');

    return typeof name === 'string' && new RegExp(`^${this.rulePrefix}[1-9][0-9]{0,2}$`).test(name);
  }

  /** The custom rules: properties.customRules.rules on Front Door, properties.customRules on Application Gateway. */
  private rules(policy: JsonObject): unknown[] {
    let rules = prop(prop(policy, 'properties'), 'customRules');

    if (this.type === AzureWafPolicyType.FrontDoor) {
      rules = prop(rules, 'rules');
    }

    return Array.isArray(rules) ? (rules as unknown[]) : [];
  }

  /** @param policy As get() returned it, with its properties. */
  private setRules(policy: JsonObject, rules: readonly unknown[]): void {
    const properties = policy['properties'] as JsonObject;

    if (this.type === AzureWafPolicyType.ApplicationGateway) {
      properties['customRules'] = rules;

      return;
    }

    let list = prop(properties, 'customRules');

    if (!isObject(list)) {
      list = {};
      properties['customRules'] = list;
    }

    (list as JsonObject)['rules'] = rules;
  }

  /**
   * Send one request for the policy, signed in.
   *
   * @throws {EdgeSyncFailedError} when Azure cannot be reached or refuses the sign-in.
   */
  private async send(method: string, headers: Record<string, string>, body = ''): Promise<EdgeResponse> {
    headers['Authorization'] = `Bearer ${await this.credentials.accessToken(this.http, this.clock)}`;
    const [kind, version] =
      this.type === AzureWafPolicyType.FrontDoor
        ? ['FrontDoorWebApplicationFirewallPolicies', AzureWafPolicy.FRONT_DOOR_API]
        : ['ApplicationGatewayWebApplicationFirewallPolicies', AzureWafPolicy.APPLICATION_GATEWAY_API];
    const url = `${AzureWafPolicy.ARM}/subscriptions/${this.subscriptionId}/resourceGroups/${rawUrlEncode(
      this.resourceGroup,
    )}/providers/Microsoft.Network/${kind}/${this.policyName}?api-version=${version}`;

    return this.http.send(AzureWafPolicy.PROVIDER, method, url, headers, body);
  }

  /** Azure's error: {"error": {"code", "message"}}, or {"code", "message"} on Front Door. */
  private static refused(response: EdgeResponse): EdgeSyncFailedError {
    const json = response.json();
    const nested = EdgeJson.dig(json, 'error');
    const error = typeof nested === 'object' && nested !== null ? nested : json;
    const code = EdgeJson.dig(error, 'code');
    const message = EdgeJson.dig(error, 'message');
    const detail = trim(
      (typeof code === 'string' ? code : '') + (typeof message === 'string' ? `: ${message}` : ''),
      ': ',
    );

    return EdgeSyncFailedError.refused(AzureWafPolicy.PROVIDER, response.status, detail);
  }
}
