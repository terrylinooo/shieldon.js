import { generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import type { EdgeHttp } from '../../src/contracts/edge-http.js';
import { EdgeResponse } from '../../src/edge/edge-response.js';
import type { EdgeRequest } from './scripted-edge-http.js';

/** An address group as the fake keeps it. */
export interface FakeAddressGroup {
  type: string;
  items: string[];
  capacity: number;
}

let keyPair: { privateKey: KeyObject; publicKey: KeyObject } | null = null;

/** An RSA key made once per run. */
function keys(): { privateKey: KeyObject; publicKey: KeyObject } {
  keyPair ??= generateKeyPairSync('rsa', { modulusLength: 2048 });

  return keyPair;
}

/**
 * Google's OAuth token endpoint for service accounts and the parts of the
 * Network Security API that GoogleAddressGroups uses, in memory, shaped
 * as the documentation shows them (PHP FakeGoogleCloud).
 *
 * The token endpoint checks the JWT's signature with the account's public
 * key and its claims. Items keep their order; each operation answers "not
 * done" `pendingPolls` times, then done, with `failWith` as its error.
 */
export class FakeGoogleCloud implements EdgeHttp {
  static readonly EMAIL = 'shieldon@acme-prod.iam.gserviceaccount.com';

  static readonly PROJECT = 'acme-prod';

  static readonly TOKEN = 'ya29.c.b0Aaekm1-access-token';

  /** Keyed by group name. */
  readonly groups: Record<string, FakeAddressGroup> = {
    'shieldon-v4': { type: 'IPV4', items: [], capacity: 10_000 },
    'shieldon-v6': { type: 'IPV6', items: [], capacity: 10_000 },
  };

  requests: EdgeRequest[] = [];

  /** The claims of every JWT exchanged. */
  readonly assertions: Record<string, unknown>[] = [];

  pendingPolls = 1;

  failWith: string | null = null;

  expiresIn = 3599;

  private readonly operations = new Map<string, number>();

  /** The service account's JSON key, with a private key made once per run. */
  static serviceAccountKey(project: string | null = FakeGoogleCloud.PROJECT): string {
    const key: Record<string, string> = {
      type: 'service_account',
      private_key_id: 'abc123',
      private_key: keys().privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
      client_email: FakeGoogleCloud.EMAIL,
      client_id: '1234567890',
      token_uri: 'https://evil.example/token',
    };

    return JSON.stringify(project === null ? key : { type: key['type'], project_id: project, ...key });
  }

  /** The items of the group `name`. */
  items(name: string): string[] {
    return this.group(name).items;
  }

  /** "METHOD path" of every request but the sign-ins. */
  calls(): string[] {
    return this.requests
      .filter((request) => request.url.startsWith('https://networksecurity.googleapis.com/'))
      .map((request) => `${request.method} ${new URL(request.url).pathname.slice('/v1/'.length)}`);
  }

  /** The group `name`, which the fake holds. */
  group(name: string): FakeAddressGroup {
    const group = this.groups[name];

    if (group === undefined) {
      throw new Error(`No address group ${name}.`);
    }

    return group;
  }

  signIns(): number {
    return this.assertions.length;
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
    if (url === 'https://oauth2.googleapis.com/token') {
      return this.token(body);
    }

    if (headers['Authorization'] !== `Bearer ${FakeGoogleCloud.TOKEN}`) {
      return FakeGoogleCloud.error(401, 'UNAUTHENTICATED', 'Request had invalid authentication credentials.');
    }

    // The raw path: URL would resolve the dots of a path like "operations/../x".
    const path = url.slice('https://networksecurity.googleapis.com/v1/'.length).split('?')[0] ?? '';
    const prefix = `projects/${FakeGoogleCloud.PROJECT}/locations/global/`;
    const group = new RegExp(`^${prefix}addressGroups/([^/:]+)(:\\w+)?$`).exec(path);

    if (group !== null) {
      const name = group[1] ?? '';

      if (!Object.hasOwn(this.groups, name)) {
        return FakeGoogleCloud.error(404, 'NOT_FOUND', `Resource '${path}' was not found`);
      }

      const action = `${method} ${group[2] ?? ''}`;

      switch (action) {
        case 'GET ':
          return this.describe(name);
        case 'POST :addItems':
          return this.change(name, body, true);
        case 'POST :removeItems':
          return this.change(name, body, false);
        default:
          return FakeGoogleCloud.error(404, 'NOT_FOUND', 'no such method');
      }
    }

    if (method === 'GET' && new RegExp(`^${prefix}operations/(.+)$`).test(path)) {
      return this.operation(path);
    }

    return FakeGoogleCloud.error(404, 'NOT_FOUND', 'no such path');
  }

  private token(body: string): EdgeResponse {
    const form = new URLSearchParams(body);
    const jwt = (form.get('assertion') ?? '').split('.');

    if (form.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:jwt-bearer' || jwt.length !== 3) {
      return new EdgeResponse(400, '{"error": "invalid_grant", "error_description": "Invalid grant"}');
    }

    const [header = '', claims = '', signature = ''] = jwt;
    const decode = (part: string): Buffer => Buffer.from(part, 'base64url');
    const valid = verify('RSA-SHA256', Buffer.from(`${header}.${claims}`), keys().publicKey, decode(signature));

    if (!valid || decode(header).toString() !== '{"alg":"RS256","typ":"JWT"}') {
      return new EdgeResponse(400, '{"error": "invalid_grant", "error_description": "Invalid JWT Signature."}');
    }

    this.assertions.push(JSON.parse(decode(claims).toString()) as Record<string, unknown>);

    return new EdgeResponse(
      200,
      JSON.stringify({ access_token: FakeGoogleCloud.TOKEN, expires_in: this.expiresIn, token_type: 'Bearer' }),
    );
  }

  private describe(name: string): EdgeResponse {
    const group = this.group(name);
    const json: Record<string, unknown> = {
      name: `projects/${FakeGoogleCloud.PROJECT}/locations/global/addressGroups/${name}`,
      createTime: '2026-12-01T00:00:00.000000Z',
      updateTime: '2026-12-01T00:00:00.000000Z',
      type: group.type,
      capacity: group.capacity,
      purpose: ['CLOUD_ARMOR'],
      selfLink: `https://networksecurity.googleapis.com/v1/projects/${FakeGoogleCloud.PROJECT}/locations/global/addressGroups/${name}`,
    };

    if (group.items.length > 0) {
      json['items'] = group.items;
    }

    return new EdgeResponse(200, JSON.stringify(json));
  }

  private change(name: string, body: string, add: boolean): EdgeResponse {
    const group = this.group(name);

    for (const item of (JSON.parse(body) as { items?: string[] }).items ?? []) {
      group.items = add ? [...group.items, item] : group.items.filter((held) => held !== item);
    }

    const operation = `projects/${FakeGoogleCloud.PROJECT}/locations/global/operations/operation-${String(this.operations.size + 1)}`;
    this.operations.set(operation, this.pendingPolls);

    return this.operationAnswer(operation);
  }

  private operation(name: string): EdgeResponse {
    const left = this.operations.get(name);

    if (left === undefined) {
      return FakeGoogleCloud.error(404, 'NOT_FOUND', 'operation not found');
    }

    this.operations.set(name, left - 1);

    return this.operationAnswer(name);
  }

  private operationAnswer(name: string): EdgeResponse {
    const json: Record<string, unknown> = {
      name,
      metadata: { '@type': 'type.googleapis.com/google.cloud.common.OperationMetadata', verb: 'update' },
    };

    if ((this.operations.get(name) ?? 0) <= 0) {
      json['done'] = true;

      if (this.failWith === null) {
        json['response'] = { '@type': 'type.googleapis.com/google.cloud.networksecurity.v1.AddressGroup' };
      } else {
        json['error'] = { code: 9, message: this.failWith };
      }
    }

    return new EdgeResponse(200, JSON.stringify(json));
  }

  static error(status: number, code: string, message: string): EdgeResponse {
    return new EdgeResponse(status, JSON.stringify({ error: { code: status, message, status: code } }));
  }
}
