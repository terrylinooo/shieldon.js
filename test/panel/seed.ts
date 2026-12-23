/*
 * contracts/panel/seed.json loaded into the panel's stores, as the
 * contract's README ("The seed") says: the accounts with their passwords
 * hashed, their TOTP secrets sealed and their recovery codes hashed, the
 * two-factor policy, and the clock at the seed's frozen `now`. Shared by
 * the case replay (cases.test.ts) and the screenshots' server
 * (seed-server.ts), so it imports nothing of vitest.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Permissions } from '../../src/access/permissions.js';
import { RecoveryCodes } from '../../src/auth/recovery-codes.js';
import { FrozenClock } from '../../src/clock/frozen-clock.js';
import { Role, roleGrant } from '../../src/enums/role.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { InMemorySessionStore } from '../../src/panel/in-memory-session-store.js';
import { InMemoryTwoFactorPolicyStore } from '../../src/panel/in-memory-two-factor-policy-store.js';
import { Component } from '../../src/components/component.js';
import { EdgeSyncResult } from '../../src/edge/edge-sync-result.js';
import { Action } from '../../src/enums/action.js';
import { AuditActorType } from '../../src/enums/audit-actor-type.js';
import { AuditEvent } from '../../src/enums/audit-event.js';
import { Reason } from '../../src/enums/reason.js';
import { RuleType } from '../../src/enums/rule-type.js';
import type { Stage } from '../../src/inspection/stage.js';
import { InspectionPipeline } from '../../src/inspection/inspection-pipeline.js';
import { LogEntry } from '../../src/logs/log-entry.js';
import { AuditQuery } from '../../src/panel/audit-query.js';
import { InMemoryAuditStore } from '../../src/panel/in-memory-audit-store.js';
import type { PanelAuditRecord } from '../../src/panel/panel-audit.js';
import { KeyedSecretBox } from '../../src/panel/keyed-secret-box.js';
import { Panel, type PanelOptions } from '../../src/panel/panel.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { FrequencyFilter } from '../../src/inspection/filters/frequency-filter.js';
import { HeaderRule } from '../../src/inspection/rules/header-rule.js';
import { HoneypotRule } from '../../src/inspection/rules/honeypot-rule.js';
import { IpRule } from '../../src/inspection/rules/ip-rule.js';
import { ProbeRule } from '../../src/inspection/rules/probe-rule.js';
import { RuleListRule } from '../../src/inspection/rules/rule-list-rule.js';
import { TrustedBotRule } from '../../src/inspection/rules/trusted-bot-rule.js';
import { UserAgentRule } from '../../src/inspection/rules/user-agent-rule.js';
import { InMemoryComponentRepository } from '../../src/storage/in-memory-component-repository.js';
import { Rule } from '../../src/rules/rule.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { InMemoryEdgeStateRepository } from '../../src/storage/in-memory-edge-state-repository.js';
import { InMemoryLogRepository } from '../../src/storage/in-memory-log-repository.js';
import { InMemoryRuleRepository } from '../../src/storage/in-memory-rule-repository.js';
import { InMemorySettingsRepository } from '../../src/storage/in-memory-settings-repository.js';
import { SettingsSchema } from '../../src/settings/settings-schema.js';
import { SettingType } from '../../src/enums/setting-type.js';
import { enumCases, enumTryFrom } from '../../src/support/enum.js';
import { FakeCloudflare } from '../fakes/fake-cloudflare.js';

const contract = fileURLToPath(new URL('../../contracts/panel/', import.meta.url));

export interface SeedUser {
  id: number;
  username: string;
  name: string;
  role: string;
  permissions: string[] | null;
  password: string;
  two_factor: { secret: string; confirmed_at: string | null; recovery_codes: string[] } | null;
  last_login_at: string | null;
  last_login_ip: string | null;
  created_at: string;
  updated_at: string;
}

export interface SeedRule {
  ip: string;
  type: string;
  reason: string;
  created_at: string;
  expires_at: string | null;
  attempts: number;
  last_attempt_at: string | null;
}

export interface SeedLog {
  id: number;
  ip: string;
  action: string;
  reason: string | null;
  detail: string | null;
  method: string;
  path: string;
  user_agent: string;
  occurred_at: string;
}

export interface SeedAudit {
  id: number;
  actor: { type: string; id: string | null; name: string };
  event: string;
  target: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface SeedSync {
  name: string;
  provider: string;
  synced_at: string;
  added: number;
  removed: number;
  unchanged: number;
  duplicates: number;
  over_cap: number;
  excluded: Record<string, number>;
  error: string | null;
  held: string[] | null;
}

export interface Seed {
  now: string;
  client: { ip: string; user_agent: string };
  users: SeedUser[];
  two_factor_policy: string[];
  rules: SeedRule[];
  logs: SeedLog[];
  audit: SeedAudit[];
  components: unknown[];
  pipeline: { order: string[]; disabled: string[]; enabled: string[] };
  settings: Record<string, unknown>;
  edge: { syncs: SeedSync[]; cloudflare: { items: string[] } };
}

/** The seed, read afresh: a case may not change what the next one loads. */
export function readSeed(): Seed {
  return JSON.parse(readFileSync(join(contract, 'seed.json'), 'utf8')) as Seed;
}

