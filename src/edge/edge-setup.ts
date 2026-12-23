import type { RuleRepository } from '../contracts/rule-repository.js';
import { TrustedBotRule } from '../inspection/rules/trusted-bot-rule.js';
import type { Stage } from '../inspection/stage.js';
import type { Settings } from '../settings/settings.js';
import { DesiredBlocklist } from './desired-blocklist.js';
import { EdgeSafety } from './edge-safety.js';

/**
 * The exclusions the settings in force call for (PHP `EdgeSetup::safety()`):
 * the special-purpose ranges, `edge.never_block`, the allow list
 * (`rules.ip.allow`) and, while `edge.skip_trusted_bots` is on (the
 * default) and the trusted-crawler stage is among `stages` (the stages
 * the firewall runs, so switched on), the crawlers that stage verified.
 *
 * The firewall's sync (Shieldon.syncEdge()) and the admin panel's Edge
 * pages build their safety here, so both keep the same addresses off the
 * edge.
 *
 * @throws {InvalidEdgeSettingError} when an entry of never_block or the allow list is not an address or range.
 */
export function edgeSafetyFor(settings: Settings, stages: readonly Stage[]): EdgeSafety {
  const bots = settings.bool('edge.skip_trusted_bots', true)
    ? stages.find((stage): stage is TrustedBotRule => stage instanceof TrustedBotRule)
    : undefined;

  return new EdgeSafety({
    neverBlock: settings.strings('edge.never_block'),
    allowed: settings.strings('rules.ip.allow'),
    isTrustedBot: bots === undefined ? null : (ip) => bots.isVerified(ip),
  });
}

/**
 * What the edge firewalls should block under the settings in force (PHP
 * `EdgeSetup::desired()`): the permanent bans of `rules`, without what
 * edgeSafetyFor() excludes, at most `edge.max_entries` of them.
 *
 * @throws {InvalidEdgeSettingError} when the cap, never_block or the allow list is malformed.
 */
export function desiredBlocklistFor(
  rules: RuleRepository,
  settings: Settings,
  stages: readonly Stage[],
): DesiredBlocklist {
  return new DesiredBlocklist(rules, {
    safety: edgeSafetyFor(settings, stages),
    maxEntries: settings.int('edge.max_entries', 1000),
  });
}
