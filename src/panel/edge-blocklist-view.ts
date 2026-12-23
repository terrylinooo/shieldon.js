import type { Clock } from '../contracts/clock.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { DesiredBlocklist } from '../edge/desired-blocklist.js';
import { EdgeEntry } from '../edge/edge-entry.js';
import type { Rule } from '../rules/rule.js';
import type { Settings } from '../settings/settings.js';
import { EdgeStateValues } from '../storage/edge-state-values.js';
import { edgeSyncJson, ruleJson } from './firewall-api.js';
import { PanelEdge } from './panel-edge.js';
import { paging } from './query.js';

/** The views of a provider's blocklist. */
export const BLOCKLIST_VIEWS = ['held', 'pending', 'excluded'] as const;

export type BlocklistView = (typeof BLOCKLIST_VIEWS)[number];

/** One page of a provider's blocklist, as the contract's `EdgeBlocklistPage`. */
export interface BlocklistPage {
  data: Record<string, unknown>[];
  meta: Record<string, unknown>;
}

/** The ban examined for a held entry, and why it is kept off. */
type Match = readonly [Rule, string | null];

/**
 * One edge provider's blocklist, for the panel, a page at a time (PHP
 * `EdgeBlocklistView`):
 *
 * - "held": the entries it held after its last sync, as the sync recorded
 *   them (EdgeStateRepository), each with the permanent ban it stands for
 *   and whether the next sync keeps it ("kept") or takes it off
 *   ("removing": no active permanent ban, an exclusion such as
 *   never_block, or the cap);
 * - "pending": permanent bans it does not hold yet, which the next sync
 *   adds;
 * - "excluded": permanent bans kept off it, with the EdgeExclusion value.
 *
 * Where a ban stands comes from PanelEdge.forBans(), and the cap is
 * applied as DesiredBlocklist applies it: the most recent bans first, an
 * entry a driver merged into one already counted skipped, those past the
 * cap not examined (counted in "over_cap"). So the work is bounded by the
 * cap, as a sync's is. The provider itself is never asked.
 *
 * @internal Not exported from the package root.
 */
export class EdgeBlocklistView {
  constructor(
    private readonly edge: PanelEdge,
    private readonly rules: RuleRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * @param search A part of an address (EdgeStateValues.search()); one no address has matches nothing.
   */
  async page(
    settings: Settings,
    name: string,
    view: BlocklistView,
    given: string,
    page: number,
    perPage: number,
  ): Promise<BlocklistPage> {
    const now = this.clock.now();
    const search = EdgeStateValues.search(given);
    const offset = (page - 1) * perPage;
    const cap = settings.int('edge.max_entries', 1000);
    const state = this.edge.state;
    const listing = view === 'held' && search !== null;

    // The held entries of this page, matched to their bans below.
    const held = new Map<string, Match | null>(
      (listing ? await state.entries(name, search, perPage, offset) : []).map((cidr) => [cidr, null]),
    );
    let total = listing ? await state.countEntries(name, search) : 0;
    const items: Record<string, unknown>[] = [];
    const counts = { held: await state.countEntries(name), pending: 0, excluded: 0, removing: 0 };
    const seen = new Set<string>();
    let keptHeld = 0;
    let examined = 0;
    let overCap = 0;

    // The bans the sync pushes, in its order (DesiredBlocklist.for()):
    // the manual bans, then the rest. A ban a stage asked for with an
    // expiry is never pushed, so it waits for nothing here.
    examine: for (const manual of [true, false]) {
      let after: Rule | null = null;
      let rules: readonly Rule[];

      do {
        rules = await this.rules.edgeBans(manual, DesiredBlocklist.PAGE, after);
        after = rules.at(-1) ?? null;
        for (const { rule, held: isHeld, reason, cidr } of await this.edge.forBans(name, rules, settings)) {
          if (seen.size >= cap) {
            overCap = Math.max(0, (await this.rules.countEdgeBans()) - examined);

            break examine;
          }

          examined++;
          // The entry as pushed; the address itself when the provider cannot hold it (no "/", so never a held CIDR).
          const key = cidr ?? rule.ip;

          // A ban whose entry the provider holds for an earlier one.
          if (seen.has(key)) {
            continue;
          }

          if (held.has(key)) {
            held.set(key, [rule, reason]);
          }

          const status = reason !== null ? 'excluded' : isHeld ? 'held' : 'pending';

          if (reason === null) {
            seen.add(key);
          }

          if (status === 'held') {
            keptHeld++;
            continue;
          }

          counts[status]++;

          if (status === view && search !== null && (search === '' || key.includes(search))) {
            if (total >= offset && items.length < perPage) {
              items.push(EdgeBlocklistView.item(key, status, reason, rule, now));
            }

            total++;
          }
        }
      } while (rules.length === DesiredBlocklist.PAGE);
    }

    for (const [cidr, match] of held) {
      items.push(await this.heldItem(cidr, match, now));
    }

    counts.removing = Math.max(0, counts.held - keptHeld);
    const sync = (await state.syncs()).find((record) => record.name === name) ?? null;

    return {
      data: items,
      meta: {
        ...paging(total, page, perPage),
        name,
        provider: sync?.provider ?? PanelEdge.DRIVERS[name] ?? name,
        view,
        counts,
        over_cap: overCap,
        max_entries: cap,
        dry_run: settings.bool('edge.dry_run', false),
        sync_on_change: settings.bool('edge.sync_on_change', true),
        // No queue here: a sync runs when the app runs one, so none is ever waiting.
        sync_queued: false,
        sync: sync === null ? null : edgeSyncJson(sync),
      },
    };
  }

  /**
   * A held entry: kept when it stands for a ban the next sync pushes,
   * removing otherwise, with why.
   */
  private async heldItem(cidr: string, match: Match | null, now: Date): Promise<Record<string, unknown>> {
    if (match !== null) {
      const [rule, reason] = match;

      return EdgeBlocklistView.item(cidr, reason === null ? 'kept' : 'removing', reason, rule, now);
    }

    // Not among the bans examined: a ban past the cap, or none at all.
    const entry = new EdgeEntry(cidr);
    const rule = entry.isSingleAddress() ? await this.rules.find(entry.notation()) : null;

    return rule !== null && DesiredBlocklist.pushes(rule)
      ? EdgeBlocklistView.item(cidr, 'removing', 'over_cap', rule, now)
      : EdgeBlocklistView.item(cidr, 'removing', 'no_ban', null, now);
  }

  private static item(
    cidr: string,
    status: string,
    reason: string | null,
    rule: Rule | null,
    now: Date,
  ): Record<string, unknown> {
    return {
      cidr,
      address: new EdgeEntry(cidr).notation(),
      status,
      reason,
      rule: rule === null ? null : ruleJson(rule, now),
    };
  }
}
