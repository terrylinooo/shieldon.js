import type { Clock } from '../contracts/clock.js';
import type { LogRepository } from '../contracts/log-repository.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import type { EdgeSyncRecord } from '../edge/edge-sync-record.js';
import { Action } from '../enums/action.js';
import { Reason } from '../enums/reason.js';
import { RuleType } from '../enums/rule-type.js';
import type { InspectionPipeline } from '../inspection/inspection-pipeline.js';
import type { LogEntry } from '../logs/log-entry.js';
import { LogQuery } from '../logs/log-query.js';
import { IpAddress } from '../net/ip-address.js';
import { Dashboard } from '../queries/dashboard.js';
import type { Rule } from '../rules/rule.js';
import { ComponentStage } from '../components/component-stage.js';
import { enumCases, enumTryFrom } from '../support/enum.js';
import type { PanelContext, PanelHandler } from './context.js';
import { operation, type Operation } from './operations.js';
import { describeEdgeError, PanelEdge, type RuleEdgeState } from './panel-edge.js';
import type { PanelSettings } from './panel-settings.js';
import { checkQuery, isoSeconds, pageOf, paging, queryOf, type QueryRule } from './query.js';
import { error, invalid, isoTime, json, type Reply } from './replies.js';
import { Timestamp } from '../clock/timestamp.js';

/** The largest page of rules and of the log (PHP `RuleController::MAX_PER_PAGE`, `LogController::MAX_PER_PAGE`). */
const MAX_PER_PAGE = 100;

/** The page parameters every list takes. */
export const PAGE_RULES = {
  page: { kind: 'integer', min: 1, max: 1_000_000 },
  per_page: { kind: 'integer', min: 1, max: MAX_PER_PAGE },
} as const satisfies Readonly<Record<string, QueryRule>>;

/**
 * A rule as the contract's `Rule` (PHP `Json::rule()`).
 *
 * @internal Not exported from the package root.
 */
export function ruleJson(rule: Rule, now: Date): Record<string, unknown> {
  return {
    ip: rule.ip,
    type: rule.type,
    reason: rule.reason,
    created_at: isoTime(Timestamp.of(rule.createdAt)),
    expires_at: rule.expiresAt === null ? null : isoTime(Timestamp.of(rule.expiresAt)),
    seconds_left: rule.secondsLeft(now),
    attempts: rule.attempts,
    last_attempt_at: rule.lastAttemptAt === null ? null : isoTime(Timestamp.of(rule.lastAttemptAt)),
  };
}

/** A log entry as the contract's `LogEntry` (PHP `Json::log()`). */
function logJson(entry: LogEntry): Record<string, unknown> {
  return {
    id: entry.id,
    ip: entry.ip,
    action: entry.action,
    reason: entry.reason,
    detail: entry.detail,
    method: entry.method,
    path: entry.path,
    user_agent: entry.userAgent,
    occurred_at: isoTime(Timestamp.of(entry.occurredAt)),
  };
}

/**
 * The last sync of a provider as the contract's `EdgeSync` (PHP `Json::edgeSync()`).
 *
 * @internal Not exported from the package root.
 */
export function edgeSyncJson(record: EdgeSyncRecord): Record<string, unknown> {
  return {
    name: record.name,
    provider: record.provider,
    synced_at: isoTime(Timestamp.of(record.syncedAt)),
    succeeded: record.succeeded(),
    added: record.added,
    removed: record.removed,
    unchanged: record.unchanged,
    duplicates: record.duplicates,
    excluded: { ...record.excluded },
    over_cap: record.overCap,
    held: record.held,
    error: record.error,
  };
}

/** What the firewall's pages read, beside the panel's own stores. */
export interface FirewallData {
  rules: RuleRepository;
  logs: LogRepository;
  settings: PanelSettings;
  edge: PanelEdge;
  clock: Clock;
  /** The firewall's stages, for the dashboard; none when the app gave no pipeline. */
  pipeline: InspectionPipeline | null;
  /** Whether a store of the log was given: the dashboard's "logs". */
  logging: boolean;
}

/**
 * The firewall's read-only pages (PHP `DashboardController`, the reads
 * of `RuleController`, `LogController` and `EdgeController::show()`):
 * getDashboard, listRules, getRule, listLogs and getEdge.
 *
 * @internal Not exported from the package root.
 */
