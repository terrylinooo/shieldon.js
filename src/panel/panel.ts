import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logo } from '../branding/logo.js';
import { SystemClock } from '../clock/system-clock.js';
import type { AccountStore } from './account-store.js';
import type { Clock } from '../contracts/clock.js';
import type { LogoStore } from './logo-store.js';
import type { SessionStore } from './session-store.js';
import { InvalidArgumentError } from '../errors.js';
import { VisitorFactory } from '../http/visitor-factory.js';
import { describeRequest, requestPath, requestUrl } from '../middleware/request.js';
import { asciiLower } from '../support/php.js';
import type { Account } from './account.js';
import { Accounts } from './accounts.js';
import { InMemorySessionStore } from './in-memory-session-store.js';
import { KeyedSecretBox } from './keyed-secret-box.js';
import { PanelAssets } from './panel-assets.js';
import { PasswordHasher } from './password-hasher.js';
import { type PanelSession, Sessions } from './sessions.js';
import { type LogoState, shellHtml } from './shell.js';
import { allowHeader, dispatch, type Operation, type OperationMethod } from './operations.js';

/** How the admin panel works (README "Admin panel (preview)"). */
export interface PanelOptions {
  /**
   * A random secret of the app's, at least 32 characters, that seals what
   * the panel stores encrypted (the accounts' TOTP secrets): keep it out
   * of the code and never change it lightly. `openssl rand -base64 32`
   * makes one.
   */
  secretKey: string;
  /** The panel's own accounts: create the first Owner with `npx shieldon admin create`. */
  accounts: AccountStore;
  /** Where sessions are kept: this process's memory by default (InMemorySessionStore). */
  sessions?: SessionStore;
  /** The uploaded logo: none by default (the upload comes in a later stage). */
  logos?: LogoStore;
  /** The panel's path: "/shieldon" by default; never "/" or empty. */
  path?: string;
  /** Minutes a sign-in lasts without a request: 30 by default. */
  sessionMinutes?: number;
  /**
   * Whether the session cookie is Secure. By default it is when the
   * request came over TLS; behind a proxy that ends TLS, set it to true.
   */
  secureCookie?: boolean;
  /** The session cookie's name: "shieldon_panel_session" by default. */
  cookieName?: string;
  /**
   * Builds the client's address from the request, trusted proxies
   * included: give the firewall's own VisitorFactory, so the panel and the
   * firewall see the same client. The socket's address by default.
   */
  visitors?: VisitorFactory;
  /** Hashes the passwords: PBKDF2-HMAC-SHA256 with 600000 iterations by default. */
  hasher?: PasswordHasher;
  clock?: Clock;
  /** The server's locale ("en", "zh_TW"): the shell's language, and the frontend's until one is picked. "en" by default. */
  locale?: string;
  /** The site's name, the alt text of a custom logo: "Shieldon" by default. */
  appName?: string;
  /** The page's Content-Security-Policy nonce, if the site sends one. */
  nonce?: (req: IncomingMessage) => string | null | undefined;
}

/** An answer, written once the session is saved. */
interface Reply {
  status: number;
  headers: Readonly<Record<string, string>>;
  body: string | Uint8Array;
}

/** What an operation's handler is given: the request, its session and who is signed in (null for a guest). */
interface PanelContext {
  req: IncomingMessage;
  session: PanelSession;
  actor: Account | null;
}

type PanelHandler = (context: PanelContext) => Promise<Reply>;

/** The SPA's pages besides the dashboard (`getShellPage`'s pattern). */
const PAGE =
  /^(rules|logs|components|components\/about|edge|edge\/[a-z]+|edge\/blocklist\/[a-z]+|edge\/ranges\/[a-z]+|settings|system|users|api-keys|api-docs|api-docs\/mcp|approvals|audit|account)$/;

const PATH = /^(?:\/[A-Za-z0-9._~-]+)+$/;

const COOKIE_NAME = /^[A-Za-z0-9_-]{1,64}$/;

const FRAME_ANCESTORS = "frame-ancestors 'none'";

