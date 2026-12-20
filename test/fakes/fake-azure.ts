import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import type { EdgeRequest } from './scripted-edge-http.js';

/** A JSON object of the policy. */
type Json = Record<string, unknown>;

/** A custom rule as Azure holds it. */
export interface AzureRule {
  name: string;
  priority: number;
  matchConditions: Json[];
  [key: string]: unknown;
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Entra ID's token endpoint for client credentials and one Azure WAF
 * policy behind Azure Resource Manager, in memory, shaped as the
 * references show them (PHP FakeAzure).
 *
 * A PUT whose If-Match is not the policy's etag is refused with 412. On
 * Front Door with `accepted`, a PUT answers 202 and the policy reads as
 * "Updating" `updatingReads` times. `beforePut` stands for another
 * client's change.
 */
export class FakeAzure implements EdgeHttp {
  static readonly TENANT = '72f988bf-86f1-41af-91ab-2d7cd011db47';

  static readonly CLIENT = '00001111-aaaa-2222-bbbb-3333cccc4444';

  static readonly SECRET = 'A1bC2dE3fH4iJ5kL6mN7oP8qR9sT0u~secret';

  static readonly SUBSCRIPTION = '00000000-1111-2222-3333-444444444444';

  static readonly TOKEN = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.arm-token';

  policy: Json;

  etags = 1;

  requests: EdgeRequest[] = [];

  accepted = false;

  updatingReads = 0;

  beforePut: ((api: FakeAzure) => void) | null = null;

  signIns = 0;

  constructor(readonly frontDoor = true) {
    this.policy = frontDoor ? FakeAzure.frontDoorPolicy() : FakeAzure.gatewayPolicy();
    this.policy['etag'] = 'W/"1"';
  }

  path(): string {
    return `/subscriptions/${FakeAzure.SUBSCRIPTION}/resourceGroups/rg-web/providers/Microsoft.Network/${
      this.frontDoor
        ? 'FrontDoorWebApplicationFirewallPolicies/ShieldonPolicy'
        : 'ApplicationGatewayWebApplicationFirewallPolicies/shieldon-policy'
    }`;
  }

  /** The policy's properties. */
  properties(): Json {
    return this.policy['properties'] as Json;
  }

  /** The custom rules as Azure holds them. */
  rules(): AzureRule[] {
    const properties = copy(this.properties());
    const customRules = properties['customRules'] as Json | AzureRule[];

    return this.frontDoor ? ((customRules as Json)['rules'] as AzureRule[]) : (customRules as AzureRule[]);
  }

  /** Shieldon's rules: name => [priority, values]. */
  ours(): Record<string, [number, string[]]> {
    const ours: Record<string, [number, string[]]> = {};

    for (const rule of this.rules()) {
      if (rule.name.startsWith('ShieldonBans')) {
        const condition = rule.matchConditions[0] ?? {};
        ours[rule.name] = [rule.priority, condition[this.frontDoor ? 'matchValue' : 'matchValues'] as string[]];
      }
    }

    return ours;
  }

  setRules(rules: readonly unknown[]): void {
    const copied = copy(rules);

    if (this.frontDoor) {
      (this.properties()['customRules'] as Json)['rules'] = copied;
    } else {
      this.properties()['customRules'] = copied;
    }

    this.policy['etag'] = `W/"${String(++this.etags)}"`;
  }

  send(
    _provider: string,
    method: string,
    url: string,
    headers: Readonly<Record<string, string>> = {},
    body = '',
  ): Promise<EdgeResponse> {
    this.requests.push({ method, url, headers, body });

    return Promise.resolve(this.answer(method, url, headers, body));
  }

  private answer(method: string, url: string, headers: Readonly<Record<string, string>>, body: string): EdgeResponse {
    if (url.startsWith('https://login.microsoftonline.com/')) {
      return this.token(url, body);
    }

    if (headers['Authorization'] !== `Bearer ${FakeAzure.TOKEN}`) {
      return FakeAzure.error(401, 'InvalidAuthenticationToken', 'The access token is invalid.');
    }

    const version = this.frontDoor ? '2024-02-01' : '2024-05-01';

    if (url !== `https://management.azure.com${this.path()}?api-version=${version}`) {
      return FakeAzure.error(404, 'ResourceNotFound', 'The Resource was not found.');
    }

    switch (method) {
      case 'GET':
        return this.get();
      case 'PUT':
        return this.put(headers, body);
      default:
        return FakeAzure.error(405, 'MethodNotAllowed', '');
    }
  }

