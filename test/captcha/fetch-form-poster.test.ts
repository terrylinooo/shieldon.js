import { describe, expect, it } from 'vitest';
import { FetchFormPoster } from '../../src/captcha/fetch-form-poster.js';
import type { HttpClient } from '../../src/contracts/http-client.js';
import { InvalidArgumentError } from '../../src/errors.js';

/** A client that answers with `answer` (or throws it) and keeps the request it was sent. */
function formClient(answer: Response | Error): HttpClient & { request: { url: string; init: RequestInit } | null } {
  const client = Object.assign(
    (url: string, init: RequestInit): Promise<Response> => {
      client.request = { url, init };

      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    { request: null as { url: string; init: RequestInit } | null },
  );

  return client;
}

describe('FetchFormPoster', () => {
  it('posts the fields form-encoded and decodes the JSON answer', async () => {
    const client = formClient(new Response('{"success":true,"score":0.9}', { status: 200 }));

    const answer = await new FetchFormPoster({ fetch: client }).post('https://example.com/verify', {
      secret: 's&t',
      response: 'a b~*é',
    });

    expect(answer).toEqual({ success: true, score: 0.9 });
    expect(client.request?.url).toBe('https://example.com/verify');
    expect(client.request?.init.method).toBe('POST');
    expect(client.request?.init.headers).toEqual({
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    });
    expect(client.request?.init.body).toBe('secret=s%26t&response=a+b%7E%2A%C3%A9');
    expect(client.request?.init.signal).toBeInstanceOf(AbortSignal);
    expect(client.request?.init.redirect).toBe('error');
  });

  it.each<[string, Response | Error]>([
    ['server error', new Response('{"success":true}', { status: 500 })],
    ['redirect', new Response('{"success":true}', { status: 302 })],
    ['not JSON', new Response('<html>', { status: 200 })],
    ['JSON scalar', new Response('true', { status: 200 })],
    ['JSON null', new Response('null', { status: 200 })],
    ['JSON list', new Response('[true]', { status: 200 })],
    ['network error', new TypeError('fetch failed')],
    ['redirect refused by fetch', new TypeError('unexpected redirect')],
    ['no body', new Response(null, { status: 200 })],
    // json_decode() refuses a string that is not UTF-8 (JSON_ERROR_UTF8), and a BOM.
    [
      'not UTF-8',
      new Response(new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]), { status: 200 }),
    ],
    ['a BOM', new Response('\uFEFF{"success":true}', { status: 200 })],
    ['body over the limit', new Response(`{"a":"${'x'.repeat(FetchFormPoster.MAX_BODY_BYTES)}"}`, { status: 200 })],
  ])('returns null for errors, other statuses and bodies that are not JSON objects (%s)', async (_name, answer) => {
    expect(await new FetchFormPoster({ fetch: formClient(answer) }).post('https://example.com/verify', {})).toBeNull();
  });

  it('gives up when the provider takes longer than the timeout', async () => {
    const slow: HttpClient = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      });

    expect(await new FetchFormPoster({ fetch: slow, timeout: 10 }).post('https://example.com/verify', {})).toBeNull();
  });

  it('uses the global fetch by default', async () => {
    const original = globalThis.fetch;

    globalThis.fetch = () => Promise.resolve(new Response('{"success":true}'));

    try {
      expect(await new FetchFormPoster().post('https://example.com/verify', {})).toEqual({ success: true });
    } finally {
      globalThis.fetch = original;
    }
  });

  it('reads a body of exactly MAX_BODY_BYTES, sent in chunks', async () => {
    const json = `{"a":"${'é'.repeat((FetchFormPoster.MAX_BODY_BYTES - 8) / 2)}"}`;
    const bytes = new TextEncoder().encode(json);
    // Split inside a two-byte character: the decoder must carry it over.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 7));
        controller.enqueue(bytes.slice(7));
        controller.close();
      },
    });

    expect(bytes.byteLength).toBe(FetchFormPoster.MAX_BODY_BYTES);
    expect(
      await new FetchFormPoster({ fetch: formClient(new Response(stream)) }).post('https://example.com/verify', {}),
    ).toEqual({
      a: 'é'.repeat((FetchFormPoster.MAX_BODY_BYTES - 8) / 2),
    });
  });

  it('stops reading and cancels a body larger than MAX_BODY_BYTES', async () => {
    let cancelled = false;
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        controller.enqueue(new Uint8Array(16_384).fill(0x20));
      },
      cancel() {
        cancelled = true;
      },
    });

    expect(
      await new FetchFormPoster({ fetch: formClient(new Response(stream)) }).post('https://example.com/verify', {}),
    ).toBeNull();
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThanOrEqual(6);
  });

  it.each([1.5, 0.5, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, FetchFormPoster.MAX_TIMEOUT + 1])(
    'refuses a timeout that is not a whole number of milliseconds a timer takes (%s)',
    (timeout) => {
      expect(() => new FetchFormPoster({ timeout })).toThrow(InvalidArgumentError);
      expect(() => new FetchFormPoster({ timeout })).toThrow(
        `The FetchFormPoster timeout must be a whole number of milliseconds between 1 and 2147483647, ${String(timeout)} given.`,
      );
    },
  );

  it.each([1, FetchFormPoster.MAX_TIMEOUT])('takes a timeout of %s milliseconds', async (timeout) => {
    const poster = new FetchFormPoster({ timeout, fetch: formClient(new Response('{"success":true}')) });

    expect(await poster.post('https://example.com/verify', {})).toEqual({ success: true });
  });
});