export const SEED_SECRET = 'the-seed-panel-secret-key-0123456789abcdef';

/** Seconds of a contract time. */
export function seconds(time: string): number {
  return Date.parse(time) / 1000;
}

export interface SeededPanel {
  panel: Panel;
  seed: Seed;
  clock: FrozenClock;
  accounts: InMemoryAccountStore;
  sessions: InMemorySessionStore;
  audit: InMemoryAuditStore;
  rules: InMemoryRuleRepository;
  logs: InMemoryLogRepository;
  settings: InMemorySettingsRepository;
  edgeState: InMemoryEdgeStateRepository;
  cloudflare: FakeCloudflare;
}

/** The audit entries recorded after the seed's (27), oldest first. */
export async function recorded(seeded: { audit: InMemoryAuditStore; seed: Seed }): Promise<PanelAuditRecord[]> {
  const all = await seeded.audit.query(new AuditQuery({ limit: 1000 }));

  return all.filter((record) => record.id > seeded.seed.audit.length).reverse();
}

/** A contract time as a Date. */
function at(time: string): Date {
  return new Date(Date.parse(time));
}

/**
 * The app's pipeline the seed's cases were taken with: the stages of the
 * PHP package's config/shieldon.php ("stages"), in their order. The seed's
 * stored order and switches (its `pipeline` section, loaded as settings)
 * and its components go over it on the Rule components page. The stages
 * are not built (no case runs a visitor through the firewall): the panel
 * reads only their classes, and builds those a dry run needs from the
 * settings.
 */
function seedPipeline(): InspectionPipeline {
  const configured = [IpRule, RuleListRule, TrustedBotRule, HoneypotRule, ProbeRule, UserAgentRule, HeaderRule, FrequencyFilter];

  return new InspectionPipeline(configured.map((stage) => Object.create(stage.prototype) as Stage));
}

/** The seed's settings as stored: each credential sealed, as UpdateSettings stores it. */
function storedSettings(seed: Seed, box: KeyedSecretBox): Map<string, unknown> {
  const schema = SettingsSchema.defaults();
  const stored = new Map<string, unknown>();

  for (const [key, value] of [
    ...Object.entries(seed.settings),
    ['pipeline.order', seed.pipeline.order],
    ['pipeline.enabled', seed.pipeline.enabled],
    ['pipeline.disabled', seed.pipeline.disabled],
  ] as const) {
    const secret = schema.has(key) && schema.setting(key).type === SettingType.Secret && typeof value === 'string';

    stored.set(key, secret ? box.seal(value) : value);
  }

  return stored;
}

/**
 * A panel on a freshly loaded seed: empty stores, then seed.json, the
 * clock at its `now`. Passwords are hashed with few iterations, to keep
 * the replay fast (the iterations are the hasher's, so none is rehashed).
 */
