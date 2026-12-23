import { ComponentStage } from '../components/component-stage.js';
import { Component } from '../components/component.js';
import { Condition } from '../components/condition.js';
import type { AppRoutes } from '../contracts/app-routes.js';
import type { Clock } from '../contracts/clock.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { ConditionField, conditionFieldOperators } from '../enums/condition-field.js';
import { StageSource } from '../enums/stage-source.js';
import { InvalidArgumentError } from '../errors.js';
import type { TrapFile } from '../honeypot/trap-file.js';
import type { TrapSet } from '../honeypot/trap-set.js';
import type { Stage } from '../inspection/stage.js';
import { Visitor } from '../inspection/visitor.js';
import { IpAddress } from '../net/ip-address.js';
import { BuiltinStages } from '../pipeline/builtin-stages.js';
import type { OrderFinding } from '../pipeline/order-finding.js';
import { OrderJudge } from '../pipeline/order-judge.js';
import type { PipelineEntry } from '../pipeline/pipeline-entry.js';
import type { PipelineLayout } from '../pipeline/pipeline-layout.js';
import { PipelineTrial } from '../pipeline/pipeline-trial.js';
import { ProbeCatalogue } from '../probes/probe-catalogue.js';
import { RequestedBans } from '../rules/requested-bans.js';
import { enumCases } from '../support/enum.js';
import type { PanelContext, PanelHandler } from './context.js';
import { operation, type Operation } from './operations.js';
import { PanelPipeline } from './panel-pipeline.js';
import type { PanelSettings } from './panel-settings.js';
import { PanelStages } from './panel-stages.js';
import { invalid, json, type Reply } from './replies.js';

/** The most stages an order may name (PHP `max:500`). */
const MAX_ORDER = 500;

/** A request method a probe test takes (PHP `regex:/^[A-Za-z]{1,16}\z/`). */
const METHOD = /^[A-Za-z]{1,16}$/;

/**
 * The English descriptions the contract fixes for Shieldon's own stages
 * where Core's describe() words them for this package: the contract's
 * cases compare them as the PHP package gives them (README "What is
 * compared"), naming its commands and its Blade component. The frontend
 * shows its own translations of every built-in stage, not these
 * (PANEL.md, "The read-only pages").
 */
const CONTRACT_DESCRIPTIONS: Readonly<Record<string, string>> = {
  rule_list:
    'Applies the allows and bans stored in the database: those made on the Rules page, with the API or shieldon:ban, and the temporary bans of challenged visitors. An allowed address skips every later stage, a banned one is denied, and a temporarily banned one is challenged until the ban ends or it passes the CAPTCHA. One database lookup per request.',
  honeypot:
    "Bans a client that requests one of the decoy URLs your front-end build hides in its scripts (made by shieldon:honeypot generate), whatever the method: no person follows them, so only scanners and bots that pull URLs out of scripts ask for them. The request is denied and the address banned for a day by default; a browser's request made for another site, such as an image on someone else's page, is denied but not banned unless you switch that on. Keep it below the allow list, the stored rules and the trusted crawlers, which let their visitors skip it; a client claiming to be a crawler it could not verify is banned for 10 minutes at most. Does nothing until the trap file exists. Checked in memory.",
  cookie:
    'Challenges clients that keep requesting pages without the cookie a script sets in the browser: clients that run no JavaScript. Needs <x-shieldon::cookie-script /> in your layout, or every visitor is challenged after a few requests; keep routes for scripts and apps out of the middleware. One counter write per request without the cookie.',
};

/** What the Rule components page reads. */
export interface ComponentsData {
  pipeline: PanelPipeline;
  settings: PanelSettings;
  rules: RuleRepository;
  clock: Clock;
  /** The app's honeypot traps, for the dry run; null for none. */
  traps: TrapFile | TrapSet | null;
  /** The app's routes, which win over a probe's pattern; null for none. */
  routes: AppRoutes | null;
}

/** "per_page" as a message names it: "per page". */
function attribute(field: string): string {
  return field.replaceAll('_', ' ');
}

