import { describe, expect, it } from 'vitest';
import type { HttpClient } from '../../src/contracts/http-client.js';
import { EdgeSyncFailedError } from '../../src/edge/edge-sync-failed.js';
import { FetchEdgeHttp } from '../../src/edge/fetch-edge-http.js';
import { InvalidArgumentError, LogicError, RuntimeError } from '../../src/errors.js';
import { FakeHttpClient } from '../fakes/fake-http-client.js';

const EDGE_TOKEN = 'Bearer edge-secret-token-0123456789';

function edgeHttp(client: FakeHttpClient): FetchEdgeHttp {
  return new FetchEdgeHttp({ fetch: client.fetch });
}

async function edgeFailure(run: () => Promise<unknown>): Promise<EdgeSyncFailedError> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(EdgeSyncFailedError);
    expect((error as Error).message).not.toContain('edge-secret-token');

    return error as EdgeSyncFailedError;
  }

  throw new Error('Nothing was thrown.');
}

/** A body that hands out the given chunks, then ends (or fails with `error`). */
function streamOf(chunks: readonly string[], error: Error | null = null): ReadableStream<Uint8Array> {
  const queue = chunks.map((chunk) => new TextEncoder().encode(chunk));

  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = queue.shift();

      if (next !== undefined) {
        controller.enqueue(next);
      } else if (error !== null) {
        controller.error(error);
      } else {
        controller.close();
      }
    },
  });
}

