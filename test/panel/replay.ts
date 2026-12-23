/*
 * Replaying a contract case against the panel, as contracts/panel/README.md
 * ("The actor", "Requests", "What is compared", "Replaying the cases")
 * says: a fresh seed, the actor signed in through the API, each step's
 * request with the defaults, the session's cookie and its latest CSRF
 * token, placeholders filled in, and each answer compared with the step's
 * `expected` and checked against openapi.json.
 */
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import { Totp } from '../../src/auth/totp.js';
import { Timestamp } from '../../src/clock/timestamp.js';
import { type Case, type CaseStep, differences } from './contract.js';
import { responseSchema, schemaErrors, valueErrors } from './schema.js';
import { seconds, type SeededPanel } from './seed.js';
import { bootstrapOf, servePanel } from './support.js';

export interface Answer {
  status: number;
  headers: Headers;
  bytes: Buffer;
  text: string;
}

/** A browser of one session: its cookie and its latest CSRF token. */
export class Client {
  /** The session's cookie, as the request sends it. */
  cookie: string | null = null;

  csrf: string | null = null;

  constructor(
    private readonly base: string,
    private readonly userAgent: string,
  ) {}

  /** Send a request; `raw` is a body of another type than JSON. */
  async send(step: CaseStep['request'], body?: unknown, raw?: { type: string; bytes: Buffer }): Promise<Answer> {
    const api = step.path.startsWith('/api/');
    const headers: Record<string, string> = {
      host: 'localhost',
      'user-agent': this.userAgent,
      ...(api ? { accept: 'application/json', 'x-requested-with': 'XMLHttpRequest' } : { accept: 'text/html,application/xhtml+xml' }),
      ...Object.fromEntries(Object.entries(step.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value])),
    };

    if (step.method !== 'GET' && step.csrf !== false && this.csrf !== null) {
      headers['x-csrf-token'] = this.csrf;
    }

    if (this.cookie !== null) {
      headers['cookie'] = this.cookie;
    }

    const payload = raw?.bytes ?? (body === undefined ? null : Buffer.from(JSON.stringify(body)));

    if (payload !== null) {
      headers['content-type'] = raw?.type ?? 'application/json';
    }

    const query = step.query === undefined ? '' : `?${new URLSearchParams(step.query).toString()}`;
    const answer = await new Promise<Answer>((resolve, reject) => {
      const outgoing = request(`${this.base}/shieldon${step.path}${query}`, { method: step.method, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const all = new Headers();

          for (let i = 0; i < res.rawHeaders.length; i += 2) {
            all.append(res.rawHeaders[i] ?? '', res.rawHeaders[i + 1] ?? '');
          }

          const bytes = Buffer.concat(chunks);
          resolve({ status: res.statusCode ?? 0, headers: all, bytes, text: bytes.toString('utf8') });
        });
      });
      outgoing.on('error', reject);
      outgoing.end(payload ?? undefined);
    });

    for (const cookie of answer.headers.getSetCookie()) {
      this.cookie = cookie.split(';')[0] ?? null;
    }

    this.remember(answer);

    return answer;
  }

  /** The latest CSRF token: a Session's, a new password's, or a shell's bootstrap. */
  private remember(answer: Answer): void {
    const type = answer.headers.get('content-type') ?? '';
    const found: unknown = type.startsWith('application/json')
      ? (JSON.parse(answer.text) as Record<string, unknown> | null)?.['csrf_token']
      : type.startsWith('text/html')
        ? (bootstrapOf(answer.text) as Record<string, unknown> | undefined)?.['csrfToken']
        : undefined;

    if (typeof found === 'string') {
      this.csrf = found;
    }
  }
}

/** A dot path into a body ("data.0.id"). */
function at(body: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | null)?.[key], body);
}

/** A request value with its placeholders filled in: `<capture:name>`, `<totp:name>`. */
function fill(value: unknown, captured: ReadonlyMap<string, unknown>, now: number): unknown {
  if (typeof value === 'string') {
    const placeholder = /^<(capture|totp):([A-Za-z0-9_]+)>$/.exec(value);

    if (placeholder !== null) {
      const captured_ = captured.get(placeholder[2] ?? '');

      return placeholder[1] === 'capture' ? captured_ : Totp.code(String(captured_), now);
    }

    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => fill(item, captured, now));
  }

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, captured, now)]));
  }

  return value;
}

/** The operations whose answer is a Pipeline, with its `stages`. */
const PIPELINES = new Set(['getPipeline', 'arrangePipeline', 'resetPipeline']);