/** The logo's own policy, so an SVG opened directly runs nothing. */
const LOGO_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

const STATUS_TEXT: Readonly<Record<number, string>> = {
  404: 'Not Found',
  405: 'Method Not Allowed',
};

function json(status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): Reply {
  return { status, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) };
}

/**
 * The types of an Accept header, the most wanted first, as Symfony's
 * `Request::getAcceptableContentTypes()` lists them: sorted by `q` (1 by
 * default), the order of the header among equals; a type given twice
 * counts where it was given last.
 */
export function acceptableTypes(accept: string): string[] {
  const types = new Map<string, { q: number; index: number }>();

  for (const [index, item] of accept.split(',').entries()) {
    const [value = '', ...parameters] = item.split(';').map((part) => part.trim());
    const q = parameters.find((parameter) => /^q\s*=/i.test(parameter))?.replace(/^q\s*=\s*/i, '');

    if (value !== '') {
      types.delete(value);
      types.set(value, { q: q === undefined ? 1 : Number.parseFloat(q) || 0, index });
    }
  }

  return [...types.entries()].sort(([, a], [, b]) => b.q - a.q || a.index - b.index).map(([type]) => type);
}

/**
 * Whether the client expects JSON rather than a page, as Laravel's
 * `expectsJson()` decides: an XMLHttpRequest (not a PJAX one) whose most
 * wanted type is anything, or a most wanted type of JSON.
 */
export function expectsJson(req: IncomingMessage): boolean {
  const first = acceptableTypes(req.headers.accept ?? '')[0];
  // Symfony compares X-Requested-With exactly; Laravel's pjax() is PHP's
  // `== true`: any value but none, "" and "0".
  const ajax = req.headers['x-requested-with'] === 'XMLHttpRequest';
  const pjax = req.headers['x-pjax'];
  const anything = first === undefined || first === '*/*' || first === '*';
  const json = first !== undefined && (asciiLower(first).includes('/json') || asciiLower(first).includes('+json'));

  return (ajax && (pjax === undefined || pjax === '' || pjax === '0') && anything) || json;
}

/** An error answer: JSON for a client that expects it, a bare page otherwise. */
function error(req: IncomingMessage, status: number, headers: Readonly<Record<string, string>> = {}): Reply {
  if (expectsJson(req)) {
    return json(status, { message: '' }, headers);
  }

  const text = STATUS_TEXT[status] ?? 'Error';

  return {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers },
    body: `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${text}</title></head>\n<body><p>${String(status)} ${text}</p></body>\n</html>\n`,
  };
}

/**
 * The admin panel: the HTML shell of its frontend, the frontend's built
 * files and the logo, under one path (the contract in
 * contracts/panel). Mount it with shieldonPanelHandler() or
 * shieldonPanelMiddleware().
 *
 * Every answer under the panel's path carries `X-Frame-Options: DENY`
 * and `Content-Security-Policy: frame-ancestors 'none'`, beside any policy
 * the app set already. A guest who asks for a page is sent to the login
 * page; one who asks for JSON gets 401.
 */
export class Panel {
  /** The panel's path, without a trailing slash. */
  readonly path: string;

  readonly accounts: Accounts;

  /** Seals what the panel stores encrypted, under `secretKey`. */
  readonly secrets: KeyedSecretBox;

  readonly assets: PanelAssets;

  private readonly sessions: Sessions;

  private readonly logos: LogoStore | null;

  private readonly visitors: VisitorFactory;

  private readonly locale: string;

  private readonly appName: string;

  private readonly files = new Map<string, Promise<Buffer>>();

