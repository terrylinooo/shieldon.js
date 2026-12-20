import { createHash } from 'node:crypto';
import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import type { EdgeRequest } from './scripted-edge-http.js';

/** PHP md5(): the lower-case hex MD5 of the text, the fake's item ids. */
export function md5(text: string): string {
  return createHash('md5').update(text).digest('hex');
}

interface Item {
  id: string;
  ip: string;
  comment?: string;
}

/**
 * The parts of Cloudflare's Lists API that CloudflareIpList uses, kept in
 * memory, with answers shaped as the API reference documents them (PHP
 * FakeCloudflare).
 *
 * Items keep their order of arrival; the cursor is the offset of the next
 * page. Each bulk operation answers "pending" `pendingPolls` times, then
 * "completed", or "failed" with `failWith`.
 */
export class FakeCloudflare implements EdgeHttp {
  static readonly TOKEN = 'cf-token-AbC123_secret-value-xyz0987654321';

  static readonly ACCOUNT = '0123456789abcdef0123456789abcdef';

  static readonly LIST = 'fedcba9876543210fedcba9876543210';

  /** Keyed by id. */
  readonly items = new Map<string, Item>();

  requests: EdgeRequest[] = [];

  pendingPolls = 1;

  failWith: string | null = null;

  /** Polls left before an operation completes. */
  private readonly operations = new Map<string, number>();

  private nextOperation = 1;

  seed(ips: readonly string[]): void {
    for (const ip of ips) {
      this.items.set(md5(ip), { id: md5(ip), ip, comment: 'added by hand' });
    }
  }

  ips(): string[] {
    return [...this.items.values()].map((item) => item.ip);
  }

  /** "METHOD path" of every request. */
  calls(): string[] {
    return this.requests.map(
      (request) => `${request.method} ${new URL(request.url).pathname.slice('/client/v4'.length)}`,
    );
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
    if (headers['Authorization'] !== `Bearer ${FakeCloudflare.TOKEN}`) {
      return FakeCloudflare.error(403, 10000, 'Authentication error');
    }

    const parsed = new URL(url);
    const path = parsed.pathname;
    const list = `/client/v4/accounts/${FakeCloudflare.ACCOUNT}/rules/lists/${FakeCloudflare.LIST}/items`;
    const operations = `/client/v4/accounts/${FakeCloudflare.ACCOUNT}/rules/lists/bulk_operations/`;

    if (path === list && method === 'GET') {
      return this.page(parsed.searchParams);
    }

    if (path === list && method === 'POST') {
      return this.append(body);
    }

    if (path === list && method === 'DELETE') {
      return this.delete(body);
    }

    if (path.startsWith(operations) && method === 'GET') {
      return this.operation(path.slice(operations.length));
    }

    return FakeCloudflare.error(404, 7003, 'No route for the URI');
  }

  private page(query: URLSearchParams): EdgeResponse {
    const perPage = Number(query.get('per_page') ?? 25);
    const offset = Number(query.get('cursor') ?? 0);
    const all = [...this.items.values()];
    const items = all.slice(offset, offset + perPage);
    const next = offset + perPage;

    return FakeCloudflare.ok(
      items.map((item) => ({ ...item, created_on: '2026-12-01T00:00:00Z', modified_on: '2026-12-01T00:00:00Z' })),
      next < all.length
        ? { cursors: { before: String(offset), after: String(next) } }
        : { cursors: { before: String(offset) } },
    );
  }

  private append(body: string): EdgeResponse {
    for (const item of JSON.parse(body) as { ip: string; comment?: string }[]) {
      this.items.set(md5(item.ip), { id: md5(item.ip), ip: item.ip, comment: item.comment ?? '' });
    }

    return this.started();
  }

  private delete(body: string): EdgeResponse {
    for (const item of (JSON.parse(body) as { items?: { id: string }[] }).items ?? []) {
      this.items.delete(item.id);
    }

    return this.started();
  }

  private started(): EdgeResponse {
    const id = (this.nextOperation++).toString(16).padStart(32, '0');
    this.operations.set(id, this.pendingPolls);

    return FakeCloudflare.ok({ operation_id: id });
  }

  private operation(id: string): EdgeResponse {
    const left = this.operations.get(id);

    if (left === undefined) {
      return FakeCloudflare.error(404, 10001, 'operation not found');
    }

    if (left > 0) {
      this.operations.set(id, left - 1);

      return FakeCloudflare.ok({ id, status: 'pending' });
    }

    return this.failWith === null
      ? FakeCloudflare.ok({ id, status: 'completed', completed: '2026-12-01T00:00:01Z' })
      : FakeCloudflare.ok({ id, status: 'failed', error: this.failWith, completed: '2026-12-01T00:00:01Z' });
  }

  static ok(result: unknown, info: Record<string, unknown> | null = null): EdgeResponse {
    const body: Record<string, unknown> = { result, success: true, errors: [], messages: [] };

    if (info !== null) {
      body['result_info'] = info;
    }

    return new EdgeResponse(200, JSON.stringify(body), { 'content-type': 'application/json' });
  }

  static error(status: number, code: number, message: string): EdgeResponse {
    return new EdgeResponse(
      status,
      JSON.stringify({ result: null, success: false, errors: [{ code, message }], messages: [] }),
    );
  }
}
