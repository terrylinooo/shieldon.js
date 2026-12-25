import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logo } from '../branding/logo.js';
import { SystemClock } from '../clock/system-clock.js';
import type { AccountStore } from './account-store.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import type { LogoStore } from './logo-store.js';
import type { SessionStore } from './session-store.js';
import { InvalidArgumentError } from '../errors.js';
import { VisitorFactory } from '../http/visitor-factory.js';
import { describeRequest, requestPath, requestUrl } from '../middleware/request.js';
import { InMemoryCounterStore } from '../storage/in-memory-counter-store.js';
import { AccountApi } from './account-api.js';
import { Accounts } from './accounts.js';
import { AuthApi } from './auth-api.js';
import { Audit, type PanelHandler } from './context.js';
import { InMemorySessionStore } from './in-memory-session-store.js';
import { InMemoryTwoFactorPolicyStore } from './in-memory-two-factor-policy-store.js';
import { KeyedSecretBox } from './keyed-secret-box.js';
import type { PanelAuditStore } from './panel-audit.js';
import { InMemoryAuditStore } from './in-memory-audit-store.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import type { AppRoutes } from '../contracts/app-routes.js';
import type { ComponentRepository } from '../contracts/component-repository.js';
import type { TrapFile } from '../honeypot/trap-file.js';
import type { TrapSet } from '../honeypot/trap-set.js';
import { InMemoryComponentRepository } from '../storage/in-memory-component-repository.js';
import { ArrangedPipeline } from '../pipeline/arranged-pipeline.js';
import { BuiltinStageFactory } from '../pipeline/builtin-stage-factory.js';
import { PipelineCatalog } from '../pipeline/pipeline-catalog.js';
import { StageRegistry } from '../pipeline/stage-registry.js';
import { SettingsLoader } from '../settings/settings-loader.js';
import { ComponentsApi } from './components-api.js';
import { EdgeApi } from './edge-api.js';
import { type EdgeRangesSource, LoadedEdgeRanges } from './edge-ranges-source.js';
import { PanelPipeline } from './panel-pipeline.js';
import type { EdgeStateRepository } from '../contracts/edge-state-repository.js';
import type { LogRepository } from '../contracts/log-repository.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import type { SecretBox } from '../contracts/secret-box.js';
import type { SettingsRepository } from '../contracts/settings-repository.js';
import { FetchEdgeHttp } from '../edge/fetch-edge-http.js';
import type { InspectionPipeline } from '../inspection/inspection-pipeline.js';
import type { Stage } from '../inspection/stage.js';
import type { SettingsTree } from '../settings/settings.js';
import { InMemoryEdgeStateRepository } from '../storage/in-memory-edge-state-repository.js';
import { InMemoryLogRepository } from '../storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../storage/in-memory-rule-repository.js';
import { InMemorySettingsRepository } from '../storage/in-memory-settings-repository.js';
import { AdminApi } from './admin-api.js';
import { FirewallApi } from './firewall-api.js';
import { PanelEdge } from './panel-edge.js';
import { PanelSettings } from './panel-settings.js';
import { SettingsApi } from './settings-api.js';
import { type PanelStorage, type PanelSystemOptions, SystemApi } from './system-api.js';
import { PanelAssets } from './panel-assets.js';
import { type PanelActor, PanelAuth } from './panel-auth.js';
import { PasswordHasher } from './password-hasher.js';
import { error, expectsJson, json, type Reply } from './replies.js';
import { type PanelSession, Sessions } from './sessions.js';
import { type LogoState, shellHtml } from './shell.js';
import { allowHeader, dispatch, operation, type Operation, type OperationMethod, type PathParams } from './operations.js';
import { LoginThrottle, RouteThrottle, WindowCounter } from './throttle.js';
import { TwoFactor } from './two-factor.js';
import type { TwoFactorPolicyStore } from './two-factor-policy-store.js';