  /**
   * The contract's operations the panel serves, in the order they are
   * tried: getShellPage, the catch-all, last.
   *
   * @internal
   */
  readonly operations: readonly Operation<PanelHandler>[] = [
    {
      operationId: 'getLoginPage',
      method: 'GET',
      path: '/login',
      auth: 'guest',
      matches: (page) => page === 'login',
      handler: ({ req, session }) => this.shell(req, session, null),
    },
    {
      operationId: 'getLogo',
      method: 'GET',
      path: '/logo',
      auth: 'signed_in',
      matches: (page) => page === 'logo',
      handler: ({ req }) => this.logo(req),
    },
    {
      operationId: 'getShellHome',
      method: 'GET',
      path: '/',
      auth: 'signed_in',
      matches: (page) => page === '',
      handler: ({ req, session, actor }) => this.shell(req, session, actor),
    },
    {
      operationId: 'getShellPage',
      method: 'GET',
      path: '/{page}',
      auth: 'signed_in',
      matches: (page) => PAGE.test(page),
      handler: ({ req, session, actor }) => this.shell(req, session, actor),
    },
  ];

  /**
   * @throws {InvalidArgumentError} when an option is malformed: the secret
   *   key shorter than 32 characters, the path not a path, the session
   *   minutes not a whole number of at least 1, the cookie name not a token.
   * @throws {RuntimeError} when the frontend's built files are missing.
   */
  constructor(
    private readonly options: PanelOptions,
    assets: PanelAssets = new PanelAssets(),
  ) {
    this.path = options.path ?? '/shieldon';
    const minutes = options.sessionMinutes ?? 30;
    const cookieName = options.cookieName ?? 'shieldon_panel_session';
    const clock = options.clock ?? new SystemClock();

    if (!PATH.test(this.path)) {
      throw new InvalidArgumentError(
        `The panel's path must be a path such as "/shieldon", without a trailing slash, "${this.path}" given.`,
      );
    }

    if (!Number.isSafeInteger(minutes) || minutes < 1) {
      throw new InvalidArgumentError('The session minutes must be a whole number of at least 1.');
    }

    if (!COOKIE_NAME.test(cookieName)) {
      throw new InvalidArgumentError('The cookie name must be 1 to 64 letters, digits, dashes or underscores.');
    }

    this.secrets = new KeyedSecretBox(options.secretKey);
    this.accounts = new Accounts(options.accounts, options.hasher ?? new PasswordHasher(), clock);
    this.assets = assets;
    this.logos = options.logos ?? null;
    this.visitors = options.visitors ?? new VisitorFactory();
    this.locale = options.locale ?? 'en';
    const appName = options.appName?.trim() ?? '';
    this.appName = appName === '' ? 'Shieldon' : appName;
    this.sessions = new Sessions({
      store: options.sessions ?? new InMemorySessionStore(),
      clock,
      cookieName,
      path: this.path,
      lifetimeMinutes: minutes,
      secureCookie: options.secureCookie ?? null,
    });
  }

  /** The client's address, as the panel records it: the visitor factory's, trusted proxies included. */
  clientIp(req: IncomingMessage): string {
    return this.visitors.fromRequest(describeRequest(req, null)).ip;
  }

  /**
   * Answer a request under the panel's path. Resolves to false, without
   * answering, for a request outside it.
   *
   * The built files come first (they are not an operation of the
   * contract, and need no session); every other request goes to the
   * operation of `operations` its method and path name, through one
   * order: the session, who is signed in, the operation's
   * `x-shieldon-auth`, its handler, the session saved.
   */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const path = requestPath(req);

    if (path !== this.path && !path.startsWith(`${this.path}/`)) {
      return false;
    }

    const rest = path.slice(this.path.length + 1);
    const method = req.method ?? 'GET';

    res.setHeader('X-Frame-Options', 'DENY');
    res.appendHeader('Content-Security-Policy', FRAME_ANCESTORS);

    if (rest.startsWith(PanelAssets.PREFIX.slice(1))) {
      const reading = method === 'GET' || method === 'HEAD';
      this.send(req, res, reading ? await this.asset(req, rest.slice(PanelAssets.PREFIX.length - 1)) : this.notAllowed(req, ['GET']));

      return true;
    }

    // Laravel matches a route with its trailing slashes trimmed: /shieldon/rules/ is /shieldon/rules.
    const route = dispatch(this.operations, method, rest.replace(/\/+$/, ''));

    if (route === null) {
      this.send(req, res, error(req, 404));

      return true;
    }

    if ('allow' in route) {
      this.send(req, res, this.notAllowed(req, route.allow));

      return true;
    }

