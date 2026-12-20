import { Secret } from '../alerts/secret.js';
import { SystemClock } from '../clock/system-clock.js';
import type { Clock } from '../contracts/clock.js';
import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import { AwsWafScope } from '../enums/aws-waf-scope.js';
import { IpFamily } from '../enums/ip-family.js';
import { trim } from '../support/php.js';
import { AwsSigV4 } from './aws-sig-v4.js';
import { EdgeEntry } from './edge-entry.js';
import { EdgeJson } from './edge-json.js';
import type { EdgeResponse } from './edge-response.js';
import { EdgeSet } from './edge-set.js';
import { EdgeSyncFailedError } from './edge-sync-failed.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';
import { assertInts, sleepPause, type EdgePause } from './pause.js';

/** The settings of an AwsWafIpSets. Give one IP set or both. */
export interface AwsWafIpSetsOptions {
  /** REGIONAL (the default) or CLOUDFRONT. */
  scope?: AwsWafScope;
  ipv4SetName?: string | null;
  ipv4SetId?: string | null;
  ipv6SetName?: string | null;
  ipv6SetId?: string | null;
  /** For temporary credentials (an assumed role). */
  sessionToken?: string | null;
  clock?: Clock;
  /** Entries added or removed per update, 1 to 10,000; 10,000 by default. */
  batchSize?: number;
  /** The wait before a throttled update is tried again, times the attempt; 1000 ms by default. */
  retryMillis?: number;
  /** Waits the given milliseconds; a timer by default. */
  pause?: EdgePause;
}

/** An IP set's name and id, in the order the API's bodies give them. */
interface IpSetRef {
  Name: string;
  Id: string;
}

/** What GetIPSet said about one set. */
interface HeldSet {
  held: Map<string, EdgeEntry>;
  token: string;
  description: string | null;
  repeated: string[];
}

/**
 * Two AWS WAF IP sets, one per address version (an IP set holds one),
 * each referenced by a Block rule of the web ACL, through the WAFV2 API
 * (https://docs.aws.amazon.com/waf/latest/APIReference/):
 *
 * - Read: GetIPSet, which returns the addresses and a LockToken.
 * - Change: UpdateIPSet, which replaces the whole address list and the
 *   description, and needs the LockToken of the last read; a stale token
 *   is refused with WAFOptimisticLockException. apply() therefore reads
 *   the set again, applies the batch to what it holds now (so a hand edit
 *   made meanwhile is kept, for the next run to judge), keeps its
 *   description, and sends the update with the fresh token; it reads and
 *   tries again on WAFOptimisticLockException, and waits and tries again
 *   on ThrottlingException, up to MAX_ATTEMPTS.
 *
 * Fixed quotas: 10,000 addresses in CIDR notation per IP set; one call to
 * an Update action and five to a Get action per second per account and
 * Region. Every address is sent in CIDR notation ("192.0.2.44/32");
 * every range but /0 is accepted.
 *
 * Requests are JSON 1.1 to https://wafv2.{region}.amazonaws.com/ (the
 * commercial and GovCloud Regions; China and isolated Regions are
 * refused) with X-Amz-Target "AWSWAF_20190729.{action}", signed with
 * Signature Version 4 for the service "wafv2" (AwsSigV4). The IAM
 * identity needs wafv2:GetIPSet and wafv2:UpdateIPSet on the two IP sets
 * only. The secret key and the session token are kept in Secrets and
 * redacted from every error.
 */
export class AwsWafIpSets implements EdgeBlocklist {
  static readonly PROVIDER = 'AWS WAF';

  static readonly TARGET_PREFIX = 'AWSWAF_20190729';

  /** Addresses an IP set holds at most. */
  static readonly MAX_ADDRESSES = 10_000;

  /** Tries of one update, the first included. */
  static readonly MAX_ATTEMPTS = 3;

  private readonly signer: AwsSigV4;

  private readonly secretAccessKey: Secret;

  private readonly sessionToken: Secret | null;

  /** Keyed by IpFamily value. */
  private readonly sets: ReadonlyMap<string, IpSetRef>;

  private readonly scope: AwsWafScope;

  private readonly clock: Clock;

  private readonly batch: number;

  private readonly retryMillis: number;

  private readonly pause: EdgePause;

