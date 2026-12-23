import type { DescribedStage } from '../inspection/described-stage.js';
import { CookieFilter } from '../inspection/filters/cookie-filter.js';
import { FrequencyFilter } from '../inspection/filters/frequency-filter.js';
import { MultiSessionFilter } from '../inspection/filters/multi-session-filter.js';
import { RefererFilter } from '../inspection/filters/referer-filter.js';
import { SessionLimitFilter } from '../inspection/filters/session-limit-filter.js';
import { HeaderRule } from '../inspection/rules/header-rule.js';
import { HoneypotRule } from '../inspection/rules/honeypot-rule.js';
import { IpRule } from '../inspection/rules/ip-rule.js';
import { ProbeRule } from '../inspection/rules/probe-rule.js';
import { RdnsRule } from '../inspection/rules/rdns-rule.js';
import { RuleListRule } from '../inspection/rules/rule-list-rule.js';
import { TrustedBotRule } from '../inspection/rules/trusted-bot-rule.js';
import { UserAgentRule } from '../inspection/rules/user-agent-rule.js';
import type { StageClass } from './pipeline-entry.js';

/**
 * Shieldon's own stages, in the order they make sense in: the rules that
 * allow first, then the honeypot and the scanner probes (which ban, so
 * they wait for every stage that allows), the cheap rules that deny, the
 * DNS rule, and the filters. A built-in stage the configuration leaves
 * out is still offered on the Rule components page, switched off, at its
 * place in this order.
 */
export class BuiltinStages {
  static readonly CLASSES: readonly (DescribedStage & StageClass)[] = Object.freeze([
    IpRule,
    RuleListRule,
    TrustedBotRule,
    HoneypotRule,
    ProbeRule,
    UserAgentRule,
    HeaderRule,
    RdnsRule,
    FrequencyFilter,
    CookieFilter,
    RefererFilter,
    MultiSessionFilter,
    SessionLimitFilter,
  ]);

  /** The ids the order judge knows by name. */
  static readonly IP = 'ip';

  static readonly RULE_LIST = 'rule_list';

  static readonly TRUSTED_BOTS = 'trusted_bots';

  static readonly HONEYPOT = 'honeypot';

  static readonly PROBES = 'probes';

  static readonly FREQUENCY = 'frequency';

  static readonly SESSION_LIMIT = 'session_limit';

  /** The class of Shieldon's own stage of `id`; null when none has it. */
  static classOf(id: string): (DescribedStage & StageClass) | null {
    return BuiltinStages.CLASSES.find((stageClass) => stageClass.describe().id === id) ?? null;
  }

  /** Whether `stageClass` is one of Shieldon's own stage classes (PHP takes a class-string). */
  static isBuiltin(stageClass: unknown): boolean {
    return (BuiltinStages.CLASSES as readonly unknown[]).includes(stageClass);
  }
}