export async function loadSeed(options: Partial<PanelOptions> = {}): Promise<SeededPanel> {
  const seed = readSeed();
  const clock = new FrozenClock(seconds(seed.now));
  const accounts = new InMemoryAccountStore();
  const sessions = new InMemorySessionStore();
  const hasher = new PasswordHasher({ iterations: 10 });
  const audit = new InMemoryAuditStore();
  const rules = new InMemoryRuleRepository(clock);
  const logs = new InMemoryLogRepository();
  const settings = new InMemorySettingsRepository();
  const edgeState = new InMemoryEdgeStateRepository();
  const cloudflare = new FakeCloudflare();
  const settingsSecrets = new KeyedSecretBox(SEED_SECRET, 'shieldon settings');
  const policy = new InMemoryTwoFactorPolicyStore(
    enumCases(Role).filter((role) => seed.two_factor_policy.includes(role)),
  );
  const panel = new Panel({
    secretKey: SEED_SECRET,
    accounts,
    sessions,
    clock,
    hasher,
    twoFactorPolicy: policy,
    counters: new InMemoryCounterStore(clock),
    audit,
    rules,
    logs,
    settings,
    settingsSecrets,
    edgeState,
    edgeHttp: cloudflare,
    pipeline: seedPipeline(),
    components: new InMemoryComponentRepository(
      seed.components.map((data) => Component.fromArray(data, (data as { id: number }).id)),
    ),
    ...options,
  });

  for (const rule of seed.rules) {
    await rules.save(
      new Rule(
        rule.ip,
        enumTryFrom(RuleType, rule.type) ?? RuleType.Deny,
        enumTryFrom(Reason, rule.reason) ?? Reason.ManualBan,
        at(rule.created_at),
        rule.expires_at === null ? null : at(rule.expires_at),
        rule.attempts,
        rule.last_attempt_at === null ? null : at(rule.last_attempt_at),
      ),
    );
  }

  for (const entry of [...seed.logs].sort((a, b) => a.id - b.id)) {
    await logs.append(
      new LogEntry(entry.ip, enumTryFrom(Action, entry.action) ?? Action.Deny, enumTryFrom(Reason, entry.reason) ?? null, at(entry.occurred_at), {
        detail: entry.detail,
        method: entry.method,
        path: entry.path,
        userAgent: entry.user_agent,
      }),
    );
  }

  for (const entry of [...seed.audit].sort((a, b) => a.id - b.id)) {
    await audit.record({
      actor: {
        type: enumTryFrom(AuditActorType, entry.actor.type) ?? AuditActorType.Console,
        id: entry.actor.id,
        name: entry.actor.name,
      },
      event: enumTryFrom(AuditEvent, entry.event) ?? AuditEvent.Login,
      target: entry.target,
      before: entry.before,
      after: entry.after,
      ip: entry.ip,
      userAgent: entry.user_agent,
      createdAt: seconds(entry.created_at),
    });
  }

  await settings.put(storedSettings(seed, settingsSecrets));

  for (const sync of seed.edge.syncs) {
    await edgeState.record(
      new EdgeSyncResult(sync.name, sync.provider, false, {
        added: sync.added,
        removed: sync.removed,
        unchanged: sync.unchanged,
        duplicates: sync.duplicates,
        overCap: sync.over_cap,
        excluded: sync.excluded,
        error: sync.error,
        held: sync.held,
      }),
      at(sync.synced_at),
    );
  }

  cloudflare.seed(seed.edge.cloudflare.items);

  for (const user of seed.users) {
    const role = enumTryFrom(Role, user.role) ?? Role.Viewer;
    const id = await accounts.insert(
      {
        username: user.username,
        name: user.name,
        passwordHash: await hasher.hash(user.password),
        role,
        permissions: roleGrant(role, user.permissions === null ? null : Permissions.of(user.permissions)),
      },
      seconds(user.created_at),
    );

    if (id !== user.id) {
      throw new Error(`The seed's account ${user.username} got id ${String(id)}, not ${String(user.id)}.`);
    }

    if (user.two_factor !== null) {
      await accounts.setTwoFactor(
        id,
        {
          secret: panel.secrets.seal(user.two_factor.secret),
          confirmedAt: user.two_factor.confirmed_at === null ? null : seconds(user.two_factor.confirmed_at),
          recovery: RecoveryCodes.hashAll(user.two_factor.recovery_codes),
          lastStep: null,
        },
        seconds(user.updated_at),
      );
    }

    if (user.last_login_at !== null) {
      await accounts.recordLogin(id, seconds(user.last_login_at), user.last_login_ip);
    }
  }

  return { panel, seed, clock, accounts, sessions, audit, rules, logs, settings, edgeState, cloudflare };
}