  /**
   * Bans of a version without a set are left out as unsupported.
   *
   * @param region The web ACL's Region; us-east-1 for CloudFront.
   * @throws {InvalidEdgeSettingError} when a credential, the region, a set's name or id, or a number is malformed; the message never quotes a secret.
   * @throws {TypeError} when a number is not an integer.
   */
  constructor(
    private readonly http: EdgeHttp,
    accessKeyId: string,
    secretAccessKey: string,
    private readonly region: string,
    options: AwsWafIpSetsOptions = {},
  ) {
    const { batchSize = AwsWafIpSets.MAX_ADDRESSES, retryMillis = 1000 } = options;
    const scope = options.scope ?? AwsWafScope.Regional;
    const sessionToken = options.sessionToken ?? null;
    assertInts({ batchSize, retryMillis });

    this.signer = new AwsSigV4(accessKeyId, secretAccessKey, region, 'wafv2', sessionToken);

    // The endpoint is wafv2.{region}.amazonaws.com, which serves the
    // commercial and GovCloud Regions; China (amazonaws.com.cn) and the
    // isolated Regions use other domains.
    if (region.startsWith('cn-') || /-iso[a-z]?-/.test(region)) {
      throw new InvalidEdgeSettingError(
        'AWS WAF is reached in the commercial and GovCloud Regions only; China and isolated Regions are not supported.',
        'aws_region',
      );
    }

    if (scope === AwsWafScope.CloudFront && region !== 'us-east-1') {
      throw new InvalidEdgeSettingError(
        'AWS WAF IP sets for CloudFront are reached in the Region us-east-1.',
        'aws_region',
      );
    }

    const sets = new Map<string, IpSetRef>();
    const given: [IpFamily, string | null, string | null][] = [
      [IpFamily.V4, options.ipv4SetName ?? null, options.ipv4SetId ?? null],
      [IpFamily.V6, options.ipv6SetName ?? null, options.ipv6SetId ?? null],
    ];

    for (const [family, name, id] of given) {
      if (name === null && id === null) {
        continue;
      }

      if (name === null || !/^[\w-]{1,128}$/.test(name)) {
        throw new InvalidEdgeSettingError(
          `The AWS WAF ${family} IP set name must be 1 to 128 letters, digits, hyphens and underscores.`,
          `aws_${family}_set_name`,
        );
      }

      if (id === null || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) {
        throw new InvalidEdgeSettingError(
          `The AWS WAF ${family} IP set id must be a lower-case UUID.`,
          `aws_${family}_set_id`,
        );
      }

      sets.set(family, { Name: name, Id: id });
    }

    if (sets.size === 0) {
      throw new InvalidEdgeSettingError('AWS WAF needs an IPv4 or an IPv6 IP set, or both.', 'aws_ipv4_set_name');
    }

    if (batchSize < 1 || batchSize > AwsWafIpSets.MAX_ADDRESSES || retryMillis < 0) {
      throw new InvalidEdgeSettingError(
        'The AWS WAF batch size must be 1 to 10000 and the retry wait at least 0.',
        'aws_batch_size',
      );
    }

    this.sets = sets;
    this.scope = scope;
    this.secretAccessKey = new Secret(secretAccessKey);
    this.sessionToken = sessionToken === null ? null : new Secret(sessionToken);
    this.clock = options.clock ?? new SystemClock();
    this.batch = batchSize;
    this.retryMillis = retryMillis;
    this.pause = options.pause ?? sleepPause;
    Object.freeze(this);
  }

  provider(): string {
    return AwsWafIpSets.PROVIDER;
  }

  batchSize(): number {
    return this.batch;
  }

  normalize(entry: EdgeEntry): EdgeEntry | null {
    return this.sets.has(entry.family) && entry.range().prefix() > 0 ? entry : null;
  }

  async read(): Promise<EdgeSet> {
    const entries: EdgeEntry[] = [];
    const versions: Record<string, string> = {};
    const duplicates: string[] = [];

    for (const [family, set] of this.sets) {
      const { held, token, repeated } = await this.get(family, set);
      entries.push(...held.values());
      versions[family] = token;

      for (const address of repeated) {
        duplicates.push(`${family} ${address}`);
      }
    }

    return new EdgeSet(entries, { versions, duplicates });
  }

  async apply(current: EdgeSet, add: readonly EdgeEntry[], remove: readonly EdgeEntry[]): Promise<EdgeSet> {
    const touched = new Set<string>();

    for (const entry of [...add, ...remove]) {
      touched.add(entry.family);
    }

    for (const id of current.duplicates()) {
      touched.add(id.split(' ', 1)[0] ?? '');
    }

    const versions: Record<string, string> = {};

    for (const [family, set] of this.sets) {
      if (touched.has(family)) {
        versions[family] = await this.update(family, set, add, remove);
      }
    }

    return current.with(add, remove, versions);
  }

  /**
   * Apply the entries of `family` in `add` and `remove` to what its set
   * holds now, and resolve to the set's new lock token.
   */
  private async update(
    family: string,
    set: IpSetRef,
    add: readonly EdgeEntry[],
    remove: readonly EdgeEntry[],
  ): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      const { held, token, description } = await this.get(family, set);

      for (const entry of remove) {
        held.delete(entry.cidr);
      }

      for (const entry of add) {
        if (entry.family === family) {
          held.set(entry.cidr, entry);
        }
      }

      if (held.size > AwsWafIpSets.MAX_ADDRESSES) {
        throw EdgeSyncFailedError.tooMany(
          AwsWafIpSets.PROVIDER,
          held.size,
          AwsWafIpSets.MAX_ADDRESSES,
          'lower max_entries.',
        );
      }

      const body: Record<string, unknown> = {
        ...set,
        Scope: this.scope,
        Addresses: [...held.keys()],
        LockToken: token,
      };