/**
 * A step's `expected` as a port compares it: in a Pipeline's `stages`,
 * the description of a stage whose source is not "panel" (a built-in or
 * an app stage's) is the port's own wording, compared as `<ecosystem>`;
 * a component's is compared as recorded (README, "What is compared").
 */
export function portExpected(step: CaseStep): CaseStep {
  const body = step.expected.body as { stages?: unknown } | null | undefined;

  if (!PIPELINES.has(step.operationId) || typeof body !== 'object' || body === null || !Array.isArray(body.stages)) {
    return step;
  }

  const stages = (body.stages as Record<string, unknown>[]).map((stage) =>
    stage['source'] === 'panel' ? stage : { ...stage, description: '<ecosystem>' },
  );

  return { ...step, expected: { ...step.expected, body: { ...body, stages } } };
}

/** Where an answer breaks openapi.json: a status the operation does not document, a body that does not fit. */
function documentErrors(operationId: string, answer: Answer): string[] {
  const type = (answer.headers.get('content-type') ?? '').split(';')[0] ?? '';
  const schema = responseSchema(operationId, answer.status, type);

  if (schema === undefined) {
    return [`${operationId} does not document ${String(answer.status)}`];
  }

  if (type === 'text/html' && answer.status === 200) {
    return schemaErrors('ShellBootstrap', bootstrapOf(answer.text));
  }

  if (schema === null || answer.text === '') {
    return [];
  }

  return valueErrors(schema, JSON.parse(answer.text), operationId);
}

/**
 * A browser on `seeded`'s panel, with `username` signed in through the
 * API as a person would (none for a guest), and the clock at the seed's
 * time; `sudo` false signs in 20 minutes earlier. Problems go to `problems`.
 */
export async function signIn(seeded: SeededPanel, username: string | null, sudo = true, problems: string[] = []): Promise<Client> {
  const { seed, clock, panel } = seeded;
  const now = seconds(seed.now);
  const time = (): number => Timestamp.of(clock.now());
  const client = new Client(await servePanel(panel), seed.client.user_agent);
  const user = username === null ? undefined : seed.users.find((item) => item.username === username);

  if (user !== undefined && !sudo) {
    clock.set(now - 20 * 60);
  }

  await client.send({ method: 'GET', path: '/api/auth/session' });

  if (user !== undefined) {
    const login = await client.send({ method: 'POST', path: '/api/auth/login' }, { username: user.username, password: user.password });
    let state = (JSON.parse(login.text) as { state?: unknown }).state;

    if (state === 'two_factor') {
      const code = Totp.code(user.two_factor?.secret ?? '', time());
      const verified = await client.send({ method: 'POST', path: '/api/auth/two-factor' }, { code });
      state = (JSON.parse(verified.text) as { state?: unknown }).state;
    }

    if (state !== 'signed_in' && state !== 'two_factor_setup') {
      problems.push(`the actor ${user.username} did not sign in: ${login.text}`);
    }
  }

  clock.set(now);

  return client;
}

/**
 * What went wrong replaying `recorded` on `seeded`: an empty list when
 * every answer is as recorded. With `steps`, only the first `steps` of
 * its steps (a case whose later steps call an operation not served yet).
 */
export async function replay(recorded: Case, seeded: SeededPanel, steps = recorded.steps.length): Promise<string[]> {
  const { clock } = seeded;
  const time = (): number => Timestamp.of(clock.now());
  const problems: string[] = [];

  // The actor signs in through the API, as a person would.
  const client = await signIn(seeded, recorded.actor.user, recorded.actor.sudo !== false, problems);
  const captured = new Map<string, unknown>();

  for (const [index, step] of recorded.steps.slice(0, steps).entries()) {
    clock.advance(step.advance ?? 0);

    for (let round = 0; round < (step.repeat ?? 1); round++) {
      const body = step.request.body === undefined ? undefined : fill(step.request.body, captured, time());
      const answer = await client.send(step.request, body);
      const where = `step ${String(index + 1)} (${step.operationId})${step.repeat === undefined ? '' : `, round ${String(round + 1)}`}`;
      const bytes = step.expected.bytes;

      problems.push(...differences(portExpected(step), answer, answer.text).map((problem) => `${where}: ${problem}`));
      problems.push(...documentErrors(step.operationId, answer).map((problem) => `${where}: ${problem}`));

      if (
        bytes !== undefined &&
        (answer.bytes.length !== bytes.length || createHash('sha256').update(answer.bytes).digest('hex') !== bytes.sha256)
      ) {
        problems.push(`${where}: other bytes`);
      }

      for (const [name, path] of Object.entries(step.capture ?? {})) {
        captured.set(name, at(JSON.parse(answer.text), path));
      }
    }
  }

  return problems;
}