    const operation = route.found;
    const session = await this.sessions.start(req);
    const actor = await this.actor(session);
    let reply: Reply;

    if (operation.auth !== 'guest' && actor === null) {
      reply = expectsJson(req)
        ? json(401, { message: 'Unauthenticated.', reason: 'unauthenticated' })
        : { status: 302, headers: { Location: `${this.path}/login` }, body: '' };
    } else {
      reply = await operation.handler({ req, session, actor });
    }

    await this.sessions.save(session, req, res);
    this.send(req, res, reply);

    return true;
  }

  /**
   * The signed-in account, or null for a guest: a session whose account
   * is gone, or whose password changed since it signed in (the
   * fingerprint it keeps no longer matches, whichever process or command
   * changed it), is a guest's from then on.
   */
  private async actor(session: PanelSession): Promise<Account | null> {
    const account = session.accountId === null ? null : await this.accounts.find(session.accountId);

    if (account === null || !session.matchesFingerprint(await this.accounts.fingerprint(account))) {
      if (session.accountId !== null) {
        session.signOut();
      }

      return null;
    }

    return account;
  }

  private async shell(req: IncomingMessage, session: PanelSession, actor: Account | null): Promise<Reply> {
    const logo: LogoState =
      actor === null ? { url: null, custom: false, max_bytes: Logo.MAX_BYTES } : await this.logoState();

    return {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, private',
        'X-Robots-Tag': 'noindex, nofollow',
      },
      body: shellHtml({
        assets: this.assets,
        assetsUrl: this.path + PanelAssets.PREFIX,
        nonce: this.options.nonce?.(req) ?? null,
        bootstrap: {
          basePath: this.path,
          apiPath: `${this.path}/api`,
          csrfToken: session.csrfToken,
          locale: this.locale,
          appName: this.appName,
          logo,
          auth: 'shieldon',
        },
      }),
    };
  }

  private async logoState(): Promise<LogoState> {
    const logo = (await this.logos?.get()) ?? null;

    return {
      url: logo === null ? null : `${this.path}/logo?v=${logo.version()}`,
      custom: logo !== null,
      max_bytes: Logo.MAX_BYTES,
    };
  }

  private async logo(req: IncomingMessage): Promise<Reply> {
    const logo = (await this.logos?.get()) ?? null;

    if (logo === null) {
      return error(req, 404);
    }

    const version = new URL(requestUrl(req), 'http://localhost').searchParams.get('v');

    return {
      status: 200,
      headers: {
        'Content-Type': logo.mimeType(),
        'Content-Disposition': `inline; filename="logo.${logo.format}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': LOGO_CSP,
        'Cache-Control': version === logo.version() ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      },
      body: logo.bytes,
    };
  }

  /** A built file: those with a hash in their name are cached for good, the favicons for an hour. */
  private async asset(req: IncomingMessage, name: string): Promise<Reply> {
    const asset = this.assets.find(name);

    if (asset === null) {
      return error(req, 404);
    }

    let bytes = this.files.get(asset.file);

    if (bytes === undefined) {
      bytes = readFile(asset.file);
      this.files.set(asset.file, bytes);
      // A read that failed is tried again next time.
      bytes.catch(() => this.files.delete(asset.file));
    }

    return {
      status: 200,
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': asset.immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
      body: await bytes,
    };
  }

  private notAllowed(req: IncomingMessage, methods: readonly OperationMethod[]): Reply {
    return error(req, 405, { Allow: allowHeader(methods) });
  }

  private send(req: IncomingMessage, res: ServerResponse, reply: Reply): void {
    res.statusCode = reply.status;

    for (const [name, value] of Object.entries(reply.headers)) {
      if (name === 'Content-Security-Policy') {
        res.appendHeader(name, value);
      } else {
        res.setHeader(name, value);
      }
    }

    const body = typeof reply.body === 'string' ? Buffer.from(reply.body, 'utf8') : reply.body;
    res.setHeader('Content-Length', String(body.length));
    res.end(req.method === 'HEAD' ? undefined : body);
  }
}
