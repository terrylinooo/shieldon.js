import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import type { EdgeRequest } from './scripted-edge-http.js';

/** An IP set as the fake keeps it. */
export interface FakeIpSet {
  Name: string;
  Id: string;
  IPAddressVersion: string;
  Addresses: string[];
  Description?: string;
  LockToken: string;
}

/**
 * The GetIPSet and UpdateIPSet actions of AWS WAF (WAFV2), kept in
 * memory, with requests and answers shaped as the API reference
 * documents them: JSON 1.1 bodies, the action in X-Amz-Target, errors as
 * {"__type", "message"} with HTTP 400 (PHP FakeAwsWaf).
 *
 * UpdateIPSet checks the lock token and, as AWS does, replaces the
 * description too, clearing it when none is sent. `beforeUpdate` runs
 * before each update is judged, to stand for another client's change;
 * `throttle` answers that many updates with ThrottlingException.
 */
export class FakeAwsWaf implements EdgeHttp {
  static readonly KEY = 'AKIAIOSFODNN7EXAMPLE';

  static readonly SECRET = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

  static readonly V4_ID = 'a1b2c3d4-5678-90ab-cdef-000000000004';

  static readonly V6_ID = 'a1b2c3d4-5678-90ab-cdef-000000000006';

  /** Keyed by id. */
  readonly sets: Record<string, FakeIpSet> = {};

  requests: EdgeRequest[] = [];

  beforeUpdate: ((api: FakeAwsWaf) => void) | null = null;

  throttle = 0;

  private tokens = 0;

  constructor(
    readonly scope = 'REGIONAL',
    readonly region = 'us-east-1',
  ) {
    this.sets[FakeAwsWaf.V4_ID] = {
      Name: 'shieldon-v4',
      Id: FakeAwsWaf.V4_ID,
      IPAddressVersion: 'IPV4',
      Addresses: [],
      Description: 'Shieldon bans',
      LockToken: this.token(),
    };
    this.sets[FakeAwsWaf.V6_ID] = {
      Name: 'shieldon-v6',
      Id: FakeAwsWaf.V6_ID,
      IPAddressVersion: 'IPV6',
      Addresses: [],
      LockToken: this.token(),
    };
  }

  /** The IP set of `id`. */
  set(id: string): FakeIpSet {
    const set = this.sets[id];

    if (set === undefined) {
      throw new Error(`No IP set ${id}.`);
    }

    return set;
  }

  /** The X-Amz-Target of every request. */
  actions(): string[] {
    return this.requests.map((request) => request.headers['X-Amz-Target'] ?? '');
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
    if (
      method !== 'POST' ||
      url !== `https://wafv2.${this.region}.amazonaws.com/` ||
      headers['Content-Type'] !== 'application/x-amz-json-1.1'
    ) {
      return FakeAwsWaf.error(404, 'UnknownOperationException', '');
    }

    const credential = `AWS4-HMAC-SHA256 Credential=${FakeAwsWaf.KEY}/${(headers['X-Amz-Date'] ?? '').slice(0, 8)}/${this.region}/wafv2/aws4_request, `;

    if (!(headers['Authorization'] ?? '').startsWith(credential)) {
      return FakeAwsWaf.error(
        400,
        'IncompleteSignatureException',
        'The request signature does not conform to AWS standards.',
      );
    }

    const input = JSON.parse(body) as Record<string, unknown>;
    const id = typeof input['Id'] === 'string' ? input['Id'] : '';
    const set = Object.hasOwn(this.sets, id) ? this.sets[id] : undefined;

    if (set === undefined || input['Name'] !== set.Name || input['Scope'] !== this.scope) {
      return FakeAwsWaf.error(
        400,
        'WAFNonexistentItemException',
        'AWS WAF couldn’t perform the operation because your resource doesn’t exist.',
      );
    }

    switch (headers['X-Amz-Target']) {
      case 'AWSWAF_20190729.GetIPSet':
        return this.get(set);
      case 'AWSWAF_20190729.UpdateIPSet':
        return this.update(set.Id, input);
      default:
        return FakeAwsWaf.error(400, 'UnknownOperationException', '');
    }
  }

  private get(set: FakeIpSet): EdgeResponse {
    const { LockToken: token, ...rest } = set;

    return new EdgeResponse(
      200,
      JSON.stringify({
        IPSet: { ...rest, ARN: `arn:aws:wafv2:${this.region}:123456789012:regional/ipset/${set.Name}/${set.Id}` },
        LockToken: token,
      }),
      { 'content-type': 'application/x-amz-json-1.1' },
    );
  }

  private update(id: string, input: Record<string, unknown>): EdgeResponse {
    this.beforeUpdate?.(this);

    if (this.throttle > 0) {
      this.throttle--;

      return FakeAwsWaf.error(400, 'ThrottlingException', 'Rate exceeded');
    }

    const set = this.set(id);

    if (input['LockToken'] !== set.LockToken) {
      return FakeAwsWaf.error(
        400,
        'WAFOptimisticLockException',
        'AWS WAF couldn’t save your changes because someone changed the resource after you started to edit it. Reapply your changes.',
      );
    }

    set.Addresses = input['Addresses'] as string[];
    delete set.Description;

    if (typeof input['Description'] === 'string') {
      set.Description = input['Description'];
    }

    set.LockToken = this.token();

    return new EdgeResponse(200, JSON.stringify({ NextLockToken: set.LockToken }));
  }

  token(): string {
    const n = ++this.tokens;

    return `${n.toString(16).padStart(8, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
  }

  static error(status: number, type: string, message: string): EdgeResponse {
    return new EdgeResponse(status, JSON.stringify({ __type: `com.amazonaws.wafv2#${type}`, message }), {
      'x-amzn-errortype': `${type}:http://internal.amazon.com/coral/com.amazonaws.wafv2/`,
    });
  }
}