export { acceptableTypes, expectsJson } from './replies.js';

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
  /**
   * The roles that must use two-factor authentication: none by default
   * (InMemoryTwoFactorPolicyStore). Give a SqlTwoFactorPolicyStore to keep
   * it beside the accounts.
   */
  twoFactorPolicy?: TwoFactorPolicyStore;
  /**
   * The counters of the sign-in throttle and the routes' rate limits: this
   * process's memory by default. Give a shared store (SqlCounterStore, a
   * CacheCounterStore) when the app runs as several processes.
   */
  counters?: CounterStore;
  /**
   * The audit log: who signed in, and who changed what. This process's
   * memory by default (InMemoryAuditStore); give a SqlAuditStore to keep it
   * beside the accounts.
   *
   * @experimental Until the panel's audit log is complete: it may change in a minor release.
   */
  audit?: PanelAuditStore;
  /** The firewall's allows and bans, as the firewall reads them: this process's memory by default. */
  rules?: RuleRepository;
  /** The firewall's log: none is shown by default (an empty InMemoryLogRepository). */
  logs?: LogRepository;
  /**
   * The settings stored at run time, as the firewall reads them: this
   * process's memory by default. With an ArrangedPipeline, the panel reads
   * the pipeline's own settings: leave this out, or give the same store.
   */
  settings?: SettingsRepository;
  /**
   * The app's static settings (the PHP package's config/shieldon.php), laid
   * over the defaults object by object: what the panel shows as each
   * setting's default, and in force where nothing is stored. With an
   * ArrangedPipeline they are its SettingsLoader's: leave this out.
   */
  staticSettings?: SettingsTree;
  /** Opens the stored credentials (edge.providers.*): a KeyedSecretBox under `secretKey` by default. */
  settingsSecrets?: SecretBox;
  /** What each edge firewall last synced: this process's memory by default. */
  edgeState?: EdgeStateRepository;
  /** The edge firewalls' HTTP client, for the System page's network checks: fetch() by default. */
  edgeHttp?: EdgeHttp;
  /**
   * The firewall's pipeline. An ArrangedPipeline (what
   * `Shieldon.panelOptions()` gives) runs what the Rule components page
   * shows and stores: its stages, components, settings, honeypot traps and
   * routes are the panel's. An InspectionPipeline built by hand is only
   * described: its stages are the configuration the page shows, but the
   * page's order and switches do not reach it, and the System page warns
   * so. None by default (the page then reaches no firewall either).
   */
  pipeline?: ArrangedPipeline | InspectionPipeline;
  /**
   * For a pipeline built by hand only (with an ArrangedPipeline, the
   * panel reads its own): the components the app builds ComponentStages
   * from, listed on the Rule components page and the dashboard. None by
   * default (an empty InMemoryComponentRepository).
   */
  components?: ComponentRepository;
  /** For a pipeline built by hand only: the honeypot's traps, for the dry run. None by default (the honeypot then lets every request through). */
  traps?: TrapFile | TrapSet;
  /** For a pipeline built by hand only: the app's routes, which win over a scanner probe's pattern, for the probe tester and the dry run. None by default. */
  routes?: AppRoutes;
  /**
   * The edge networks' ranges the Edge page lists: the ones Shieldon
   * ships by default; give `new LoadedEdgeRanges(dir)` when the firewall
   * loads refreshed ones from `dir`.
   *
   * @experimental Until the panel edits the ranges: it may change in a minor release.
   */
  edgeRanges?: EdgeRangesSource;
  /**
   * The trusted-proxy preset shown on the Edge page: by default the edge
   * `visitors` was built for (VisitorFactory.forEdge()), none for any
   * other factory. Give the firewall's own `visitors` rather than this,
   * so the page shows the preset that decides the client IP.
   */
  trustedProxy?: string | null;
  /** How the app was set up, for the System page. */
  system?: PanelSystemOptions;
}

