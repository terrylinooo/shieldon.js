import { SystemClock } from '../clock/system-clock.js';
import type { Clock } from '../contracts/clock.js';
import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import { IpFamily } from '../enums/ip-family.js';
import { isPhpArray, trim } from '../support/php.js';
import { EdgeEntry } from './edge-entry.js';
import { EdgeJson } from './edge-json.js';
import type { EdgeJsonArray } from './edge-response.js';
import { EdgeSet } from './edge-set.js';
import { EdgeSyncFailedError } from './edge-sync-failed.js';
import type { GoogleServiceAccount } from './google-service-account.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';
import { assertInts, sleepPause, type EdgePause } from './pause.js';

/** The settings of a GoogleAddressGroups. Give one group or both. */
export interface GoogleAddressGroupsOptions {
  ipv4Group?: string | null;
  ipv6Group?: string | null;
  /** The groups' project; the key's project_id by default. */
  projectId?: string | null;
  /** The groups' location: "global" for Cloud Armor, the default. */
  location?: string;
  clock?: Clock;
  /** Entries added or removed per call, 1 to 20,000; 1000 by default. */
  batchSize?: number;
  /** The wait between two polls of an operation, in milliseconds; 1000 by default. */
  pollMillis?: number;
  /** Polls before the operation is reported as still running; 120 by default. */
  maxPolls?: number;
  /** Waits the given milliseconds; a timer by default. */
  pause?: EdgePause;
}

/**
 * Google Cloud Armor: two Network Security address groups (one IPv4, one
 * IPv6; a group holds one version, fixed when it is created), each used
 * by one deny rule of a global backend security policy,
 * `evaluateAddressGroup('shieldon-bans-v4', origin.ip)`. A security
 * policy rule holds only ten ranges itself, so the bans go to the groups.
 * Through the Network Security API:
 *
 * - Read: GET .../addressGroups/{group}, whose items are the addresses.
 * - Change: POST .../addressGroups/{group}:removeItems and :addItems with
 *   {"items": [...]}; each answers with a long-running operation, polled
 *   at GET /v1/{operation name} until it is done, before the next.
 *
 * Limits: a group holds up to its capacity, set at creation, at most
 * 150,000 IPv4 or 50,000 IPv6 ranges; one call changes at most 50,000
 * IPv4 or 20,000 IPv6 ranges, so the batch size is at most 20,000.
 * Address groups need Cloud Armor Enterprise.
 *
 * Signs in as a service account (GoogleServiceAccount) with the
 * cloud-platform scope; the account needs networksecurity.addressGroups.get,
 * networksecurity.addressGroups.update and networksecurity.operations.get.
 */
export class GoogleAddressGroups implements EdgeBlocklist {
  static readonly PROVIDER = 'Google Cloud Armor';

  static readonly API = 'https://networksecurity.googleapis.com/v1/';

  /** The most ranges one addItems or removeItems call changes: the IPv6 limit, the lower of the two. */
  static readonly MAX_BATCH = 20_000;

  readonly projectId: string;

  /** Group names keyed by IpFamily value. */
  private readonly groups: ReadonlyMap<string, string>;

  private readonly location: string;

  private readonly clock: Clock;

  private readonly batch: number;

  private readonly pollMillis: number;

  private readonly maxPolls: number;

  private readonly pause: EdgePause;

  /**
   * Bans of a version without a group are left out as unsupported.
   *
   * @throws {InvalidEdgeSettingError} when the project, the location, a group or a number is malformed.
   * @throws {TypeError} when a number is not an integer.
   */
  constructor(
    private readonly http: EdgeHttp,
    private readonly account: GoogleServiceAccount,
    options: GoogleAddressGroupsOptions = {},
  ) {
    const { location = 'global', batchSize = 1000, pollMillis = 1000, maxPolls = 120 } = options;
    assertInts({ batchSize, pollMillis, maxPolls });
    const projectId = options.projectId ?? account.projectId;

    if (projectId === null || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
      throw new InvalidEdgeSettingError(
        'The Google Cloud project id must be 6 to 30 lower-case letters, digits and hyphens.',
        'google_project_id',
      );
    }

    if (!/^[a-z0-9-]{1,63}$/.test(location)) {
      throw new InvalidEdgeSettingError('The Google Cloud location must look like "global".', 'google_location');
    }

    const groups = new Map<string, string>();
    const given: [IpFamily, string | null][] = [
      [IpFamily.V4, options.ipv4Group ?? null],
      [IpFamily.V6, options.ipv6Group ?? null],
    ];

    for (const [family, group] of given) {
      if (group === null) {
        continue;
      }

      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/.test(group)) {
        throw new InvalidEdgeSettingError(
          `The Google Cloud ${family} address group must be a name of 1 to 63 letters, digits, hyphens and underscores.`,
          `google_${family}_group`,
        );
      }

      groups.set(family, group);
    }

    if (groups.size === 0) {
      throw new InvalidEdgeSettingError(
        'Google Cloud Armor needs an IPv4 or an IPv6 address group, or both.',
        'google_ipv4_group',
      );
    }

    if (batchSize < 1 || batchSize > GoogleAddressGroups.MAX_BATCH || pollMillis < 0 || maxPolls < 1) {
      throw new InvalidEdgeSettingError(
        'The Google Cloud Armor batch size must be 1 to 20000, the poll interval at least 0 and the polls at least 1.',
        'google_batch_size',
      );
    }

