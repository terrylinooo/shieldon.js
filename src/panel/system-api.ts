import { randomBytes } from 'node:crypto';
import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import type { LogRepository } from '../contracts/log-repository.js';
import type { EdgeSyncRecord } from '../edge/edge-sync-record.js';
import { SettingType } from '../enums/setting-type.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { VERSION } from '../firewall.js';
import { LogQuery } from '../logs/log-query.js';
import { Component } from '../components/component.js';
import { OrderJudge } from '../pipeline/order-judge.js';
import type { PipelineLayout } from '../pipeline/pipeline-layout.js';
import type { Settings } from '../settings/settings.js';
import type { Accounts } from './accounts.js';
import { AuditQuery } from './audit-query.js';
import type { PanelHandler } from './context.js';
import { operation, type Operation } from './operations.js';
import type { PanelAuditStore } from './panel-audit.js';
import { describeEdgeError, PanelEdge } from './panel-edge.js';
import { PanelPipeline } from './panel-pipeline.js';
import type { PanelSettings } from './panel-settings.js';
import { json, type Reply } from './replies.js';
import type { SessionStore } from './session-store.js';
import type { TwoFactorPolicyStore } from './two-factor-policy-store.js';

/** How a row's value reads: as it is, a count, on or off, a state, or only whether a credential is set. */
type RowKind = 'text' | 'number' | 'bool' | 'status' | 'secret';

/** The page a row's value is changed on. */
type RowPage = 'settings' | 'components' | 'edge' | 'users' | 'api_keys';

/** One row of the System page (the contract's `SystemRow`). */
interface SystemRow {
  id: string;
  value: string | number | boolean | null;
  kind: RowKind;
  config: string | null;
  env: string | null;
  page: RowPage | null;
  stored: boolean;
  command: string | null;
}

type HealthStatus = 'ok' | 'warn' | 'fail' | 'skip';

interface HealthCheck {
  label: string;
  status: HealthStatus;
  detail: string;
}

/**
 * Where one kind of data is kept, as the System page's storage table
 * shows it (the contract's `StorageEntry`).
 */
export interface PanelStorage {
  /** The data: the filters' counters, the rules, the firewall log, the settings, or the settings' cached copy. */
  readonly id: 'counters' | 'rules' | 'logs' | 'settings' | 'settings_cache';
  readonly type: 'cache' | 'database';
  /** The store or connection's name, such as "memory" or "sqlite". */
  readonly store: string | null;
  readonly driver: string | null;
  readonly table: string | null;
  /** The app's own store, by its class's name, when it is not one of Shieldon's. */
  readonly class: string | null;
  /** What it means when the site runs on more than one server or process. */
  readonly status: 'shared' | 'single_server' | 'per_request' | 'uncached' | 'database' | 'custom' | 'unknown' | 'undefined';
  /** The configuration key that chooses it. */
  readonly config: string;
}

/** An environment variable the configuration reads, for the System page. */
export interface PanelVariable {
  readonly name: string;
  /** The configuration key it stands for, such as "panel.path". */
  readonly config: string;
  /** Its value now; null when it is not set. */
  readonly value: string | null;
  /** Shown only as set or not, never its value. */
  readonly secret: boolean;
}

/** How the app was set up, as the System page reports it: what the panel cannot see from its own options. */
export interface PanelSystemOptions {
  /** Where each kind of data is kept: by default, the stores the panel was given, by their class. */
  storage?: readonly PanelStorage[];
  /** The environment variables the configuration reads: none by default. */
  variables?: readonly PanelVariable[];
  /** The runtime's environment, such as process.env.NODE_ENV: the app's own by default. */
  environment?: string | null;
  /** What reads the configuration, for the page's words: "Shieldon.create()" by default. */
  configFile?: string;
}

/** What the System page reads. */
export interface SystemData {
  rules: RuleRepository;
  logs: LogRepository;
  audit: PanelAuditStore;
  settings: PanelSettings;
  pipeline: PanelPipeline;
  edge: PanelEdge;
  policy: TwoFactorPolicyStore;
  accounts: Accounts;
  sessions: SessionStore;
  counters: CounterStore;
  clock: Clock;
  path: string;
  sessionMinutes: number;
  /** Whether a store of the log was given. */
  logging: boolean;
  system: PanelSystemOptions;
  storage: readonly PanelStorage[];
}

function row(id: string, value: SystemRow['value'], kind: RowKind, more: Partial<SystemRow> = {}): SystemRow {
  return { id, value, kind, config: null, env: null, page: null, stored: false, command: null, ...more };
}