export class FirewallApi {
  constructor(private readonly data: FirewallData) {}

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    return [
      operation(
        { operationId: 'getDashboard', method: 'GET', path: '/api/dashboard', auth: 'signed_in', permissions: ['dashboard:view'] },
        () => this.dashboard(),
      ),
      operation(
        { operationId: 'listRules', method: 'GET', path: '/api/rules', auth: 'signed_in', permissions: ['rules:view'] },
        (context) => this.listRules(context),
      ),
      operation(
        {
          operationId: 'getRule',
          method: 'GET',
          path: '/api/rules/{ip}',
          auth: 'signed_in',
          permissions: ['rules:view'],
          where: { ip: '[0-9A-Fa-f:.]{2,45}' },
        },
        (context) => this.getRule(context),
      ),
      operation(
        { operationId: 'listLogs', method: 'GET', path: '/api/logs', auth: 'signed_in', permissions: ['logs:view'] },
        (context) => this.listLogs(context),
      ),
      operation(
        { operationId: 'getEdge', method: 'GET', path: '/api/edge', auth: 'signed_in', permissions: ['edge:view'] },
        () => this.getEdge(),
      ),
    ];
  }

  /**
   * The Dashboard query's figures and how the firewall is set up: the
   * stages switched on in the order they run (a stage by the name of its
   * class, a component by "component:<id>"), bans and CAPTCHA.
   */
  private async dashboard(): Promise<Reply> {
    const { rules, logs, clock, settings, pipeline } = this.data;
    const stats = await new Dashboard(rules, logs, clock).run();
    const inForce = await settings.load();

    return json(200, {
      stats: {
        generated_at: isoTime(Timestamp.of(stats.generatedAt)),
        days: stats.days,
        rules: stats.rules,
        last_day: stats.lastDay,
        period: stats.period,
        daily: stats.daily.map((day) => ({ since: isoTime(Timestamp.of(day.since)), count: day.count })),
      },
      status: {
        enabled: true,
        stages: (pipeline?.list() ?? []).map((stage) =>
          stage instanceof ComponentStage && stage.component.id !== null ? stage.component.stageId() : stage.constructor.name,
        ),
        captcha_driver: inForce.get('captcha.driver'),
        temporary_ban_seconds: inForce.get('bans.temporary_seconds'),
        escalation: inForce.get('bans.escalation.enabled'),
        logs: this.data.logging,
      },
    });
  }

  /** GET rules?type=&page=&per_page=, or rules?ip= for one address; an address that is not one answers 422. */
  private async listRules(context: PanelContext): Promise<Reply> {
    const checked = checkQuery(queryOf(context.req), {
      ip: { kind: 'string' },
      type: { kind: 'in', values: enumCases(RuleType) },
      ...PAGE_RULES,
    });

    if (checked.errors !== null) {
      return invalid(checked.errors);
    }

    const { values } = checked;
    const { page, perPage } = pageOf(values);
    const type = enumTryFrom(RuleType, values.type) ?? null;
    const now = this.data.clock.now();

    if (values.ip !== undefined) {
      const ip = IpAddress.canonical(values.ip);

      if (ip === null) {
        return invalid({ ip: [`"${values.ip}" is not a valid IP address.`] });
      }

      const rule = await this.data.rules.find(ip);
      const found = rule === null || (type !== null && rule.type !== type) ? [] : [rule];

      return json(200, { data: await this.withEdge(found, now), meta: paging(found.length, 1, perPage) });
    }

    const rules = await this.data.rules.list(type, perPage, (page - 1) * perPage);

    return json(200, {
      data: await this.withEdge(rules, now),
      meta: paging(await this.data.rules.count(type), page, perPage),
    });
  }

  /**
   * The rules, each with where it stands at the edge firewalls; a
   * failure to read the edge state gives every rule a null "edge" rather
   * than failing the list.
   */
  private async withEdge(rules: readonly Rule[], now: Date): Promise<Record<string, unknown>[]> {
    let edge = new Map<string, RuleEdgeState | null>();

    try {
      edge = await this.data.edge.forRules(rules, await this.data.settings.load());
    } catch {
      // The rules are shown without it.
    }

    return rules.map((rule) => ({ ...ruleJson(rule, now), edge: edge.get(rule.ip) ?? null }));
  }

  private async getRule(context: PanelContext): Promise<Reply> {
    const ip = IpAddress.canonical(context.params['ip'] ?? '');
    const rule = ip === null ? null : await this.data.rules.find(ip);

    return rule === null ? error(context.req, 404) : json(200, { data: ruleJson(rule, this.data.clock.now()) });
  }

  /** GET logs?ip=&action=&reason=&since=&until=&page=&per_page=: newest first; "since" inclusive, "until" exclusive. */
  private async listLogs(context: PanelContext): Promise<Reply> {
    const checked = checkQuery(queryOf(context.req), {
      ip: { kind: 'string' },
      action: { kind: 'in', values: enumCases(Action) },
      reason: { kind: 'in', values: enumCases(Reason) },
      since: { kind: 'date' },
      until: { kind: 'date' },
      ...PAGE_RULES,
    });

    if (checked.errors !== null) {
      return invalid(checked.errors);
    }

    const { values } = checked;
    const { page, perPage } = pageOf(values);

    // Checked here rather than by a rule, so the panel takes exactly what Core calls an address.
    if (values.ip !== undefined && IpAddress.canonical(values.ip) === null) {
      return invalid({ ip: [`"${values.ip}" is not a valid IP address.`] });
    }

    const time = (value: string | undefined): Date | null =>
      value === undefined ? null : Timestamp.at(isoSeconds(value) ?? 0);
    const query = new LogQuery({
      ip: values.ip ?? null,
      action: enumTryFrom(Action, values.action) ?? null,
      reason: enumTryFrom(Reason, values.reason) ?? null,
      since: time(values.since),
      until: time(values.until),
      limit: perPage,
      offset: (page - 1) * perPage,
    });

    return json(200, {
      data: (await this.data.logs.query(query)).map(logJson),
      meta: paging(await this.data.logs.count(query), page, perPage),
    });
  }

  /**
   * How the edge firewalls are set up and what the last sync of each did:
   * only the providers' names, counts and their safe messages, never a
   * credential.
   */
  private async getEdge(): Promise<Reply> {
    let problems: Record<string, string>;
    let drivers: string[] = [];
    let dryRun = false;
    let cap = 1000;

    try {
      const settings = await this.data.settings.load();

      ({ problems } = await this.data.edge.providers(settings));
      drivers = PanelEdge.drivers(settings);
      dryRun = settings.bool('edge.dry_run', false);
      cap = settings.int('edge.max_entries', 1000);
    } catch (failure) {
      problems = { edge: describeEdgeError(failure) };
    }

    let syncs: Record<string, unknown>[] | null;

    try {
      syncs = (await this.data.edge.state.syncs()).map(edgeSyncJson);
    } catch {
      // The table is missing (migrate) or the database is down: the page still shows the setup.
      syncs = null;
    }

    return json(200, {
      drivers,
      dry_run: dryRun,
      max_entries: cap,
      problems,
      syncs,
      trusted_proxy: this.data.edge.trustedProxy,
    });
  }
}
