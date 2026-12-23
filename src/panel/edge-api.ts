import type { Clock } from '../contracts/clock.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { enumCases } from '../support/enum.js';
import { TrustedEdge, trustedEdgeFromName, trustedEdgeLabel } from '../enums/trusted-edge.js';
import { EdgeRanges } from '../http/edge-ranges.js';
import type { ProxyRanges } from '../http/proxy-ranges.js';
import { IpAddress } from '../net/ip-address.js';
import { IpRange } from '../net/ip-range.js';
import type { PanelContext, PanelHandler } from './context.js';
import { BLOCKLIST_VIEWS, type BlocklistView, EdgeBlocklistView } from './edge-blocklist-view.js';
import type { EdgeRangesSource } from './edge-ranges-source.js';
import { edgeSyncJson } from './firewall-api.js';
import { operation, type Operation } from './operations.js';
import { describeEdgeError, PanelEdge } from './panel-edge.js';
import type { PanelSettings } from './panel-settings.js';
import { checkQuery, pageOf, paging, queryOf } from './query.js';
import { error, invalid, json, type Reply } from './replies.js';

/** The largest page of a blocklist (PHP `EdgeBlocklistController::MAX_PER_PAGE`). */
const BLOCKLIST_PER_PAGE = 100;

/** The largest page of an edge's ranges (PHP `EdgeRangesController::MAX_PER_PAGE`). */
const RANGES_PER_PAGE = 200;

/** A search of a blocklist: an address or a part of one (PHP `EdgeBlocklistController::show()`). */
const BLOCKLIST_SEARCH = /^[0-9A-Fa-f:./ ]*$/;

/** The edge providers and networks a path names (Laravel's `whereIn`). */
const PROVIDERS = Object.keys(PanelEdge.DRIVERS).join('|');

const EDGES = enumCases(TrustedEdge).join('|');

/** What the edge pages read. */
export interface EdgeData {
  settings: PanelSettings;
  edge: PanelEdge;
  rules: RuleRepository;
  ranges: EdgeRangesSource;
  clock: Clock;
}

/**
 * The edge firewalls' read-only pages (PHP `EdgeController::show()` and
 * `test()`, `EdgeBlocklistController::show()`, the reads of
 * `EdgeRangesController`): getEdge, testEdgeProvider, getEdgeBlocklist,
 * listEdgeRanges, getEdgeRanges and checkEdgeRange. Only the providers'
 * names, counts and safe messages are shown, never a credential.
 *
 * @internal Not exported from the package root.
 */
export class EdgeApi {
  private readonly blocklist: EdgeBlocklistView;

  constructor(private readonly data: EdgeData) {
    this.blocklist = new EdgeBlocklistView(data.edge, data.rules, data.clock);
  }

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    const view = ['edge:view'];

    return [
      operation({ operationId: 'getEdge', method: 'GET', path: '/api/edge', auth: 'signed_in', permissions: view }, () =>
        this.getEdge(),
      ),
      operation(
        {
          operationId: 'testEdgeProvider',
          method: 'POST',
          path: '/api/edge/test/{provider}',
          auth: 'signed_in',
          permissions: ['edge:test'],
          throttle: { limit: 10, minutes: 1, bucket: 'edge-test' },
          where: { provider: PROVIDERS },
        },
        (context) => this.test(context),
      ),
      operation(
        {
          operationId: 'getEdgeBlocklist',
          method: 'GET',
          path: '/api/edge/blocklist/{provider}',
          auth: 'signed_in',
          permissions: view,
          where: { provider: PROVIDERS },
        },
        (context) => this.getBlocklist(context),
      ),
      operation(
        { operationId: 'listEdgeRanges', method: 'GET', path: '/api/edge/ranges', auth: 'signed_in', permissions: view },
        () => this.listRanges(),
      ),
      operation(
        {
          operationId: 'getEdgeRanges',
          method: 'GET',
          path: '/api/edge/ranges/{edge}',
          auth: 'signed_in',
          permissions: view,
          where: { edge: EDGES },
        },
        (context) => this.getRanges(context),
      ),
      operation(
        {
          operationId: 'checkEdgeRange',
          method: 'GET',
          path: '/api/edge/ranges/{edge}/check',
          auth: 'signed_in',
          permissions: view,
          where: { edge: EDGES },
        },
        (context) => this.checkRange(context),
      ),
    ];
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

  /**
   * POST edge/test/{provider}: build the provider from the settings in
   * force, listed in `edge.drivers` or not, and read its list. Nothing is
   * changed. A failure is a result, not an error: 200 with "ok" false and
   * a safe message.
   */
  private async test(context: PanelContext): Promise<Reply> {
    const name = context.params['provider'] ?? '';

    try {
      const edge = await this.data.edge.provider(await this.data.settings.load(), name);
      const held = (await edge.read()).count();

      return json(200, { ok: true, provider: edge.provider(), held });
    } catch (failure) {
      return json(200, { ok: false, provider: PanelEdge.DRIVERS[name], message: describeEdgeError(failure) });
    }
  }

