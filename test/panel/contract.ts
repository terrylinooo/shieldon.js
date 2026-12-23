/*
 * Reading the contract's cases and comparing an answer with what a step
 * expects, as contracts/panel/README.md ("What is compared") says.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootstrapOf, contract } from './support.js';

export interface CaseStep {
  operationId: string;
  request: {
    method: string;
    path: string;
    query?: Record<string, string>;
    headers?: Record<string, string>;
    body?: unknown;
    multipart?: Record<string, unknown>;
    csrf?: boolean;
  };
  advance?: number;
  repeat?: number;
  capture?: Record<string, string>;
  expected: {
    status: number;
    headers: Record<string, string>;
    body?: unknown;
    html?: { bootstrap: unknown };
    bytes?: { sha256: string; length: number };
    empty?: boolean;
  };
}

export interface Case {
  operationId: string;
  variant: string;
  description: string;
  actor: { user: string | null; sudo?: boolean };
  steps: CaseStep[];
}

export function readCase(name: string): Case {
  return JSON.parse(readFileSync(join(contract, 'cases', `${name}.json`), 'utf8')) as Case;
}

/** The headers a case compares. */
const LISTED = [
  'content-type',
  'location',
  'cache-control',
  'x-robots-tag',
  'x-content-type-options',
  'x-frame-options',
  'content-security-policy',
  'retry-after',
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
];

function normalize(name: string, value: string): string {
  switch (name) {
    case 'content-type':
      return (value.split(';')[0] ?? '').trim().toLowerCase();
    case 'location': {
      const url = new URL(value, 'http://localhost');

      return url.pathname + url.search;
    }
    case 'cache-control':
      return value
        .split(',')
        .map((directive) => directive.trim().toLowerCase())
        .sort()
        .join(', ');
    case 'content-security-policy':
      return value
        .split(',')
        .map((policy) => policy.trim())
        .sort()
        .join(', ');
    default:
      return value;
  }
}

/** Whether `actual` matches an expected value, placeholders included. */
export function matches(expected: unknown, actual: unknown): boolean {
  // `<any>` and `<ecosystem>` match any value; `<any:string|null>` (or `<ecosystem:...>`) one of those types.
  const placeholder = typeof expected === 'string' ? /^<(?:any|ecosystem)(?::([a-z|]+))?>$/.exec(expected) : null;

  if (placeholder !== null) {
    const types = placeholder[1];

    if (types === undefined) {
      return true;
    }

    return types
      .split('|')
      .some((type) => {
        switch (type) {
          case 'null':
            return actual === null;
          case 'array':
            return Array.isArray(actual);
          case 'object':
            return typeof actual === 'object' && actual !== null && !Array.isArray(actual);
          case 'integer':
            return Number.isInteger(actual);
          default:
            return typeof actual === type;
        }
      });
  }

  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length && expected.every((item, i) => matches(item, actual[i]));
  }

  if (typeof expected === 'object' && expected !== null) {
    if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) {
      return false;
    }

    const keys = Object.keys(expected).sort();

    return (
      JSON.stringify(keys) === JSON.stringify(Object.keys(actual).sort()) &&
      keys.every((key) => matches((expected as Record<string, unknown>)[key], (actual as Record<string, unknown>)[key]))
    );
  }

  return expected === actual;
}

/** What an answer does differently from a step's `expected`: an empty list when it matches. */
export function differences(step: CaseStep, response: { status: number; headers: Headers }, text: string): string[] {
  const { expected } = step;
  const found: string[] = [];
  const status = response.status;
  const contentType = normalize('content-type', response.headers.get('content-type') ?? '');
  const shellOrLogo = status === 200 && (contentType === 'text/html' || contentType.startsWith('image/'));

  if (status !== expected.status) {
    found.push(`status ${String(status)}, expected ${String(expected.status)}`);
  }

  for (const name of LISTED) {
    const ignored =
      (name === 'content-type' && (text === '' || (status >= 300 && status < 400))) ||
      (name.startsWith('x-ratelimit-') && status !== 429) ||
      (['cache-control', 'x-robots-tag', 'x-content-type-options'].includes(name) && !shellOrLogo);
    const value = response.headers.get(name);
    const want = expected.headers[name];

    if (ignored && want === undefined) {
      continue;
    }

    if (want === undefined ? value !== null : value === null || normalize(name, value) !== want) {
      found.push(`${name}: ${String(value)}, expected ${String(want)}`);
    }
  }

  if (expected.html !== undefined && !matches(expected.html.bootstrap, bootstrapOf(text))) {
    found.push(`bootstrap ${JSON.stringify(bootstrapOf(text))}`);
  }

  if (expected.body !== undefined && !matches(expected.body, JSON.parse(text))) {
    found.push(`body ${text}`);
  }

  if (expected.empty === true && text !== '') {
    found.push(`a body, expected none: ${text}`);
  }

  return found;
}