describe('FetchEdgeHttp', () => {
  it('sends the method, headers and body, and returns the answer whatever its status', async () => {
    const client = new FakeHttpClient(() => {
      const headers = new Headers({ ETag: 'W/"7"' });
      headers.append('X-Multi', 'a');
      headers.append('X-Multi', 'b');

      return new Response('{"error":"conflict"}', { status: 409, headers });
    });

    const response = await edgeHttp(client).send(
      'Azure',
      'PUT',
      'https://management.azure.com/x?api-version=1',
      { Authorization: EDGE_TOKEN, 'If-Match': 'W/"6"' },
      '{"a":1}',
    );
    const request = client.requests[0];
    const headers = new Headers(request?.init.headers);

    expect(request?.init.method).toBe('PUT');
    expect(request?.url).toBe('https://management.azure.com/x?api-version=1');
    expect(headers.get('Authorization')).toBe(EDGE_TOKEN);
    expect(headers.get('If-Match')).toBe('W/"6"');
    expect(request?.init.body).toBe('{"a":1}');
    expect(request?.init.redirect).toBe('manual');
    expect(request?.init.signal).toBeInstanceOf(AbortSignal);
    expect(response.status).toBe(409);
    expect(response.body).toBe('{"error":"conflict"}');
    expect(response.header('etag')).toBe('W/"7"');
    expect(response.headers['x-multi']).toBe('a, b');
  });

  it('sends no body when there is none', async () => {
    const client = new FakeHttpClient(() => new Response('ok', { status: 200 }));

    const response = await edgeHttp(client).send('Cloudflare', 'GET', 'https://api.cloudflare.com/client/v4/x');

    expect(client.requests[0]?.init.body).toBeUndefined();
    expect(response.body).toBe('ok');

    const empty = await edgeHttp(new FakeHttpClient(() => new Response(null, { status: 204 }))).send(
      'Cloudflare',
      'DELETE',
      'https://x/',
    );

    expect(empty.body).toBe('');
  });

  it.each<[string, Error, string]>([
    ['network', new TypeError(`fetch failed with ${EDGE_TOKEN}`), 'Cloudflare could not be reached (network error).'],
    [
      'timeout',
      new DOMException(`timed out ${EDGE_TOKEN}`, 'TimeoutError'),
      'Cloudflare could not be reached (network error).',
    ],
    ['anonymous', new (class extends RuntimeError {})(EDGE_TOKEN), 'Cloudflare could not be reached.'],
    ['named', new LogicError(EDGE_TOKEN), 'Cloudflare could not be reached (LogicError).'],
  ])('reports what kind of client error it was, never its message (%s)', async (_name, error, message) => {
    const e = await edgeFailure(() =>
      edgeHttp(new FakeHttpClient(error)).send('Cloudflare', 'GET', 'https://api.cloudflare.com/', {
        Authorization: EDGE_TOKEN,
      }),
    );

    expect(e.message).toBe(message);
  });

  it('reports a value thrown that is not an error without quoting it', async () => {
    const client: HttpClient = () => Promise.reject(EDGE_TOKEN as unknown as Error);
    const e = await edgeFailure(() => new FetchEdgeHttp({ fetch: client }).send('Cloudflare', 'GET', 'https://x/'));

    expect(e.message).toBe('Cloudflare could not be reached.');
  });

  it.each<[string, string, string, Record<string, string>]>([
    ['URL', 'GET', `/x/${EDGE_TOKEN}`, {}],
    ['method', 'GE T', 'https://x/', {}],
    ['header', 'GET', 'https://x/', { 'Bad Name': EDGE_TOKEN }],
  ])('reports a request it cannot build (%s)', async (_name, method, url, headers) => {
    const client = new FakeHttpClient();
    const e = await edgeFailure(() => edgeHttp(client).send('Cloudflare', method, url, headers));

    expect(e.message).toBe('Cloudflare: the request could not be built; check the settings.');
    expect(client.requests).toEqual([]);
  });

  it('reads a stream that hands out a few bytes at a time', async () => {
    const response = await edgeHttp(
      new FakeHttpClient(() => new Response(streamOf(['{"a"', '', ':1}', 'é'.repeat(2)]))),
    ).send('Cloudflare', 'GET', 'https://x/');

    expect(response.body).toBe('{"a":1}éé');
  });

  it('holds no JSON in an answer that is not UTF-8 or starts with a BOM, as json_decode() refuses them', async () => {
    const send = (body: Uint8Array | string) =>
      edgeHttp(new FakeHttpClient(() => new Response(body, { status: 200 }))).send('Cloudflare', 'GET', 'https://x/');
    const broken = await send(new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]));
    const bom = await send('\uFEFF{"a":1}');
    const fine = await send('{"a":"\uFFFD"}');

    expect(broken.body).toBe('{"a":"\uFFFD"}');
    expect(broken.status).toBe(200);
    expect(broken.json()).toBeNull();
    expect(bom.body).toBe('\uFEFF{"a":1}');
    expect(bom.json()).toBeNull();
    expect(fine.json()).toEqual({ a: '\uFFFD' });
  });

  it('refuses an answer longer than it reads', async () => {
    let cancelled = false;
    const big = new Uint8Array(FetchEdgeHttp.MAX_BODY).fill(0x61);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(sent++ === 0 ? big : new Uint8Array([0x61]));
      },
      cancel() {
        cancelled = true;
      },
    });

    const e = await edgeFailure(() =>
      edgeHttp(new FakeHttpClient(() => new Response(stream))).send('Cloudflare', 'GET', 'https://x/'),
    );

    expect(e.message).toBe(
      `Cloudflare gave an unexpected answer: an answer longer than ${String(FetchEdgeHttp.MAX_BODY)} bytes.`,
    );
    expect(cancelled).toBe(true);

    const exact = await edgeHttp(
      new FakeHttpClient(() => new Response(new Uint8Array(FetchEdgeHttp.MAX_BODY).fill(0x61))),
    ).send('Cloudflare', 'GET', 'https://x/');

    expect(exact.body.length).toBe(FetchEdgeHttp.MAX_BODY);
  });

  it('reports an answer it cannot read', async () => {
    const e = await edgeFailure(() =>
      edgeHttp(
        new FakeHttpClient(() => new Response(streamOf(['{"a"'], new RuntimeError(`socket closed ${EDGE_TOKEN}`)))),
      ).send('Cloudflare', 'GET', 'https://x/'),
    );

    expect(e.message).toBe('Cloudflare gave an unexpected answer: the answer could not be read.');
  });

  it('gives up when the provider takes longer than the timeout', async () => {
    const slow: HttpClient = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason as Error);
        });
      });

    const e = await edgeFailure(() =>
      new FetchEdgeHttp({ fetch: slow, timeout: 10 }).send('Cloudflare', 'GET', 'https://x/'),
    );

    expect(e.message).toBe('Cloudflare could not be reached (network error).');
  });

  it('uses the global fetch by default', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(new Response('{"success":true}'));

    try {
      expect((await new FetchEdgeHttp().send('Cloudflare', 'GET', 'https://x/')).json()).toEqual({ success: true });
    } finally {
      globalThis.fetch = original;
    }
  });

  it.each([0, -1, 1.5, Number.NaN, FetchEdgeHttp.MAX_TIMEOUT + 1])('refuses a timeout of %s', (timeout) => {
    expect(() => new FetchEdgeHttp({ timeout })).toThrow(InvalidArgumentError);
    expect(() => new FetchEdgeHttp({ timeout })).toThrow(
      `The FetchEdgeHttp timeout must be a whole number of milliseconds between 1 and 2147483647, ${String(timeout)} given.`,
    );
  });
});