/** Whether a value counts as given, as Laravel reads JSON input: not null, not an empty string. */
function given(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

/** A JSON array or object: what Laravel's `array` takes. */
function isArray(value: unknown): value is readonly unknown[] | Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

/**
 * The messages of Laravel's rules for a string input that may be left
 * out (`nullable|string|max:N`, with `in`, `starts_with` or a pattern),
 * added to `errors` under `field`.
 */
function checkString(
  errors: Record<string, string[]>,
  input: Readonly<Record<string, unknown>>,
  field: string,
  rule: { required?: boolean; max?: number; in?: readonly string[]; startsWith?: string; pattern?: RegExp },
): void {
  const value = input[field];
  const name = attribute(field);

  if (!given(value)) {
    if (rule.required === true) {
      errors[field] = [`The ${name} field is required.`];
    }

    return;
  }

  if (typeof value !== 'string') {
    errors[field] = [`The ${name} field must be a string.`];

    return;
  }

  const messages: string[] = [];

  if (rule.max !== undefined && Array.from(value).length > rule.max) {
    messages.push(`The ${name} field must not be greater than ${String(rule.max)} characters.`);
  }

  if (rule.startsWith !== undefined && !value.startsWith(rule.startsWith)) {
    messages.push(`The ${name} field must start with one of the following: ${rule.startsWith}.`);
  }

  if (rule.in !== undefined && !rule.in.includes(value)) {
    messages.push(`The selected ${name} is invalid.`);
  }

  if (rule.pattern !== undefined && !rule.pattern.test(value)) {
    messages.push(`The ${name} field format is invalid.`);
  }

  if (messages.length > 0) {
    errors[field] = messages;
  }
}

/**
 * The messages of Laravel's rules for a list input (`present` or
 * `nullable`, `array|max:N`, each item a string), added to `errors`.
 */
function checkList(
  errors: Record<string, string[]>,
  input: Readonly<Record<string, unknown>>,
  field: string,
  rule: { present?: boolean; max: number; itemMax?: number },
): void {
  const value = input[field];

  if (!Object.hasOwn(input, field) || (value === null && rule.present !== true)) {
    if (rule.present === true) {
      errors[field] = [`The ${field} field must be present.`];
    }

    return;
  }

  if (!isArray(value)) {
    errors[field] = [`The ${field} field must be an array.`];

    return;
  }

  const items = Object.entries(value);

  if (items.length > rule.max) {
    errors[field] = [`The ${field} field must not have more than ${String(rule.max)} items.`];
  }

  for (const [key, item] of items) {
    if (typeof item !== 'string') {
      errors[`${field}.${key}`] = [`The ${field}.${key} field must be a string.`];
    } else if (rule.itemMax !== undefined && Array.from(item).length > rule.itemMax) {
      errors[`${field}.${key}`] = [`The ${field}.${key} field must not be greater than ${String(rule.itemMax)} characters.`];
    }
  }
}

/**
 * The inspection pipeline's read-only side (PHP `ComponentController`'s
 * index, check and trial, and `ProbeController`): getPipeline,
 * checkPipeline, trialPipeline, getProbes and testProbe. Nothing here
 * stores, counts or looks anything up.
 *
 * @internal Not exported from the package root.
 */
export class ComponentsApi {
  private readonly judge = new OrderJudge();

  constructor(private readonly data: ComponentsData) {}

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    const view = ['components:view'];

    return [
      operation(
        { operationId: 'getPipeline', method: 'GET', path: '/api/components', auth: 'signed_in', permissions: view },
        () => this.getPipeline(),
      ),
      operation(
        {
          operationId: 'checkPipeline',
          method: 'POST',
          path: '/api/components/pipeline/check',
          auth: 'signed_in',
          permissions: view,
          throttle: { limit: 120, minutes: 1, bucket: 'components-check' },
        },
        (context) => this.check(context),
      ),
      operation(
        {
          operationId: 'trialPipeline',
          method: 'POST',
          path: '/api/components/trial',
          auth: 'signed_in',
          permissions: view,
          throttle: { limit: 60, minutes: 1, bucket: 'components-trial' },
        },
        (context) => this.trial(context),
      ),
      operation(
        { operationId: 'getProbes', method: 'GET', path: '/api/components/probes', auth: 'signed_in', permissions: view },
        () => this.getProbes(),
      ),
      operation(
        {
          operationId: 'testProbe',
          method: 'POST',
          path: '/api/components/probes/test',
          auth: 'signed_in',
          permissions: view,
          throttle: { limit: 60, minutes: 1, bucket: 'components-probes' },
        },
        (context) => this.testProbe(context),
      ),
    ];
  }

  /**
   * GET components: every stage in order with what the judge finds, the
   * components, what is stored over the configuration, and the version a
   * change is sent back with.
   */
  private async getPipeline(): Promise<Reply> {
    const { settings, layout, broken } = await this.data.pipeline.current();
    const schema = [...this.data.settings.schema.all().keys()];
    const on = new Set(PanelPipeline.componentsOn(settings));
    const brokenIds = new Set([...broken.keys()].map((id) => `${Component.ID_PREFIX}${String(id)}`));

    return json(200, {
      stages: layout.entries.map((entry) => ComponentsApi.stageJson(entry, schema)),
      components: layout.entries
        .map((entry) => entry.component)
        .filter((component): component is Component => component !== null)
        .map((component) => ComponentsApi.componentJson(component, layout.isEnabled(component.stageId()))),
      findings: this.judge.judge(layout, PanelPipeline.temporaryBans(settings)).map((finding) => ComponentsApi.finding(finding)),
      stored: layout.stored,
      differs: layout.differsFromDefault(),
      moved: layout.moved(),
      overrides: layout.overrides(),
      unknown: layout.unknown.filter((id) => !brokenIds.has(id)),
      broken: [...broken].map(([id, message]) => ({
        id,
        stage: `${Component.ID_PREFIX}${String(id)}`,
        message,
        enabled: on.has(id),
      })),
      conditions: ComponentsApi.conditionRules(),
      version: await this.data.pipeline.version(settings),
    });
  }

  /** POST components/pipeline/check {order, disabled}: the findings for an order, nothing stored. */
  private async check(context: PanelContext): Promise<Reply> {
    const errors: Record<string, string[]> = {};

    checkList(errors, context.input, 'order', { present: true, max: MAX_ORDER });
    checkList(errors, context.input, 'disabled', { present: true, max: MAX_ORDER });

    if (Object.keys(errors).length > 0) {
      return invalid(errors);
    }

    const { settings, layout } = await this.data.pipeline.current();
    const rearranged = ComponentsApi.rearranged(layout, context.input['order'], context.input['disabled']);

    if (typeof rearranged === 'string') {
      return invalid({ order: [rearranged] });
    }

    return json(200, {
      findings: this.judge.judge(rearranged, PanelPipeline.temporaryBans(settings)).map((finding) => ComponentsApi.finding(finding)),
    });
  }

  /**
   * POST components/trial {ip, method?, path?, user_agent?, headers?, order?, disabled?}:
   * which stage would decide a request like this, and why. With "order"
   * and "disabled", the order being edited is tried instead of the
   * stored one. Only the stages checked in memory run; nothing is
   * counted or stored.
   */
  private async trial(context: PanelContext): Promise<Reply> {
    const { input } = context;
    const errors: Record<string, string[]> = {};

    checkString(errors, input, 'ip', { required: true, max: 45 });
    checkString(errors, input, 'method', { in: Condition.METHODS });
    checkString(errors, input, 'path', { max: 2048, startsWith: '/' });
    checkString(errors, input, 'user_agent', { max: 1024 });
    checkList(errors, input, 'headers', { max: 30, itemMax: 1024 });
    checkList(errors, input, 'order', { max: MAX_ORDER });
    checkList(errors, input, 'disabled', { max: MAX_ORDER });

    if (Object.keys(errors).length > 0) {
      return invalid(errors);
    }

    const ip = IpAddress.canonical(input['ip'] as string);

    if (ip === null) {
      return invalid({ ip: [`"${String(input['ip'])}" is not a valid IP address.`] });
    }

    const headers = new Map<string, string>();

    for (const [name, value] of Object.entries((input['headers'] ?? {}) as Readonly<Record<string, string>>)) {
      if (Array.isArray(input['headers']) || !Condition.HEADER_NAME.test(name)) {
        return invalid({ headers: ['Header names are letters, digits and "-" (at most 64).'] });
      }

      headers.set(name.toLowerCase(), value);
    }

    // One user agent, as a request has: the field wins over a
    // User-Agent header, and either fills the other.
    let userAgent = (input['user_agent'] ?? '') as string;

    if (userAgent !== '') {
      headers.set('user-agent', userAgent);
    } else {
      userAgent = headers.get('user-agent') ?? '';
    }

    const { settings, layout: stored } = await this.data.pipeline.current();
    let layout = stored;

    if (given(input['order'])) {
      const rearranged = ComponentsApi.rearranged(stored, input['order'], input['disabled'] ?? []);

      if (typeof rearranged === 'string') {
        return invalid({ order: [rearranged] });
      }

      layout = rearranged;
    }

    const visitor = new Visitor(ip, {
      userAgent,
      headers,
      method: (input['method'] ?? 'GET') as string,
      path: (input['path'] ?? '/') as string,
    });
    const stages = new PanelStages(settings, this.data.traps, this.data.routes);
    const crawlers = (entry: PipelineEntry): boolean => {
      const position = layout.enabled().findIndex((other) => other.id() === entry.id());
      const bots = layout.enabled().findIndex((other) => other.id() === BuiltinStages.TRUSTED_BOTS);

      return bots !== -1 && bots < position;
    };
    const trial = new PipelineTrial((entry): Stage => {
      if (entry.component !== null) {
        return new ComponentStage(entry.component);
      }

      // Shieldon's own stages are built from the settings in force, as
      // the PHP package's StageFactory builds them; an app's stage is the
      // one in its pipeline.
      return stages.build(entry.id(), crawlers(entry)) ?? this.data.pipeline.stageOf(entry);
    });
    const result = await trial.run(layout, visitor);
    const { verdict } = result;
    const request = verdict.ban;
    const bans = new RequestedBans(this.data.rules, this.data.clock);

    return json(200, {
      verdict: {
        action: verdict.action,
        reason: verdict.reason,
        detail: verdict.detail,
        // The ban the deciding stage would ask for; the trial stores none.
        // None where the Firewall would not store it (an internal address, say).
        ban:
          request !== null && bans.asks(visitor, verdict)
            ? { seconds: request.seconds, after: request.after, within: request.within }
            : null,
      },
      stage: result.stage,
      skipped: result.skipped,
      steps: result.steps.map((step) => ({
        stage: step.stage,
        outcome: step.outcome,
        action: step.verdict?.action ?? null,
        reason: step.verdict?.reason ?? null,
        detail: step.verdict?.detail ?? null,
      })),
    });
  }

  /**
   * GET components/probes: whether the stage is switched on, every group
   * of the catalogue with its patterns and whether it is switched on, and
   * the administrator's own patterns and exceptions.
   */
  private async getProbes(): Promise<Reply> {
    const { settings, layout } = await this.data.pipeline.current();
    const stages = new PanelStages(settings, null, null);
    const off = stages.offProbeGroups();

    return json(200, {
      enabled: layout.isEnabled(BuiltinStages.PROBES),
      groups: Object.entries(stages.probeGroups()).map(([name, patterns]) => ({
        name,
        patterns: patterns.map((pattern) => pattern.toLowerCase()),
        enabled: !off.includes(name),
      })),
      custom: settings.strings('probes.patterns'),
      exceptions: settings.strings('probes.exceptions'),
    });
  }

  /**
   * POST components/probes/test {path, method?}: what the stage makes of
   * a path with the settings in force: the path as it compares it, the
   * group and pattern it matches, the exception that lets it pass, and
   * the app's route that answers it, which wins. Nothing is counted or
   * stored.
   */
  private async testProbe(context: PanelContext): Promise<Reply> {
    const { input, req } = context;
    const errors: Record<string, string[]> = {};

    checkString(errors, input, 'path', { required: true, max: ProbeCatalogue.MAX_PATH, startsWith: '/' });
    checkString(errors, input, 'method', { pattern: METHOD });

    if (Object.keys(errors).length > 0) {
      return invalid(errors);
    }

    const { settings, layout } = await this.data.pipeline.current();
    // The visitor the app's routes see as the firewall's would be: the
    // Host header, but no host or scheme of its own, which Core's
    // VisitorFactory leaves null (PANEL.md, "The read-only pages").
    const visitor = new Visitor('192.0.2.1', {
      headers: { host: req.headers.host ?? 'localhost' },
      method: ((input['method'] ?? 'GET') as string).toUpperCase(),
      path: input['path'] as string,
    });
    const match = new PanelStages(settings, null, null).probeCatalogue().find(visitor.normalizedPath);
    const route = match === null ? null : (this.data.routes?.answering(visitor) ?? null);
    const segments = ProbeCatalogue.segments(visitor.normalizedPath) ?? [];

    return json(200, {
      path: match?.path ?? `/${segments.join('/')}`,
      match: match === null ? null : { group: match.group, pattern: match.pattern },
      exception: match?.exception ?? null,
      route,
      // This port cannot tell a route that looks the path up (/{slug}) from one that serves it.
      lookup: false,
      probe: match !== null && match.isProbe() && route === null,
      enabled: layout.isEnabled(BuiltinStages.PROBES),
    });
  }

  /** `layout` in another order, or the refusal's message. */
  private static rearranged(layout: PipelineLayout, order: unknown, disabled: unknown): PipelineLayout | string {
    try {
      return layout.rearranged(Object.values(order as object), Object.values(disabled as object));
    } catch (error) {
      if (error instanceof InvalidArgumentError) {
        return error.message;
      }

      throw error;
    }
  }

  /** A stage as the contract's `PipelineStage`, with the settings that are its options. */
  private static stageJson(entry: PipelineEntry, schema: readonly string[]): Record<string, unknown> {
    const { stage } = entry;

    return {
      id: stage.id,
      name: stage.name,
      description: (entry.source === StageSource.Builtin ? CONTRACT_DESCRIPTIONS[stage.id] : undefined) ?? stage.description,
      kind: stage.kind,
      source: entry.source,
      class: entry.stageClass?.name ?? null,
      component: entry.component?.id ?? null,
      enabled: entry.enabled,
      described: stage.described,
      verdicts: stage.verdicts,
      cost: stage.cost,
      settings: schema.filter((key) => stage.settings.some((prefix) => key.startsWith(prefix))),
      translations: stage.translations,
    };
  }

  private static componentJson(component: Component, enabled: boolean): Record<string, unknown> {
    return { id: component.id, stage: component.stageId(), ...component.toArray(), enabled };
  }

  private static finding(finding: OrderFinding): Record<string, unknown> {
    return { problem: finding.problem, severity: finding.severity(), stage: finding.stage, other: finding.other };
  }

  /** What a form needs to build conditions: each field's operators, the methods, and the limits. */
  private static conditionRules(): Record<string, unknown> {
    return {
      fields: Object.fromEntries(enumCases(ConditionField).map((field) => [field, conditionFieldOperators(field)])),
      methods: Condition.METHODS,
      limits: {
        name: Component.MAX_NAME,
        description: Component.MAX_DESCRIPTION,
        conditions: Component.MAX_CONDITIONS,
        value: Condition.MAX_VALUE,
        stars: Condition.MAX_STARS,
        components: Component.MAX_COMPONENTS,
      },
    };
  }
}