/** Where a store the panel was given keeps its data, by its class: Shieldon's in-memory stores are one process's. */
function storageOf(id: PanelStorage['id'], type: PanelStorage['type'], store: object, config: string): PanelStorage {
  const constructor = store.constructor as { name?: unknown } | undefined;
  const name = typeof constructor?.name === 'string' && constructor.name !== '' ? constructor.name : 'unknown';

  return name.startsWith('InMemory')
    ? // This process's memory, as a cache store is: the System page's words for one process.
      { id, type: 'cache', store: 'memory', driver: 'memory', table: null, class: null, status: 'single_server', config }
    : { id, type, store: null, driver: null, table: null, class: name, status: 'custom', config };
}

/** The SPA's pages besides the dashboard (`getShellPage`'s pattern). */
const PAGE =
  'rules|logs|components|components/about|edge|edge/[a-z]+|edge/blocklist/[a-z]+|edge/ranges/[a-z]+|settings|system|users|api-keys|api-docs|api-docs/mcp|approvals|audit|account';

const PATH = /^(?:\/[A-Za-z0-9._~-]+)+$/;

const COOKIE_NAME = /^[A-Za-z0-9_-]{1,64}$/;

const FRAME_ANCESTORS = "frame-ancestors 'none'";

/** The logo's own policy, so an SVG opened directly runs nothing. */
const LOGO_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

/** The largest request body read: far more than any operation's JSON. */
const MAX_BODY = 1024 * 1024;

/** One header of a request, the first if it came twice. */
function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];

  return Array.isArray(value) ? value[0] : value;
}

/**
 * The JSON object of a request's body, as Laravel's `$request->all()`
 * reads it: empty without a body, for another type than JSON, or for
 * JSON that is not an object. Null when the body is larger than MAX_BODY.
 */