      if (description !== null) {
        body['Description'] = description;
      }

      const response = await this.send('UpdateIPSet', body);

      if (response.isSuccessful()) {
        const next = EdgeJson.dig(response.json(), 'NextLockToken');

        if (typeof next !== 'string' || next === '') {
          throw EdgeSyncFailedError.unexpected(AwsWafIpSets.PROVIDER, 'no lock token after the update');
        }

        return next;
      }

      const type = AwsWafIpSets.errorType(response);

      if (attempt < AwsWafIpSets.MAX_ATTEMPTS && type === 'WAFOptimisticLockException') {
        continue;
      }

      if (attempt < AwsWafIpSets.MAX_ATTEMPTS && type === 'ThrottlingException') {
        await this.pause(this.retryMillis * attempt);
        continue;
      }

      throw this.refused(response);
    }
  }

  /**
   * What the set of `family` holds: its entries keyed by CIDR, its lock
   * token, its description, and the addresses that repeat an entry or
   * are not of `family`.
   */
  private async get(family: string, set: IpSetRef): Promise<HeldSet> {
    const response = await this.send('GetIPSet', { ...set, Scope: this.scope });
    const json = response.json();

    if (!response.isSuccessful() || json === null) {
      throw this.refused(response);
    }

    const token = EdgeJson.dig(json, 'LockToken');
    const version = EdgeJson.dig(json, 'IPSet', 'IPAddressVersion');
    const addresses = EdgeJson.strings(EdgeJson.dig(json, 'IPSet', 'Addresses') ?? []);
    const description = EdgeJson.dig(json, 'IPSet', 'Description');
    const expected = family === IpFamily.V4 ? 'IPV4' : 'IPV6';

    if (typeof token !== 'string' || token === '' || addresses === null) {
      throw EdgeSyncFailedError.unexpected(AwsWafIpSets.PROVIDER, 'an IP set without addresses or lock token');
    }

    if (version !== expected) {
      throw EdgeSyncFailedError.unexpected(
        AwsWafIpSets.PROVIDER,
        `the ${family} IP set is not an ${expected} set; give each address version its own set`,
      );
    }

    const held = new Map<string, EdgeEntry>();
    const repeated: string[] = [];

    for (const address of addresses) {
      let entry: EdgeEntry;

      try {
        entry = new EdgeEntry(address);
      } catch {
        throw EdgeSyncFailedError.unexpected(AwsWafIpSets.PROVIDER, 'an address that cannot be read');
      }

      // An IPv4-mapped item ("::ffff:192.0.2.1/128") in the IPv6 set
      // reads as IPv4; it is not the IPv4 ban, so it goes like a repeat,
      // left out of the next update.
      if (entry.family !== family || held.has(entry.cidr)) {
        repeated.push(address);
        continue;
      }

      held.set(entry.cidr, entry);
    }

    return {
      held,
      token,
      description: typeof description === 'string' && description !== '' ? description : null,
      repeated,
    };
  }

  /**
   * Send one signed WAFV2 action.
   *
   * @throws {EdgeSyncFailedError} when AWS cannot be reached.
   */
  private send(action: string, body: Readonly<Record<string, unknown>>): Promise<EdgeResponse> {
    const url = `https://wafv2.${this.region}.amazonaws.com/`;
    const payload = EdgeJson.encode(body);
    const headers = this.signer.sign(
      'POST',
      url,
      {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `${AwsWafIpSets.TARGET_PREFIX}.${action}`,
      },
      payload,
      this.clock.now(),
    );

    return this.http.send(AwsWafIpSets.PROVIDER, 'POST', url, headers, payload);
  }

  /** The error AWS answered with, its secrets redacted: "WAFNonexistentItemException: ...". */
  private refused(response: EdgeResponse): EdgeSyncFailedError {
    const json = response.json();
    const message = EdgeJson.dig(json, 'message') ?? EdgeJson.dig(json, 'Message');
    const type = AwsWafIpSets.errorType(response);
    const detail = trim(type + (typeof message === 'string' && message !== '' ? `: ${message}` : ''), ': ');
    const secrets = [this.secretAccessKey.reveal()];

    if (this.sessionToken !== null) {
      secrets.push(this.sessionToken.reveal());
    }

    return EdgeSyncFailedError.refused(AwsWafIpSets.PROVIDER, response.status, detail, secrets);
  }

  /**
   * The error's short name ("WAFOptimisticLockException"), from the
   * body's __type or the X-Amzn-ErrorType header, without the namespace
   * before "#" or the details after ":".
   */
  private static errorType(response: EdgeResponse): string {
    const type = EdgeJson.dig(response.json(), '__type') ?? response.header('x-amzn-errortype') ?? '';

    if (typeof type !== 'string') {
      return '';
    }

    const short = type.slice(`#${type}`.lastIndexOf('#'));

    return (short.split(':', 1)[0] ?? '').replace(/[^A-Za-z0-9]/g, '');
  }
}
