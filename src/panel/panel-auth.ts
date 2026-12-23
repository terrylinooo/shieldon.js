import type { Permissions } from '../access/permissions.js';
import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import { safeEqual } from '../support/crypto.js';
import type { Account } from './account.js';
import type { Accounts } from './accounts.js';
import type { PanelSession } from './sessions.js';
import type { TwoFactorPolicyStore } from './two-factor-policy-store.js';

/** Who is signed in (PHP `PanelActor`). */
export interface PanelActor {
  account: Account;
  permissions: Permissions;
  /** The role must use two-factor authentication and the account has not set it up: only the "setup" operations answer. */
  mustSetUpTwoFactor: boolean;
}

/**
 * Who is signed in to the admin panel, from the request's session (PHP
 * `PanelAuth`, "shieldon" mode): the account a session holds, while its
 * password is the one it signed in with; a sign-in waiting for its code,
 * for 5 minutes; and sudo mode, the password or a code given within 15
 * minutes.
 *
 * @internal Not exported from the package root.
 */
export class PanelAuth {
  /** Sensitive changes need the password or a code within this time. */
  static readonly CONFIRM_SECONDS = 900;

  /** How long a password stays good for its second step. */
  static readonly CHALLENGE_SECONDS = 300;

  constructor(
    readonly accounts: Accounts,
    private readonly policy: TwoFactorPolicyStore,
    private readonly clock: Clock,
  ) {}

  /**
   * The signed-in account, or null for a guest: a session whose account
   * is gone, or whose password changed since it signed in (the
   * fingerprint it keeps no longer matches, whichever process or command
   * changed it), is a guest's from then on.
   */
  async actor(session: PanelSession): Promise<PanelActor | null> {
    const account = session.accountId === null ? null : await this.accounts.find(session.accountId);

    if (account === null || !session.matchesFingerprint(await this.accounts.fingerprint(account))) {
      if (session.accountId !== null) {
        session.signOut();
      }

      return null;
    }

    return {
      account,
      permissions: account.permissions,
      mustSetUpTwoFactor: !account.twoFactor && (await this.requires(account)),
    };
  }

  /** Whether an Owner requires two-factor authentication of the account's role. */
  async requires(account: Account): Promise<boolean> {
    return (await this.policy.roles()).includes(account.role);
  }

  /**
   * Sign `account` in, on a new session id: the sign-in counts as giving
   * the password (sudo mode), and is recorded on the account.
   */
  async signIn(session: PanelSession, account: Account, ip: string): Promise<void> {
    session.signIn(account.id, await this.accounts.fingerprint(account), this.now());
    await this.accounts.recordLogin(account, ip);
  }

  /** The password was right; a code comes next. */
  async challenge(session: PanelSession, account: Account): Promise<void> {
    session.challenge(account.id, await this.accounts.fingerprint(account), this.now());
  }

  /**
   * The account whose password was right a moment ago, waiting for its
   * code: null (and the wait forgotten) once it is older than
   * CHALLENGE_SECONDS, or the account is gone or has another password.
   */
  async challenged(session: PanelSession): Promise<Account | null> {
    const challenge = session.challenged();

    if (challenge === null) {
      return null;
    }

    const account = await this.accounts.find(challenge.accountId);

    if (
      account === null ||
      this.now() - challenge.at > PanelAuth.CHALLENGE_SECONDS ||
      !safeEqual(await this.accounts.fingerprint(account), challenge.fingerprint)
    ) {
      session.forgetChallenge();

      return null;
    }

    return account;
  }

  /** Whether the password or a code was given within CONFIRM_SECONDS. */
  confirmed(session: PanelSession): boolean {
    const confirmed = session.confirmedAt();

    return confirmed !== null && this.now() - confirmed <= PanelAuth.CONFIRM_SECONDS;
  }

  now(): number {
    return Timestamp.of(this.clock.now());
  }
}