async function readInput(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  if (req.method === 'GET' || req.method === 'HEAD' || !/[/+]json\b/i.test(header(req, 'content-type') ?? '')) {
    return {};
  }

  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;

    if (size > MAX_BODY) {
      return null;
    }

    chunks.push(chunk);
  }

  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));

    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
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

  private readonly auth: PanelAuth;

  private readonly routeThrottle: RouteThrottle;

  private readonly logos: LogoStore | null;

  private readonly visitors: VisitorFactory;

  private readonly locale: string;

  private readonly appName: string;

  private readonly files = new Map<string, Promise<Buffer>>();

  /**
   * The contract's operations the panel serves, in the order they are
   * tried: getShellPage, the catch-all, last. Each has the contract's
   * method, path, `x-shieldon-auth`, `x-shieldon-permission`,
   * `x-shieldon-sudo` and `x-shieldon-throttle` (a test holds them to
   * openapi.json); Panel.handle() checks them before the handler runs.
   *
   * @internal
   */
  readonly operations: readonly Operation<PanelHandler>[];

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
    const sessionStore = options.sessions ?? new InMemorySessionStore();
    this.sessions = new Sessions({
      store: sessionStore,
      clock,
      cookieName,
      path: this.path,
      lifetimeMinutes: minutes,
      secureCookie: options.secureCookie ?? null,
    });
    const policy = options.twoFactorPolicy ?? new InMemoryTwoFactorPolicyStore();
    this.auth = new PanelAuth(this.accounts, policy, clock);

    const counters = options.counters ?? new InMemoryCounterStore(clock);
    const counter = new WindowCounter(counters, clock);
    const throttle = new LoginThrottle(counter);
    const twoFactor = new TwoFactor(options.accounts, this.secrets, clock, this.appName);
    const auditStore = options.audit ?? new InMemoryAuditStore();
    const audit = new Audit(auditStore, clock);
    const authApi = new AuthApi(this.auth, twoFactor, throttle, audit, minutes);
    const accountApi = new AccountApi(this.auth, this.sessions, twoFactor, throttle, audit);
    this.routeThrottle = new RouteThrottle(counter);

    const rules = options.rules ?? new InMemoryRuleRepository(clock);
    const logs = options.logs ?? new InMemoryLogRepository();
    const given = options.pipeline;

    if (given instanceof ArrangedPipeline && (options.staticSettings !== undefined || (options.settings ?? given.settings.repository) !== given.settings.repository)) {
      throw new InvalidArgumentError(
        "The panel reads the settings of the ArrangedPipeline it is given: leave out the panel's settings and staticSettings.",
      );
    }

    if (
      given instanceof ArrangedPipeline &&
      (options.components !== undefined || options.traps !== undefined || options.routes !== undefined)
    ) {
      throw new InvalidArgumentError(
        'The panel reads the components, traps and routes of the ArrangedPipeline it is given: leave out the panel\'s components, traps and routes.',
      );
    }

    const loader =
      given instanceof ArrangedPipeline
        ? given.settings
        : new SettingsLoader(options.settings ?? new InMemorySettingsRepository(), options.staticSettings);
    const settingsStore = loader.repository;
    const settings = new PanelSettings(loader, options.settingsSecrets ?? new KeyedSecretBox(options.secretKey, 'shieldon settings'));
    // The stages the firewall runs, for the crawlers its trusted-crawler stage verified.
    const stages = async (): Promise<readonly Stage[]> =>
      given instanceof ArrangedPipeline ? (await given.current()).stages : (given?.list() ?? []);
    const edge = new PanelEdge(
      settings,
      options.edgeState ?? new InMemoryEdgeStateRepository(),
      options.edgeHttp ?? new FetchEdgeHttp(),
      options.trustedProxy ?? this.visitors.edge,
      stages,
    );
    const logging = options.logs !== undefined;
    const pipeline =
      given instanceof ArrangedPipeline
        ? new PanelPipeline(settings, given.catalog, 'arranged', given)
        : new PanelPipeline(
            settings,
            // A pipeline built by hand is described from its stages; their
            // instances are what the dry run runs, as the firewall does.
            new PipelineCatalog(
              given === undefined ? StageRegistry.from({}) : StageRegistry.of(given.list()),
              options.components ?? new InMemoryComponentRepository(),
              new BuiltinStageFactory({
                rules,
                counters,
                clock,
                ...(options.traps === undefined ? {} : { traps: options.traps }),
                ...(options.routes === undefined ? {} : { routes: options.routes }),
              }),
            ),
            given === undefined ? 'none' : 'code',
            null,
          );
    const firewallApi = new FirewallApi({ rules, logs, settings, edge, clock, pipeline, logging });
    const edgeApi = new EdgeApi({ settings, edge, rules, clock, ranges: options.edgeRanges ?? new LoadedEdgeRanges() });
    const componentsApi = new ComponentsApi({
      pipeline,
      settings,
      rules,
      clock,
    });
    const adminApi = new AdminApi(auditStore, this.accounts, policy);
    const settingsApi = new SettingsApi(settings);
    const systemApi = new SystemApi({
      rules,
      logs,
      audit: auditStore,
      settings,
      pipeline,
      edge,
      policy,
      accounts: this.accounts,
      sessions: sessionStore,
      counters,
      clock,
      path: this.path,
      sessionMinutes: minutes,
      logging,
      system: options.system ?? {},
      storage: options.system?.storage ?? [
        storageOf('counters', 'cache', counters, 'counters.driver'),
        storageOf('rules', 'database', rules, 'database.driver'),
        storageOf('logs', 'database', logs, 'database.driver'),
        storageOf('settings', 'database', settingsStore, 'database.driver'),
        { id: 'settings_cache', type: 'cache', store: null, driver: null, table: null, class: null, status: 'uncached', config: 'settings' },
      ],
    });

    const shell: PanelHandler = ({ req, session, actor }) => this.shell(req, session, actor);
    this.operations = [
      ...authApi.operations(),
      ...accountApi.operations(),
      ...firewallApi.operations(),
      ...edgeApi.operations(),
      ...componentsApi.operations(),
      ...adminApi.operations(),
      ...settingsApi.operations(),
      ...systemApi.operations(),
      operation({ operationId: 'getLoginPage', method: 'GET', path: '/login', auth: 'guest' }, ({ req, session }) =>
        this.shell(req, session, null),
      ),
      operation({ operationId: 'getLogo', method: 'GET', path: '/logo', auth: 'signed_in' }, ({ req }) => this.logo(req)),
      operation({ operationId: 'getShellHome', method: 'GET', path: '/', auth: 'signed_in' }, shell),
      operation({ operationId: 'getShellPage', method: 'GET', path: '/{page}', auth: 'signed_in', where: { page: PAGE } }, shell),
    ];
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
   * order, as the PHP panel's middleware runs: the session; the CSRF
   * token (419) of any method but GET and HEAD; who is signed in, and the
   * operation's `x-shieldon-auth` (401 or a redirect to the login page;
   * 403 `two_factor_setup` for a JSON request of an account that must set
   * up two-factor authentication, on a `signed_in` operation); its
   * permissions (403 `forbidden`); sudo mode (423); its rate limit (429);
   * the body; the handler; the session saved.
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
    const route = dispatch(this.operations, method, withoutTrailingSlashes(rest));

    if (route === null) {
      this.send(req, res, error(req, 404));

      return true;
    }

    if ('allow' in route) {
      this.send(req, res, this.notAllowed(req, route.allow));

      return true;
    }

    const session = await this.sessions.start(req);
    const reply = await this.run(route.found, route.params, req, session);

    await this.sessions.save(session, req, res);
    this.send(req, res, reply);

    return true;
  }

  /** The checks of `operation`, in order, then its handler. */
  private async run(
    operation: Operation<PanelHandler>,
    params: PathParams,
    req: IncomingMessage,
    session: PanelSession,
  ): Promise<Reply> {
    if (req.method !== 'GET' && req.method !== 'HEAD' && !session.checkCsrf(header(req, 'x-csrf-token'))) {
      return error(req, 419, {}, 'CSRF token mismatch.');
    }

    const actor = await this.auth.actor(session);

    if (operation.auth !== 'guest') {
      const refused = this.refusal(operation, req, session, actor);

      if (refused !== null) {
        return refused;
      }
    }

    let ip: string | undefined;
    // Read once, when an operation needs it (a request may come without a socket address).
    const clientIp = (): string => (ip ??= this.clientIp(req));
    const limited = operation.throttle === null ? null : await this.routeThrottle.count(operation.throttle, clientIp());

    if (limited?.refused === true) {
      return json(429, { message: 'Too Many Attempts.' }, limited.headers);
    }

    const input = await readInput(req);

    if (input === null) {
      return error(req, 413, {}, 'The request body is too large.');
    }

    const reply = await operation.handler({
      req,
      session,
      actor,
      input,
      params,
      get ip() {
        return clientIp();
      },
    });

    return limited === null ? reply : { ...reply, headers: { ...reply.headers, ...limited.headers } };
  }

  /** Why someone may not call an operation that is not open to guests; null when they may. */
  private refusal(
    operation: Operation<PanelHandler>,
    req: IncomingMessage,
    session: PanelSession,
    actor: PanelActor | null,
  ): Reply | null {
    if (actor === null) {
      return expectsJson(req)
        ? json(401, { message: 'Unauthenticated.', reason: 'unauthenticated' })
        : { status: 302, headers: { Location: `${this.path}/login` }, body: '' };
    }

    if (actor.mustSetUpTwoFactor && operation.auth === 'signed_in' && expectsJson(req)) {
      return json(403, { message: 'Set up two-factor authentication first.', reason: 'two_factor_setup' });
    }

    const missing = operation.permissions.find((permission) => !actor.permissions.has(permission));

    if (missing !== undefined) {
      return json(403, { message: 'You do not have permission to do this.', reason: 'forbidden', permission: missing });
    }

    if (operation.sudo && !this.auth.confirmed(session)) {
      return json(423, { message: 'Confirm your password to continue.', reason: 'confirm' });
    }

    return null;
  }

  private async shell(req: IncomingMessage, session: PanelSession, actor: PanelActor | null): Promise<Reply> {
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

/** A loop, not `/\/+$/`: that takes quadratic time on a path of many slashes, which anyone may send. */
function withoutTrailingSlashes(path: string): string {
  let end = path.length;

  while (path[end - 1] === '/') {
    end--;
  }

  return path.slice(0, end);
}