    this.projectId = projectId;
    this.groups = groups;
    this.location = location;
    this.clock = options.clock ?? new SystemClock();
    this.batch = batchSize;
    this.pollMillis = pollMillis;
    this.maxPolls = maxPolls;
    this.pause = options.pause ?? sleepPause;
    Object.freeze(this);
  }

  provider(): string {
    return GoogleAddressGroups.PROVIDER;
  }

  batchSize(): number {
    return this.batch;
  }

  normalize(entry: EdgeEntry): EdgeEntry | null {
    return this.groups.has(entry.family) ? entry : null;
  }

  async read(): Promise<EdgeSet> {
    const entries: EdgeEntry[] = [];
    const refs = new Map<string, string>();
    const duplicates: string[] = [];

    for (const [family, group] of this.groups) {
      const json = await this.call('GET', this.groupPath(group));
      const type = EdgeJson.dig(json, 'type');
      const items = EdgeJson.strings(EdgeJson.dig(json, 'items') ?? []);

      if (typeof type !== 'string' || type.toLowerCase() !== family) {
        throw EdgeSyncFailedError.unexpected(
          GoogleAddressGroups.PROVIDER,
          `the ${family} address group "${group}" is not of type ${family.toUpperCase()}; give each address version its own group`,
        );
      }

      if (items === null) {
        throw EdgeSyncFailedError.unexpected(GoogleAddressGroups.PROVIDER, 'the address group items are not a list');
      }

      for (const item of items) {
        let entry: EdgeEntry;

        try {
          entry = new EdgeEntry(item);
        } catch {
          throw EdgeSyncFailedError.unexpected(GoogleAddressGroups.PROVIDER, 'an item that cannot be read');
        }

        // An IPv4-mapped item ("::ffff:192.0.2.1") in the IPv6 group reads
        // as IPv4; it is not the IPv4 ban, so it is removed from this
        // group like a repeat.
        if (entry.family !== family || refs.has(entry.cidr)) {
          duplicates.push(`${family} ${item}`);
          continue;
        }

        entries.push(entry);
        refs.set(entry.cidr, item);
      }
    }

    return new EdgeSet(entries, { refs, duplicates });
  }

  async apply(current: EdgeSet, add: readonly EdgeEntry[], remove: readonly EdgeEntry[]): Promise<EdgeSet> {
    for (const [family, group] of this.groups) {
      const removing: string[] = [];

      for (const id of current.duplicates()) {
        const space = id.indexOf(' ');
        const of = space === -1 ? id : id.slice(0, space);

        if (of === family) {
          removing.push(space === -1 ? '' : id.slice(space + 1));
        }
      }

      for (const entry of remove) {
        if (entry.family === family) {
          removing.push(current.ref(entry) ?? entry.notation());
        }
      }

      const adding = add.filter((entry) => entry.family === family).map((entry) => entry.notation());

      if (removing.length > 0) {
        await this.wait(await this.call('POST', `${this.groupPath(group)}:removeItems`, { items: removing }));
      }

      if (adding.length > 0) {
        await this.wait(await this.call('POST', `${this.groupPath(group)}:addItems`, { items: adding }));
      }
    }

    return current.with(add, remove);
  }

  private groupPath(group: string): string {
    return `projects/${this.projectId}/locations/${this.location}/addressGroups/${group}`;
  }

  /**
   * Poll the operation an answer started until it is done.
   *
   * @throws {EdgeSyncFailedError} when it failed, is still running after the last poll, or the answer is not understood.
   */
  private async wait(started: EdgeJsonArray): Promise<void> {
    const name = EdgeJson.dig(started, 'name');

    if (
      typeof name !== 'string' ||
      !/^projects\/[a-z0-9-]+\/locations\/[a-z0-9-]+\/operations\/[A-Za-z0-9._-]{1,128}$/.test(name)
    ) {
      throw EdgeSyncFailedError.unexpected(GoogleAddressGroups.PROVIDER, 'no operation name for the change');
    }

    let operation = started;

    for (let poll = 0; ; poll++) {
      if (EdgeJson.dig(operation, 'done') === true) {
        const error = EdgeJson.dig(operation, 'error');

        if (isPhpArray(error)) {
          const message = EdgeJson.dig(error, 'message');

          throw EdgeSyncFailedError.operationFailed(
            GoogleAddressGroups.PROVIDER,
            typeof message === 'string' ? message : '',
          );
        }

        return;
      }

      if (poll >= this.maxPolls) {
        throw EdgeSyncFailedError.stillPending(
          GoogleAddressGroups.PROVIDER,
          Math.trunc((this.pollMillis * this.maxPolls) / 1000),
        );
      }

      await this.pause(this.pollMillis);
      operation = await this.call('GET', name);
    }
  }

  /**
   * Send one API request and resolve to its JSON answer.
   *
   * @throws {EdgeSyncFailedError} when Google cannot be reached, refuses the sign-in or the request.
   */
  private async call(
    method: string,
    path: string,
    body: Readonly<Record<string, unknown>> | null = null,
  ): Promise<EdgeJsonArray> {
    const token = await this.account.accessToken(this.http, this.clock);
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
    let payload = '';

    if (body !== null) {
      payload = EdgeJson.encode(body);
      headers['Content-Type'] = 'application/json';
    }

    const response = await this.http.send(
      GoogleAddressGroups.PROVIDER,
      method,
      GoogleAddressGroups.API + path,
      headers,
      payload,
    );
    const json = response.json();

    if (!response.isSuccessful() || json === null) {
      const status = EdgeJson.dig(json, 'error', 'status');
      const message = EdgeJson.dig(json, 'error', 'message');
      const detail = trim(
        (typeof status === 'string' ? status : '') + (typeof message === 'string' ? `: ${message}` : ''),
        ': ',
      );

      throw EdgeSyncFailedError.refused(GoogleAddressGroups.PROVIDER, response.status, detail, [token]);
    }

    return json;
  }
}
