import type { IncomingMessage } from 'node:http';
import type { RequestDescription } from '../http/visitor-factory.js';
import { asciiLower } from '../support/php.js';

/**
 * What Express and other frameworks add to Node's request: the URL before
 * a mount point took its prefix off, and the body a parser has read.
 */
interface FrameworkRequest {
  originalUrl?: unknown;
  body?: unknown;
}

/** The request target as the client sent it, a mount point's prefix included. */
export function requestUrl(req: IncomingMessage): string {
  const original = (req as IncomingMessage & FrameworkRequest).originalUrl;

  return typeof original === 'string' ? original : (req.url ?? '/');
}

/** The path of a request target, without the query string. */
export function requestPath(req: IncomingMessage): string {
  const url = requestUrl(req);
  const end = url.search(/[?#]/);

  return end === -1 ? url : url.slice(0, end);
}

/** The description VisitorFactory.fromRequest() reads. */
export function describeRequest(req: IncomingMessage, sessionId: string | null): RequestDescription {
  return {
    remoteAddress: req.socket.remoteAddress,
    method: req.method,
    url: requestUrl(req),
    headers: req.headers,
    sessionId,
  };
}

/**
 * Whether the client asked for JSON rather than a page: its first Accept
 * type is JSON (`application/json`, `application/problem+json`).
 */
export function wantsJson(req: IncomingMessage): boolean {
  const first = asciiLower(req.headers.accept ?? '').split(',')[0] ?? '';
  const type = first.split(';')[0]?.trim() ?? '';

  return type.includes('/json') || type.includes('+json');
}

/** A body larger than the middleware reads. */
export class BodyTooLarge extends Error {}

/** The fields of an `application/x-www-form-urlencoded` body, the last value of a repeated name. */
function fields(text: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(text));
}

/**
 * The posted fields of the challenge form: the body a framework's parser
 * read already (`req.body`, a plain object), or the form read from the
 * stream, at most `limit` bytes. A body of another type has no fields.
 *
 * @throws {BodyTooLarge} (rejects) when the body is larger than `limit`.
 */
export async function readForm(req: IncomingMessage, limit: number): Promise<Record<string, unknown>> {
  const parsed = (req as IncomingMessage & FrameworkRequest).body;

  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) && !Buffer.isBuffer(parsed)) {
    return { ...(parsed as Record<string, unknown>) };
  }

  // Read already, by a parser for other types: the stream is over.
  const read = typeof parsed === 'string' || Buffer.isBuffer(parsed);

  const type = asciiLower(req.headers['content-type'] ?? '')
    .split(';')[0]
    ?.trim();

  if (type !== 'application/x-www-form-urlencoded') {
    return {};
  }

  if (read) {
    return fields(typeof parsed === 'string' ? parsed : parsed.toString('utf8'));
  }

  if (Number(req.headers['content-length'] ?? 0) > limit) {
    throw new BodyTooLarge();
  }

  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of req as AsyncIterable<Buffer | string>) {
    const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += bytes.length;

    if (size > limit) {
      throw new BodyTooLarge();
    }

    chunks.push(bytes);
  }

  return fields(Buffer.concat(chunks).toString('utf8'));
}
