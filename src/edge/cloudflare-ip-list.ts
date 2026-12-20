import { Secret } from '../alerts/secret.js';
import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import { isPhpArray, phpValues, rawUrlEncode } from '../support/php.js';
import { EdgeEntry } from './edge-entry.js';
import { EdgeJson } from './edge-json.js';
import type { EdgeJsonArray } from './edge-response.js';
import { EdgeSet } from './edge-set.js';
import { EdgeSyncFailedError } from './edge-sync-failed.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';
import { assertInts, sleepPause, type EdgePause } from './pause.js';

/** The settings of a CloudflareIpList. */
export interface CloudflareIpListOptions {
  /** Items added or removed per bulk operation, 1 to 10,000; 1000 by default. */
  batchSize?: number;
  /** The wait between two polls of a bulk operation, in milliseconds; 1000 by default. */
  pollMillis?: number;
  /** Polls before the operation is reported as still pending; 120 by default. */
  maxPolls?: number;
  /** Waits the given milliseconds; a timer by default. */
  pause?: EdgePause;
}

/** "2026-12-01T08:00:00Z": PHP format('Y-m-d\TH:i:s\Z') in UTC. */
function utcStamp(time: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(time.getUTCFullYear()).padStart(4, '0')}-${pad(time.getUTCMonth() + 1)}-${pad(
    time.getUTCDate(),
  )}T${pad(time.getUTCHours())}:${pad(time.getUTCMinutes())}:${pad(time.getUTCSeconds())}Z`;
}

/**
 * A Cloudflare account-level IP list, blocked by one WAF custom rule
 * (`ip.src in $shieldon_bans`, action Block), through the Lists API:
 * https://developers.cloudflare.com/waf/tools/lists/lists-api/endpoints/
 *
 * - Read: GET .../rules/lists/{list_id}/items, at most PER_PAGE items a
 *   page (the documented maximum), following result_info.cursors.after.
 * - Add: POST .../items with [{"ip", "comment"}]; remove: DELETE .../items
 *   with {"items": [{"id"}]}. Both are bulk operations that Cloudflare
 *   applies asynchronously and that answer with an operation_id, polled
 *   at GET .../rules/lists/bulk_operations/{operation_id} until
 *   "completed" or "failed". Cloudflare allows one pending bulk operation
 *   per account, so each is waited for before the next is sent.
 *
 * Cloudflare documents no limit of items per request, only 1,000,000
 * item changes and 30,000 item-changing requests per 12 hours, so the
 * batch size is this driver's own choice; keep it large. An IP list
 * takes IPv4 ranges from /8 to /32 and IPv6 ranges from /12 to /128;
 * normalize() refuses wider ones.
 *
 * The API token needs the "Account Filter Lists Edit" permission and
 * nothing else. It is kept in a Secret, sent only in the Authorization
 * header, and redacted from every error.
 */
export class CloudflareIpList implements EdgeBlocklist {
  static readonly API = 'https://api.cloudflare.com/client/v4';

  static readonly PROVIDER = 'Cloudflare';

  /** The most items Cloudflare returns in one page (per_page, 1 to 500). */
  static readonly PER_PAGE = 500;

  /**
   * Pages read before giving up: more than the 500,000 items an
   * Enterprise account may keep across all its lists.
   */
  static readonly MAX_PAGES = 1001;

  private readonly token: Secret;

  private readonly batch: number;

  private readonly pollMillis: number;

  private readonly maxPolls: number;

  private readonly pause: EdgePause;

  /**
   * @param accountId The account's id, 32 hexadecimal characters.
   * @param listId The list's id, 32 hexadecimal characters.
   * @throws {InvalidEdgeSettingError} when an id, the token or a number is malformed; the message never quotes the token.
   * @throws {TypeError} when a number is not an integer.
   */
  constructor(
    private readonly http: EdgeHttp,
    private readonly accountId: string,
    private readonly listId: string,
    apiToken: string,
    options: CloudflareIpListOptions = {},
  ) {
    const { batchSize = 1000, pollMillis = 1000, maxPolls = 120 } = options;
    assertInts({ batchSize, pollMillis, maxPolls });

    if (!/^[0-9a-f]{32}$/.test(accountId)) {
      throw new InvalidEdgeSettingError(
        'The Cloudflare account id must be 32 hexadecimal characters.',
        'cloudflare_account_id',
      );
    }

    if (!/^[0-9a-f]{32}$/.test(listId)) {
      throw new InvalidEdgeSettingError(
        'The Cloudflare list id must be 32 hexadecimal characters.',
        'cloudflare_list_id',
      );
    }

    if (!/^[\x21-\x7E]+$/.test(apiToken)) {
      throw new InvalidEdgeSettingError(
        'The Cloudflare API token must be printable ASCII without spaces.',
        'cloudflare_api_token',
      );
    }

    if (batchSize < 1 || batchSize > 10_000 || pollMillis < 0 || maxPolls < 1) {
      throw new InvalidEdgeSettingError(
        'The Cloudflare batch size must be 1 to 10000, the poll interval at least 0 and the polls at least 1.',
        'cloudflare_batch_size',
      );
    }

    this.token = new Secret(apiToken);
    this.batch = batchSize;
    this.pollMillis = pollMillis;
    this.maxPolls = maxPolls;
    this.pause = options.pause ?? sleepPause;
    Object.freeze(this);
  }

  provider(): string {
    return CloudflareIpList.PROVIDER;
  }

  batchSize(): number {
    return this.batch;
  }

  normalize(entry: EdgeEntry): EdgeEntry | null {
    const range = entry.range();

    return range.prefix() >= (range.isIpv4() ? 8 : 12) ? entry : null;
  }

  async read(): Promise<EdgeSet> {
    const entries: EdgeEntry[] = [];
    const refs = new Map<string, string>();
    const duplicates: string[] = [];
    const seen = new Set<string>();
    let cursor: string | null = null;

    for (let page = 0; page < CloudflareIpList.MAX_PAGES; page++) {
      const query = `per_page=${String(CloudflareIpList.PER_PAGE)}${cursor === null ? '' : `&cursor=${rawUrlEncode(cursor)}`}`;
      const json = await this.call('GET', `${this.listPath()}/items?${query}`);
      const items = EdgeJson.dig(json, 'result');

      if (!isPhpArray(items)) {
        throw EdgeSyncFailedError.unexpected(CloudflareIpList.PROVIDER, 'the list items are missing');
      }

      for (const item of phpValues(items)) {
        const [entry, id] = CloudflareIpList.item(item);

        // Cloudflare keeps "192.0.2.1" and "::ffff:192.0.2.1" as two
        // items; the first is the entry, the rest are removed.
        if (refs.has(entry.cidr)) {
          duplicates.push(id);
          continue;
        }

        entries.push(entry);
        refs.set(entry.cidr, id);
      }

      const after = EdgeJson.dig(json, 'result_info', 'cursors', 'after');

      if (typeof after !== 'string' || after === '') {
        return new EdgeSet(entries, { refs, duplicates });
      }

      if (seen.has(after)) {
        throw EdgeSyncFailedError.unexpected(CloudflareIpList.PROVIDER, 'the same page of the list twice');
      }

      seen.add(after);
      cursor = after;
    }

    throw EdgeSyncFailedError.unexpected(
      CloudflareIpList.PROVIDER,
      `more than ${String(CloudflareIpList.MAX_PAGES)} pages of list items`,
    );
  }

  async apply(current: EdgeSet, add: readonly EdgeEntry[], remove: readonly EdgeEntry[]): Promise<EdgeSet> {
    const ids = current.duplicates().map((id) => ({ id }));

    for (const entry of remove) {
      const id = current.ref(entry);

      if (id !== null) {
        ids.push({ id });
      }
    }

    if (ids.length > 0) {
      await this.wait(await this.call('DELETE', `${this.listPath()}/items`, { items: ids }));
    }

    if (add.length > 0) {
      const items = add.map((entry) => ({ ip: entry.notation(), comment: CloudflareIpList.comment(entry) }));
      await this.wait(await this.call('POST', `${this.listPath()}/items`, items));
    }

    return current.with(add, remove);
  }

  /** What the item says in the dashboard: "Shieldon: manual_ban since 2026-12-01T08:00:00Z". */
  static comment(entry: EdgeEntry): string {
    let comment = 'Shieldon';

    if (entry.reason !== null) {
      comment += `: ${entry.reason}`;
    }

    if (entry.since !== null) {
      comment += ` since ${utcStamp(entry.since)}`;
    }

    return comment;
  }

  private listPath(): string {
    return `/accounts/${this.accountId}/rules/lists/${this.listId}`;
  }

  /**
   * Poll the bulk operation an answer started until it completes.
   *
   * @throws {EdgeSyncFailedError} when it failed, is still pending after the last poll, or the answer is not understood.
   */
  private async wait(json: EdgeJsonArray): Promise<void> {
    const id = EdgeJson.dig(json, 'result', 'operation_id');

    if (typeof id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(id)) {
      throw EdgeSyncFailedError.unexpected(CloudflareIpList.PROVIDER, 'no operation id for the change');
    }

    for (let poll = 1; ; poll++) {
      const answer = await this.call('GET', `/accounts/${this.accountId}/rules/lists/bulk_operations/${id}`);
      const status = EdgeJson.dig(answer, 'result', 'status');

      if (status === 'completed') {
        return;
      }

      if (status === 'failed') {
        const error = EdgeJson.dig(answer, 'result', 'error');

        throw EdgeSyncFailedError.operationFailed(CloudflareIpList.PROVIDER, typeof error === 'string' ? error : '', [
          this.token.reveal(),
        ]);
      }

      if (status !== 'pending' && status !== 'running') {
        throw EdgeSyncFailedError.unexpected(CloudflareIpList.PROVIDER, 'an unknown state of the change');
      }

      if (poll >= this.maxPolls) {
        throw EdgeSyncFailedError.stillPending(
          CloudflareIpList.PROVIDER,
          Math.trunc((this.pollMillis * this.maxPolls) / 1000),
        );
      }

      await this.pause(this.pollMillis);
    }
  }

  /**
   * Send one API request and resolve to its JSON answer.
   *
   * @throws {EdgeSyncFailedError} when Cloudflare cannot be reached or does not answer with success.
   */
  private async call(method: string, path: string, body: unknown = null): Promise<EdgeJsonArray> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token.reveal()}`,
      Accept: 'application/json',
    };
    let payload = '';

    if (body !== null) {
      payload = EdgeJson.encode(body);
      headers['Content-Type'] = 'application/json';
    }

    const response = await this.http.send(
      CloudflareIpList.PROVIDER,
      method,
      CloudflareIpList.API + path,
      headers,
      payload,
    );
    const json = response.json();

    if (!response.isSuccessful() || json === null || EdgeJson.dig(json, 'success') !== true) {
      throw EdgeSyncFailedError.refused(CloudflareIpList.PROVIDER, response.status, CloudflareIpList.errors(json), [
        this.token.reveal(),
      ]);
    }

    return json;
  }

  /** Cloudflare's explanation: "10000 Authentication error; ...". */
  private static errors(json: EdgeJsonArray | null): string {
    const errors: string[] = [];

    for (const error of phpValues(EdgeJson.dig(json, 'errors'))) {
      const message = EdgeJson.dig(error, 'message');
      const code = EdgeJson.dig(error, 'code');

      if (typeof message === 'string') {
        errors.push((Number.isInteger(code) ? `${String(code)} ` : '') + message);
      }
    }

    return errors.join('; ');
  }

  /**
   * The entry and Cloudflare's id of a list item.
   *
   * @throws {EdgeSyncFailedError} when `item` is not an IP list item.
   */
  private static item(item: unknown): [EdgeEntry, string] {
    const id = EdgeJson.dig(item, 'id');
    const ip = EdgeJson.dig(item, 'ip');

    if (typeof id !== 'string' || typeof ip !== 'string') {
      throw EdgeSyncFailedError.unexpected(
        CloudflareIpList.PROVIDER,
        'an item without an IP address; the list must be an IP list of its own',
      );
    }

    try {
      return [new EdgeEntry(ip), id];
    } catch {
      throw EdgeSyncFailedError.unexpected(CloudflareIpList.PROVIDER, 'an item whose IP address cannot be read');
    }
  }
}