/** A failure's safe words: its class's name only, as EdgeLog.describe() gives (a message may hold a connection string). */
function failure(error: unknown): string {
  return describeEdgeError(error);
}

/**
 * How the install is set up and whether it is healthy (PHP
 * `SystemController` with `SystemInfo`, for this port): getSystem and
 * runNetworkChecks. The rows are this runtime's (Shieldon, Node.js, the
 * environment, the panel, the switches the settings hold, the edge
 * firewalls) with the configuration key and the environment variable of
 * each; the storage is where each kind of data is kept; the health checks
 * read every store, the settings and the edge setup, without a network
 * call, and runNetworkChecks also asks each edge firewall for its list. A
 * credential shows only whether it is set.
 *
 * @internal Not exported from the package root.
 */
export class SystemApi {
  constructor(private readonly data: SystemData) {}

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    return [
      operation(
        { operationId: 'getSystem', method: 'GET', path: '/api/system', auth: 'signed_in', permissions: ['system:view'] },
        () => this.report(false),
      ),
      operation(
        {
          operationId: 'runNetworkChecks',
          method: 'POST',
          path: '/api/system/network-checks',
          auth: 'signed_in',
          permissions: ['system:view', 'edge:test'],
          throttle: { limit: 3, minutes: 1, bucket: 'system-network' },
        },
        () => this.report(true),
      ),
    ];
  }

  private async report(network: boolean): Promise<Reply> {
    const checks: HealthCheck[] = [];
    let settings: Settings | null = null;

    try {
      settings = await this.data.settings.load();
      checks.push({ label: 'Settings', status: 'ok', detail: 'The static and the stored settings are valid.' });
    } catch (error) {
      checks.push({ label: 'Settings', status: 'fail', detail: failure(error) });
    }

    checks.push(...(await this.storedSecrets(settings)));
    checks.push(...(await this.pipelineChecks(settings)));
    checks.push(...(await this.stores()));
    checks.push(...(await this.counters()));
    checks.push(...(await this.edgeChecks(settings, network)));
    checks.push(...(await this.panelChecks()));

    const counts: Record<HealthStatus, number> = { ok: 0, warn: 0, fail: 0, skip: 0 };

    for (const check of checks) {
      counts[check.status]++;
    }

    return json(200, {
      install: this.install(),
      features: await this.features(settings),
      variables: this.variables(),
      storage: this.data.storage,
      health: { network, counts, checks },
      config_file: this.data.system.configFile ?? 'Shieldon.create()',
    });
  }

  private install(): SystemRow[] {
    const { system, path, sessionMinutes } = this.data;
    const environment = system.environment === undefined ? (process.env['NODE_ENV'] ?? null) : system.environment;

    return [
      row('shieldon', VERSION, 'text'),
      row('node', process.versions.node, 'text'),
      row('environment', environment, 'text', { env: 'NODE_ENV' }),
      row('panel_path', path, 'text', { config: 'panel.path', env: 'SHIELDON_PANEL_PATH' }),
      row('auth_mode', 'shieldon', 'status'),
      row('session_minutes', sessionMinutes, 'number', {
        config: 'panel.sessionMinutes',
        env: 'SHIELDON_PANEL_SESSION_MINUTES',
      }),
    ];
  }

  private async features(settings: Settings | null): Promise<SystemRow[]> {
    const setting = (id: string, key: string, kind: RowKind, page: RowPage = 'settings'): SystemRow =>
      row(id, settings === null ? null : (settings.get(key) as SystemRow['value']), kind, {
        config: key,
        page,
        stored: settings?.isStored(key) ?? false,
      });
    const rows: SystemRow[] = [
      row('logs', this.data.logging, 'bool'),
      setting('log_retention', 'logs.retention_days', 'number'),
      row('rest_api', 'not_installed', 'status'),
      row('mcp', 'not_installed', 'status'),
      setting('captcha_driver', 'captcha.driver', 'text'),
      ...(await this.pipelineRows(settings)),
      row('trusted_proxy', this.data.edge.trustedProxy, 'text', {
        config: 'trustedProxies.preset',
        env: 'SHIELDON_TRUSTED_PROXY_PRESET',
      }),
    ];
    const drivers = settings === null ? [] : PanelEdge.drivers(settings);

    rows.push(
      row('edge_drivers', drivers.join(', '), 'text', {
        config: 'edge.drivers',
        page: 'edge',
        stored: settings?.isStored('edge.drivers') ?? false,
      }),
    );

    let problems: Record<string, string> = {};

    try {
      problems = settings === null ? {} : (await this.data.edge.providers(settings)).problems;
    } catch {
      // The edge checks below say why.
    }

    for (const name of Object.keys(PanelEdge.DRIVERS)) {
      const state = !drivers.includes(name) ? 'off' : problems[name] === undefined ? 'ready' : 'incomplete';

      rows.push(row(`edge_${name}`, state, 'status', { config: `edge.providers.${name}`, page: 'edge' }));
    }

    rows.push(setting('edge_dry_run', 'edge.dry_run', 'bool', 'edge'));

    let roles: string[] = [];

    try {
      roles = await this.data.policy.roles();
    } catch {
      // Shown as not required; the stores' checks say why.
    }

    rows.push(row('two_factor', roles.join(', '), 'text', { page: 'users' }));

    return rows;
  }

  /**
   * The inspection pipeline (PHP `SystemReport::pipeline()`): how many of
   * its stages are switched on ("9 of 12"), stored when the order or a
   * switch was saved on the Rule components page; and which stages that
   * page switched against the configuration ("on: header; off: cookie").
   * Null values when it cannot be read; the health checks say why.
   */
  private async pipelineRows(settings: Settings | null): Promise<SystemRow[]> {
    let layout: PipelineLayout | null = null;

    try {
      layout = settings === null ? null : (await this.data.pipeline.current()).layout;
    } catch {
      // The pipeline's checks say why.
    }

    const overrides = layout?.overrides();
    const switched = [
      overrides === undefined || overrides.enabled.length === 0 ? null : `on: ${overrides.enabled.join(', ')}`,
      overrides === undefined || overrides.disabled.length === 0 ? null : `off: ${overrides.disabled.join(', ')}`,
    ].filter((part): part is string => part !== null);

    return [
      row('pipeline', layout === null ? null : `${String(layout.enabled().length)} of ${String(layout.entries.length)}`, 'text', {
        config: 'stages',
        page: 'components',
        stored: layout?.stored ?? false,
      }),
      row('pipeline_overrides', switched.length === 0 ? null : switched.join('; '), 'text', {
        config: 'stages',
        page: 'components',
        stored: switched.length > 0,
      }),
    ];
  }

  /**
   * The pipeline as the firewall runs it and the order the page stored
   * (PHP Doctor's `Inspection stages` and `checkPipeline()`): the stages
   * built as a request builds them, or a warning when the firewall does
   * not run what the Rule components page stores; then the stages the
   * page switched against the configuration, the stored ids that no stage
   * has, and what the order judge finds.
   */
  private async pipelineChecks(settings: Settings | null): Promise<HealthCheck[]> {
    const { pipeline } = this.data;
    const checks: HealthCheck[] = [];
    const label = 'Inspection stages';

    if (settings === null) {
      return [{ label, status: 'skip', detail: 'Needs the settings.' }];
    }

    if (pipeline.kind === 'code') {
      checks.push({
        label,
        status: 'warn',
        detail:
          'The firewall runs an InspectionPipeline built in code: the order and switches of the Rule components page do not apply to it. Give the firewall and the panel an ArrangedPipeline (Shieldon.create() does) to put them in force.',
      });
    } else if (pipeline.kind === 'none') {
      checks.push({
        label,
        status: 'warn',
        detail: "The panel was given no firewall pipeline (the pipeline option): the Rule components page's order and switches reach no firewall.",
      });
    } else {
      try {
        const running = await pipeline.running();
        const layout = running?.layout;

        checks.push({
          label,
          status: 'ok',
          detail: `${String(layout?.enabled().length)} of ${String(layout?.entries.length)} on, built as a request builds them.`,
        });
      } catch (error) {
        checks.push({ label, status: 'fail', detail: failure(error) });
      }
    }

    const order = 'Inspection pipeline order';
    let current: Awaited<ReturnType<PanelPipeline['current']>>;

    try {
      current = await pipeline.current();
    } catch (error) {
      return [...checks, { label: order, status: 'fail', detail: failure(error) }];
    }

    const { layout, broken } = current;

    checks.push({
      label: order,
      status: 'ok',
      detail: layout.moved()
        ? 'The order was saved on the Rule components page; it differs from the configured stages.'
        : 'The order is the one the configured stages give.',
    });

    const overrides = layout.overrides();

    for (const [ids, what] of [
      [overrides.enabled, 'Switched on'],
      [overrides.disabled, 'Switched off'],
    ] as const) {
      if (ids.length > 0) {
        checks.push({
          label: order,
          status: 'ok',
          detail: `${what} against the configured stages on the Rule components page: ${ids.join(', ')}.`,
        });
      }
    }

    const brokenIds = new Set([...broken.keys()].map((id) => `${Component.ID_PREFIX}${String(id)}`));
    const gone = layout.unknown.filter((id) => !brokenIds.has(id));

    if (gone.length > 0) {
      checks.push({
        label: order,
        status: 'warn',
        detail: `The stored order or switches name stages that are gone (${gone.join(', ')}): they are left out; save the order on the Rule components page to forget them.`,
      });
    }

    for (const finding of new OrderJudge().judge(layout, PanelPipeline.temporaryBans(settings))) {
      const where = finding.stage === null ? '' : ` (${finding.stage}${finding.other === null ? '' : `, ${finding.other}`})`;

      checks.push({
        label: order,
        status: finding.isError() ? 'warn' : 'ok',
        detail: `${finding.isError() ? 'Order problem' : 'Order note'}: ${finding.problem}${where}.`,
      });
    }

    return checks;
  }

  private variables(): SystemRow[] {
    return (this.data.system.variables ?? []).map((variable) =>
      variable.secret
        ? row(variable.name, variable.value !== null && variable.value !== '', 'secret', {
            config: variable.config,
            env: variable.name,
          })
        : row(variable.name, variable.value, 'text', { config: variable.config, env: variable.name }),
    );
  }

  /** Each store answers a read. */
  private async stores(): Promise<HealthCheck[]> {
    const { rules, logs, audit, edge } = this.data;
    const reads: [string, () => Promise<string>][] = [
      ['Rule store', async () => `Rules: ${String(await rules.count())}.`],
      ['Firewall log', async () => `Entries: ${String(await logs.count(new LogQuery()))}.`],
      ['Audit log', async () => `Entries: ${String(await audit.count(new AuditQuery()))}.`],
      ['Edge sync state', async () => `Last syncs recorded: ${String((await edge.state.syncs()).length)}.`],
    ];
    const checks: HealthCheck[] = [];

    for (const [label, read] of reads) {
      try {
        checks.push({ label, status: 'ok', detail: await read() });
      } catch (error) {
        checks.push({ label, status: 'fail', detail: `${failure(error)}: run "npx shieldon migrate" if the table is missing.` });
      }
    }

    return checks;
  }

  /**
   * Each credential stored on the panel opens with the secret box (PHP
   * Doctor `checkStoredSecrets()`): none stored, no check.
   */
  private async storedSecrets(settings: Settings | null): Promise<HealthCheck[]> {
    if (settings === null) {
      return [];
    }

    const stored = [...this.data.settings.schema.all()]
      .filter(([key, setting]) => setting.type === SettingType.Secret && settings.isStored(key) && settings.get(key) !== null)
      .map(([key]) => key);

    if (stored.length === 0) {
      return [];
    }

    const unreadable: string[] = [];

    for (const key of stored) {
      try {
        await this.data.settings.secret(settings, key);
      } catch {
        unreadable.push(key);
      }
    }

    return [
      unreadable.length === 0
        ? {
            label: 'Stored credentials',
            status: 'ok',
            detail: `${String(stored.length)} encrypted with the panel's secret key and readable.`,
          }
        : {
            label: 'Stored credentials',
            status: 'fail',
            detail: `Cannot be opened, so the panel's secret key changed since they were stored: ${unreadable.join(', ')}. Enter them again on the panel's Edge firewalls page.`,
          },
    ];
  }

  /**
   * The counter store counts (PHP Doctor `checkCounters()`), and a
   * warning when it is one process's memory or one SQLite file: the
   * filters and the sign-in limits count on each server on its own.
   */
  private async counters(): Promise<HealthCheck[]> {
    const { counters, storage } = this.data;
    const checks: HealthCheck[] = [];
    const key = `shieldon:doctor:${randomBytes(8).toString('hex')}`;

    try {
      const value = await counters.increment(key, 60);
      await counters.forget(key);
      checks.push(
        value === 1
          ? { label: 'Counter store', status: 'ok', detail: `${counters.constructor.name}: a new counter starts at 1.` }
          : { label: 'Counter store', status: 'fail', detail: `A new counter started at ${String(value)} instead of 1.` },
      );
    } catch (error) {
      checks.push({ label: 'Counter store', status: 'fail', detail: failure(error) });
    }

    const kept = storage.find((entry) => entry.id === 'counters');

    if (kept?.status === 'single_server') {
      checks.push({
        label: 'Counters on one server',
        status: 'warn',
        detail:
          kept.store === 'memory'
            ? 'The counters are kept in this process\'s memory: with several processes or servers each counts on its own, and requests spread over them slip under the limits. Fine for one process; set counters.driver to "database" on MySQL or PostgreSQL, or give counters.cache, for more.'
            : 'The counters are kept in one SQLite file: with several servers each counts on its own, and requests spread over them slip under the limits. Fine on a single server; use MySQL or PostgreSQL, or give counters.cache, for more.',
      });
    }

    return checks;
  }

  /**
   * Who can sign in, and the panel's own stores (PHP Doctor
   * `checkPanelAuth()`): an install without an Owner, which only the
   * command line can create, lets no one in.
   */
  private async panelChecks(): Promise<HealthCheck[]> {
    const { accounts, sessions, policy, clock, sessionMinutes } = this.data;
    const checks: HealthCheck[] = [];

    try {
      checks.push(
        (await accounts.hasOwner())
          ? {
              label: 'Admin panel sign-in',
              status: 'ok',
              detail: `Shieldon accounts; sessions end after ${String(sessionMinutes)} idle minutes.`,
            }
          : {
              label: 'Admin panel sign-in',
              status: 'warn',
              detail: 'No Owner yet, so no one can sign in: run "npx shieldon admin create".',
            },
      );
    } catch (error) {
      checks.push({
        label: 'Admin panel sign-in',
        status: 'fail',
        detail: `${failure(error)}: the accounts cannot be read, so no one can sign in. Run "npx shieldon migrate" if the table is missing.`,
      });
    }

    const reads: [string, () => Promise<string>][] = [
      [
        'Panel sessions',
        async () => {
          await sessions.read(randomBytes(32).toString('hex'), Timestamp.of(clock.now()));

          return `${sessions.constructor.name}: readable.`;
        },
      ],
      [
        'Two-factor policy',
        async () => {
          const roles = await policy.roles();

          return roles.length === 0 ? 'Not required of any role.' : `Required of: ${roles.join(', ')}.`;
        },
      ],
    ];

    for (const [label, read] of reads) {
      try {
        checks.push({ label, status: 'ok', detail: await read() });
      } catch (error) {
        checks.push({ label, status: 'fail', detail: `${failure(error)}: run "npx shieldon migrate" if the table is missing.` });
      }
    }

    return checks;
  }

  /** What each listed firewall last synced (PHP Doctor `checkEdge()`): none yet is a warning. */
  private async syncChecks(drivers: readonly string[]): Promise<HealthCheck[]> {
    let syncs: EdgeSyncRecord[];

    try {
      syncs = await this.data.edge.state.syncs();
    } catch {
      // The store's check above says why.
      return [];
    }

    const listed = syncs.filter((sync) => drivers.includes(sync.name));

    if (listed.length === 0) {
      return [
        {
          label: 'Edge sync',
          status: 'warn',
          detail: 'No sync yet: have the app run EdgeSync.run() on a schedule.',
        },
      ];
    }

    return listed.map((sync) => ({
      label: `Edge last sync ${sync.name}`,
      status: sync.error === null ? 'ok' : 'warn',
      detail: `${sync.syncedAt.toISOString().slice(0, 19).replace('T', ' ')} UTC${sync.error === null ? '' : `: ${sync.error}`}`,
    }));
  }

  /** The edge setup, and with `network` each listed firewall asked for its list. */
  private async edgeChecks(settings: Settings | null, network: boolean): Promise<HealthCheck[]> {
    if (settings === null) {
      return [{ label: 'Edge firewalls', status: 'skip', detail: 'The settings cannot be read.' }];
    }

    const checks: HealthCheck[] = [];

    const drivers = PanelEdge.drivers(settings);

    if (drivers.length === 0) {
      checks.push({ label: 'Edge firewalls', status: 'skip', detail: 'No edge firewall is listed in edge.drivers.' });

      return checks;
    }

    const { built, problems } = await this.data.edge.providers(settings);
    const after: HealthCheck[] = [];

    if (settings.get('edge.dry_run') === true) {
      after.push({
        label: 'Edge dry run',
        status: 'warn',
        detail: 'edge.dry_run is on: syncs only report what they would change.',
      });
    }

    after.push(...(await this.syncChecks(drivers)));

    for (const name of drivers) {
      const label = PanelEdge.DRIVERS[name] ?? name;
      const problem = problems[name];
      const edge = built.get(name);

      if (problem !== undefined || edge === undefined) {
        checks.push({ label, status: 'warn', detail: problem ?? 'Not built.' });
        continue;
      }

      if (!network) {
        checks.push({ label, status: 'ok', detail: 'Set up; run the network checks to ask it for its list.' });
        continue;
      }

      try {
        const list = await edge.read();

        checks.push({ label, status: 'ok', detail: `It answered: entries on its list: ${String(list.count())}.` });
      } catch (error) {
        checks.push({ label, status: 'fail', detail: failure(error) });
      }
    }

    return [...checks, ...after];
  }
}
