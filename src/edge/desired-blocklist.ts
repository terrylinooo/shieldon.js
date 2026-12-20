import type { EdgeBlocklist } from '../contracts/edge-blocklist.js';
import type { RuleRepository } from '../contracts/rule-repository.js';
import { EdgeExclusion } from '../enums/edge-exclusion.js';
import { Reason } from '../enums/reason.js';
import { RuleType } from '../enums/rule-type.js';
import type { Rule } from '../rules/rule.js';
import { assertInt } from '../support/php.js';
import { DesiredSet } from './desired-set.js';
import { EdgeEntry } from './edge-entry.js';
import { EdgeSafety } from './edge-safety.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

/** The settings of a DesiredBlocklist. */
export interface DesiredBlocklistOptions {
  /** The addresses never pushed; reserved ranges only by default. */
  safety?: EdgeSafety;
  /**
   * The most entries pushed to one provider, 1000 by default; the most
   * recent bans are kept. Keep it within the provider's own limit.
   */
  maxEntries?: number;
}

/**
 * Works out what an edge firewall should block: the site's active
 * permanent bans (RuleType.Deny rules: manual bans, with or without an
 * expiry, escalated bans, and bans a stage asked for without an expiry),
 * without the addresses EdgeSafety protects, at most `maxEntries` of
 * them: the manual bans first, then the others, each most recent first,
 * so automatic bans never push an administrator's off the edge.
 *
 * A ban a stage asked for with an expiry (the honeypot's day, say) stays
 * with the firewall: it ends soon, and a flood of them would fill the
 * edge's list. Such bans are never read either: RuleRepository.edgeBans()
 * gives only the bans pushed, page by page by key, so a sync reads at
 * most what the cap lets through (and the bans excluded on the way),
 * however many automatic bans there are.
 *
 * Temporary bans (RuleType.TemporaryDeny) are never pushed: the firewall
 * challenges those visitors, and a CAPTCHA they solve lifts the ban,
 * which an edge that drops them would never let them reach.
 */
export class DesiredBlocklist {
  /** Rules read per page. */
  static readonly PAGE = 500;

  private readonly safety: EdgeSafety;

  private readonly maxEntries: number;

  /**
   * @throws {InvalidEdgeSettingError} when `maxEntries` is below one.
   * @throws {TypeError} when `maxEntries` is not an integer.
   */
  constructor(
    private readonly rules: RuleRepository,
    options: DesiredBlocklistOptions = {},
  ) {
    const maxEntries = options.maxEntries ?? 1000;
    assertInt(maxEntries, 'maxEntries');

    if (maxEntries < 1) {
      throw new InvalidEdgeSettingError(`max_entries must be at least 1, ${String(maxEntries)} given.`, 'max_entries');
    }

    this.safety = options.safety ?? new EdgeSafety();
    this.maxEntries = maxEntries;
    Object.freeze(this);
  }

  /**
   * The set `edge` should hold, in its own form (EdgeBlocklist.normalize()).
   *
   * Rejects when the rules cannot be read or a safety check fails:
   * nothing is pushed then, rather than a set built on half the facts.
   */
  async for(edge: EdgeBlocklist): Promise<DesiredSet> {
    const entries = new Map<string, EdgeEntry>();
    const excluded: Partial<Record<EdgeExclusion, number>> = {};
    let examined = 0;

    // The manual bans, then the rest; only the bans pushed are read
    // (RuleRepository.edgeBans()), page by page by key, up to the cap.
    for (const manual of [true, false]) {
      let after: Rule | null = null;
      let page: readonly Rule[];

      do {
        page = await this.rules.edgeBans(manual, DesiredBlocklist.PAGE, after);
        after = page.at(-1) ?? null;

        for (const rule of page) {
          if (entries.size >= this.maxEntries) {
            // The rest are not examined: an upper bound of the bans the
            // cap keeps out, without the cost of checking them.
            const overCap = Math.max(0, (await this.rules.countEdgeBans()) - examined);

            return new DesiredSet([...entries.values()], excluded, overCap);
          }

          examined++;
          const entry = edge.normalize(EdgeEntry.fromRule(rule));

          if (entry === null) {
            excluded[EdgeExclusion.Unsupported] = (excluded[EdgeExclusion.Unsupported] ?? 0) + 1;
            continue;
          }

          // A driver may merge addresses into one range.
          if (entries.has(entry.cidr)) {
            continue;
          }

          const why = await this.safety.exclusion(entry);

          if (why !== null) {
            excluded[why] = (excluded[why] ?? 0) + 1;
            continue;
          }

          entries.set(entry.cidr, entry);
        }
      } while (page.length === DesiredBlocklist.PAGE);
    }

    return new DesiredSet([...entries.values()], excluded);
  }

  /**
   * Whether a ban stored now goes to the edge: a permanent ban, that is,
   * not one a stage asked for with an expiry.
   */
  static pushes(rule: Rule): boolean {
    return rule.type === RuleType.Deny && (rule.expiresAt === null || rule.reason === Reason.ManualBan);
  }
}