  /** GET edge/blocklist/{provider}?view=held|pending|excluded&search=&page=&per_page= */
  private async getBlocklist(context: PanelContext): Promise<Reply> {
    const checked = checkQuery(queryOf(context.req), {
      view: { kind: 'in', values: BLOCKLIST_VIEWS },
      search: {
        kind: 'string',
        max: 64,
        pattern: {
          regex: BLOCKLIST_SEARCH,
          message: 'Search by an address or a part of one: digits, a to f, dots, colons and a slash.',
        },
      },
      page: { kind: 'integer', min: 1, max: 1_000_000 },
      per_page: { kind: 'integer', min: 1, max: BLOCKLIST_PER_PAGE },
    });

    if (checked.errors !== null) {
      return invalid(checked.errors);
    }

    const { values } = checked;

    const name = context.params['provider'] ?? '';
    const settings = await this.data.settings.load();

    if (!PanelEdge.drivers(settings).includes(name)) {
      return error(context.req, 404);
    }

    const { page } = pageOf(values);
    const perPage = Number(values.per_page?.trim() ?? 50);

    return json(
      200,
      await this.blocklist.page(settings, name, (values.view ?? 'held') as BlocklistView, values.search ?? '', page, perPage),
    );
  }

  /** GET edge/ranges: each edge network, its ranges counted. */
  private async listRanges(): Promise<Reply> {
    const edges = await Promise.all(enumCases(TrustedEdge).map(async (edge) => this.summary(await this.data.ranges.ranges(edge))));

    return json(200, { preset: this.preset(), edges });
  }

  /** GET edge/ranges/{edge}?search=&page=&per_page= */
  private async getRanges(context: PanelContext): Promise<Reply> {
    const checked = checkQuery(queryOf(context.req), {
      search: { kind: 'string', max: 64 },
      page: { kind: 'integer', min: 1, max: 1_000_000 },
      per_page: { kind: 'integer', min: 1, max: RANGES_PER_PAGE },
    });

    if (checked.errors !== null) {
      return invalid(checked.errors);
    }

    const { values } = checked;
    const ranges = await this.data.ranges.ranges(trustedEdgeFromName(context.params['edge'] ?? ''));
    const search = (values.search ?? '').trim().toLowerCase();
    const { page } = pageOf(values);
    const perPage = Number(values.per_page?.trim() ?? 100);
    const matching = search === '' ? ranges.ranges : ranges.ranges.filter((range) => range.includes(search));

    return json(200, {
      data: matching.slice((page - 1) * perPage, page * perPage),
      meta: { ...paging(matching.length, page, perPage), edge: this.summary(ranges) },
    });
  }

  /** GET edge/ranges/{edge}/check?ip=: whether an address is inside the edge's ranges, and the range that holds it. */
  private async checkRange(context: PanelContext): Promise<Reply> {
    const given = queryOf(context.req).get('ip') ?? '';

    if (given === '') {
      return invalid({ ip: ['The ip field is required.'] });
    }

    if (Array.from(given).length > 64) {
      return invalid({ ip: ['The ip field must not be greater than 64 characters.'] });
    }

    const ip = IpAddress.canonical(given);

    if (ip === null) {
      return invalid({ ip: [`"${given}" is not a valid IP address.`] });
    }

    const ranges = await this.data.ranges.ranges(trustedEdgeFromName(context.params['edge'] ?? ''));
    const range = ranges.ranges.find((candidate) => IpRange.parse(candidate).contains(ip)) ?? null;

    return json(200, { ip, inside: range !== null, range });
  }

  /** The trusted-proxy preset of the firewall, as an edge; null for none, or a name that is none. */
  private preset(): TrustedEdge | null {
    const preset = this.data.edge.trustedProxy;

    try {
      return preset === null || preset.trim() === '' ? null : trustedEdgeFromName(preset);
    } catch {
      return null;
    }
  }

  /** An edge's ranges as the contract's `EdgeRanges`. */
  private summary(ranges: ProxyRanges): Record<string, unknown> {
    const ipv4 = ranges.ranges.filter((range) => !range.includes(':')).length;

    return {
      edge: ranges.edge,
      label: trustedEdgeLabel(ranges.edge),
      active: this.preset() === ranges.edge,
      refreshed: ranges.refreshed,
      edited: ranges.edited,
      updated: ranges.updated,
      source: ranges.source,
      problem: ranges.problem,
      ipv4,
      ipv6: ranges.ranges.length - ipv4,
      refreshable: EdgeRanges.SOURCES[ranges.edge] !== undefined,
      published: EdgeRanges.SOURCES[ranges.edge] ?? (ranges.edge === TrustedEdge.Azure ? EdgeRanges.AZURE_DOWNLOAD : null),
    };
  }
}
