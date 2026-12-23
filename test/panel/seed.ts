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
import type { PanelAuditEntry, PanelAuditTrail } from '../../src/panel/panel-audit.js';
import { Panel, type PanelOptions } from '../../src/panel/panel.js';
import { PasswordHasher } from '../../src/panel/password-hasher.js';
import { isoTime } from '../../src/panel/replies.js';
import { InMemoryCounterStore } from '../../src/storage/in-memory-counter-store.js';
import { enumCases, enumTryFrom } from '../../src/support/enum.js';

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

export interface Seed {
  now: string;
  client: { ip: string; user_agent: string };
  users: SeedUser[];
  two_factor_policy: string[];
  audit: unknown[];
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

/** An audit trail that keeps its entries, numbered after the seed's (27): the next is 28. */
export class RecordingAuditTrail implements PanelAuditTrail {
  readonly entries: (PanelAuditEntry & { id: number })[] = [];

  constructor(private readonly firstId: number) {}

  record(entry: PanelAuditEntry): Promise<void> {
    this.entries.push({ ...entry, id: this.firstId + this.entries.length });

    return Promise.resolve();
  }

  /** The newest first, as the contract's `AuditEntry` (GET /api/audit). */
  json(): Record<string, unknown>[] {
    return [...this.entries].reverse().map((entry) => ({
      id: entry.id,
      actor: entry.actor,
      event: entry.event,
      resource: entry.event.split('.')[0],
      target: entry.target,
      before: entry.before,
      after: entry.after,
      ip: entry.ip,
      user_agent: entry.userAgent,
      created_at: isoTime(entry.createdAt),
    }));
  }
}

export interface SeededPanel {
  panel: Panel;
  seed: Seed;
  clock: FrozenClock;
  accounts: InMemoryAccountStore;
  sessions: InMemorySessionStore;
  audit: RecordingAuditTrail;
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
  const audit = new RecordingAuditTrail(seed.audit.length + 1);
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
    ...options,
  });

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

  return { panel, seed, clock, accounts, sessions, audit };
}