  private token(url: string, body: string): EdgeResponse {
    const form = Object.fromEntries(new URLSearchParams(body));
    const expected = {
      client_id: FakeAzure.CLIENT,
      client_secret: FakeAzure.SECRET,
      scope: 'https://management.azure.com/.default',
      grant_type: 'client_credentials',
    };

    if (
      url !== `https://login.microsoftonline.com/${FakeAzure.TENANT}/oauth2/v2.0/token` ||
      JSON.stringify(form) !== JSON.stringify(expected)
    ) {
      return new EdgeResponse(
        401,
        JSON.stringify({
          error: 'invalid_client',
          error_description: 'AADSTS7000215: Invalid client secret provided.\r\nTrace ID: 0000aaaa',
          error_codes: [7000215],
        }),
      );
    }

    this.signIns++;

    return new EdgeResponse(200, `{"token_type": "Bearer", "expires_in": 3599, "access_token": "${FakeAzure.TOKEN}"}`);
  }

  private get(): EdgeResponse {
    const policy = copy(this.policy);

    if (this.updatingReads > 0) {
      this.updatingReads--;
      (policy['properties'] as Json)['provisioningState'] = 'Updating';
    }

    return new EdgeResponse(200, JSON.stringify(policy), { etag: this.policy['etag'] as string });
  }

  private put(headers: Readonly<Record<string, string>>, body: string): EdgeResponse {
    this.beforePut?.(this);

    if (headers['If-Match'] !== undefined && headers['If-Match'] !== this.policy['etag']) {
      return FakeAzure.error(
        412,
        'PreconditionFailed',
        'The condition specified using HTTP conditional header(s) is not met.',
      );
    }

    const policy = JSON.parse(body) as Json;
    policy['etag'] = `W/"${String(++this.etags)}"`;
    (policy['properties'] as Json)['provisioningState'] = 'Succeeded';
    this.policy = policy;

    if (this.accepted) {
      this.updatingReads = Math.max(1, this.updatingReads);

      return new EdgeResponse(202, JSON.stringify(policy), { location: 'https://management.azure.com/operations/1' });
    }

    return new EdgeResponse(200, JSON.stringify(policy));
  }

  static error(status: number, code: string, message: string): EdgeResponse {
    return new EdgeResponse(status, JSON.stringify({ error: { code, message } }));
  }

  private static frontDoorPolicy(): Json {
    return {
      name: 'ShieldonPolicy',
      id: `/subscriptions/${FakeAzure.SUBSCRIPTION}/resourceGroups/rg-web/providers/Microsoft.Network/FrontDoorWebApplicationFirewallPolicies/ShieldonPolicy`,
      type: 'Microsoft.Network/frontdoorwebapplicationfirewallpolicies',
      location: 'Global',
      tags: {},
      sku: { name: 'Premium_AzureFrontDoor' },
      properties: {
        policySettings: { enabledState: 'Enabled', mode: 'Prevention', requestBodyCheck: 'Enabled' },
        customRules: {
          rules: [
            {
              name: 'AllowOffice',
              priority: 1,
              enabledState: 'Enabled',
              ruleType: 'MatchRule',
              matchConditions: [
                {
                  matchVariable: 'SocketAddr',
                  selector: null,
                  operator: 'IPMatch',
                  negateCondition: false,
                  matchValue: ['198.51.100.0/24'],
                  transforms: [],
                },
              ],
              action: 'Allow',
            },
          ],
        },
        managedRules: {
          managedRuleSets: [
            {
              ruleSetType: 'Microsoft_DefaultRuleSet',
              ruleSetVersion: '2.1',
              ruleSetAction: 'Block',
              exclusions: [],
              ruleGroupOverrides: [],
            },
          ],
        },
        frontendEndpointLinks: [],
        securityPolicyLinks: [],
        resourceState: 'Enabled',
        provisioningState: 'Succeeded',
      },
    };
  }

  private static gatewayPolicy(): Json {
    return {
      name: 'shieldon-policy',
      id: `/subscriptions/${FakeAzure.SUBSCRIPTION}/resourceGroups/rg-web/providers/Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies/shieldon-policy`,
      type: 'Microsoft.Network/applicationgatewaywebapplicationfirewallpolicies',
      location: 'westus',
      properties: {
        customRules: [
          {
            name: 'Rule1',
            priority: 1,
            ruleType: 'MatchRule',
            action: 'Allow',
            state: 'Enabled',
            matchConditions: [
              {
                matchVariables: [{ variableName: 'RemoteAddr', selector: null }],
                operator: 'IPMatch',
                negationConditon: false,
                matchValues: ['198.51.100.0/24'],
                transforms: [],
              },
            ],
          },
        ],
        policySettings: {
          state: 'Enabled',
          mode: 'Prevention',
          requestBodyCheck: true,
          maxRequestBodySizeInKb: 128,
          fileUploadLimitInMb: 100,
        },
        managedRules: { managedRuleSets: [{ ruleSetType: 'OWASP', ruleSetVersion: '3.2' }], exclusions: [] },
        provisioningState: 'Succeeded',
        resourceState: 'Enabled',
      },
    };
  }
}
