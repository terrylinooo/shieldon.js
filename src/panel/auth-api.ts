import { AuditEvent } from '../enums/audit-event.js';
import { TwoFactorMethod } from '../enums/two-factor-method.js';
import type { Account } from './account.js';
import { Accounts } from './accounts.js';
import { signedIn, type Audit, type PanelContext, type PanelHandler } from './context.js';
import { checkStrings } from './input.js';
import type { PanelAuth } from './panel-auth.js';
import { accountJson, invalid, json, tooMany, type Reply } from './replies.js';
import { operation, type Operation } from './operations.js';
import type { LoginThrottle } from './throttle.js';
import type { TwoFactor } from './two-factor.js';

/** The longest code taken: a TOTP code, or a recovery code with spaces. */
const MAX_CODE = 32;

/**
 * Signing in and out of the panel (PHP `AuthController`): getSession,
 * login, verifyTwoFactor, logout and confirmPassword.
 *
 * A wrong username and a wrong password get the same answer, after the
 * same work, and count alike towards the throttle, so nothing says
 * whether an account exists. Passwords and codes are never logged; the
 * audit trail gets every sign-in and sudo confirmation (with the second
 * factor used, and the recovery codes left after one of those), every
 * failed password or code and every sign-out.
 *
 * @internal Not exported from the package root.
 */
export class AuthApi {
  constructor(
    private readonly auth: PanelAuth,
    private readonly twoFactor: TwoFactor,
    private readonly throttle: LoginThrottle,
    private readonly audit: Audit,
    private readonly sessionMinutes: number,
  ) {}

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    return [
      operation({ operationId: 'getSession', method: 'GET', path: '/api/auth/session', auth: 'guest' }, (context) =>
        this.session(context),
      ),
      operation({ operationId: 'login', method: 'POST', path: '/api/auth/login', auth: 'guest' }, (context) =>
        this.login(context),
      ),
      operation({ operationId: 'verifyTwoFactor', method: 'POST', path: '/api/auth/two-factor', auth: 'guest' }, (context) =>
        this.verifyTwoFactor(context),
      ),
      operation({ operationId: 'logout', method: 'POST', path: '/api/auth/logout', auth: 'guest' }, (context) =>
        this.logout(context),
      ),
      operation(
        {
          operationId: 'confirmPassword',
          method: 'POST',
          path: '/api/auth/confirm',
          auth: 'setup',
          throttle: { limit: 20, minutes: 1, bucket: 'confirm' },
        },
        (context) => this.confirmPassword(context),
      ),
    ];
  }

  /** GET api/auth/session: who is signed in, and what they may do. */
  async session(context: PanelContext): Promise<Reply> {
    return json(200, await this.state(context));
  }

  /** POST api/auth/login {username, password} */
  async login(context: PanelContext): Promise<Reply> {
    const { values, errors } = checkStrings(context.input, {
      username: { required: true, max: 64 },
      password: { required: true, max: Accounts.MAX_PASSWORD },
    });

    if (errors !== null) {
      return invalid(errors);
    }

    const username = values.username ?? '';
    const wait = await this.throttle.passwordWait(context.ip, username);

    if (wait > 0) {
      return tooMany(wait);
    }

    const account = await this.auth.accounts.attempt(username, values.password ?? '');

    if (account === null) {
      await this.throttle.failedPassword(context.ip, username);
      await this.audit.record(context, AuditEvent.LoginFailed, { actor: null, target: username });

      return invalid({ username: ['These credentials do not match an account.'] });
    }

    await this.throttle.passed(context.ip, username);

    if (account.twoFactor) {
      await this.auth.challenge(context.session, account);
    } else {
      await this.signIn(context, account, { two_factor: false });
    }

    return json(200, await this.state(context));
  }

  /** POST api/auth/two-factor {code}: the second step, a code from the app or a recovery code. */
  async verifyTwoFactor(context: PanelContext): Promise<Reply> {
    const { values, errors } = checkStrings(context.input, { code: { required: true, max: MAX_CODE } });

    if (errors !== null) {
      return invalid(errors);
    }

    const account = await this.auth.challenged(context.session);

    if (account === null) {
      return json(401, { message: 'Sign in again.', reason: 'expired' });
    }

    const wait = await this.throttle.codeWait(context.ip, account);

    if (wait > 0) {
      return tooMany(wait);
    }

    const method = await this.twoFactor.verify(account, values.code ?? '');

    if (method === null) {
      await this.throttle.failedCode(context.ip, account);
      await this.audit.record(context, AuditEvent.TwoFactorFailed, { actor: account, target: account.username });

      return invalid({ code: ['This code is not valid.'] });
    }

    await this.throttle.passedCode(context.ip, account);
    await this.signIn(context, account, { two_factor: true, ...(await this.used(account, method)) });

    return json(200, await this.state(context));
  }

  /** POST api/auth/logout: a guest may sign out too. */
  async logout(context: PanelContext): Promise<Reply> {
    if (context.actor !== null) {
      await this.audit.record(context, AuditEvent.Logout);
    }

    context.session.logout();
    context.actor = null;

    return json(200, await this.state(context));
  }

  /** POST api/auth/confirm {password} or {code}: sudo mode for 15 minutes. */
  async confirmPassword(context: PanelContext): Promise<Reply> {
    const { values, errors } = checkStrings(context.input, {
      password: { requiredWithout: 'code', max: Accounts.MAX_PASSWORD },
      code: { requiredWithout: 'password', max: MAX_CODE },
    });

    if (errors !== null) {
      return invalid(errors);
    }

    const account = signedIn(context);
    const wait = await this.throttle.codeWait(context.ip, account);

    if (wait > 0) {
      return tooMany(wait);
    }

    const field = values.password === undefined ? 'code' : 'password';
    const method = field === 'code' ? await this.twoFactor.verify(account, values.code ?? '') : null;
    const used =
      method !== null
        ? await this.used(account, method)
        : field === 'password' && (await this.auth.accounts.checkPassword(account, values.password ?? ''))
          ? { with: 'password' }
          : null;

    if (used === null) {
      await this.throttle.failedCode(context.ip, account);
      await this.audit.record(context, AuditEvent.ConfirmFailed, { target: account.username, after: { with: field } });

      return invalid({ [field]: [field === 'password' ? 'This password is not right.' : 'This code is not valid.'] });
    }

    await this.throttle.passedCode(context.ip, account);
    context.session.confirm(this.auth.now());
    await this.audit.record(context, AuditEvent.Confirmed, { target: account.username, after: used });

    return json(200, { confirmed: true });
  }

  private async signIn(context: PanelContext, account: Account, after: Record<string, unknown>): Promise<void> {
    await this.auth.signIn(context.session, account, context.ip);
    context.actor = await this.auth.actor(context.session);
    await this.audit.record(context, AuditEvent.Login, { target: account.username, after });
  }

  /** What the audit trail keeps of a second factor that passed: which kind and, after a recovery code, how many are left. */
  private async used(account: Account, method: TwoFactorMethod): Promise<Record<string, unknown>> {
    return method === TwoFactorMethod.RecoveryCode
      ? { with: method, codes_left: await this.twoFactor.recoveryLeft(account) }
      : { with: method };
  }

  /** The contract's `Session`. */
  private async state(context: PanelContext): Promise<Record<string, unknown>> {
    const { actor, session } = context;
    const state =
      actor?.mustSetUpTwoFactor === true
        ? 'two_factor_setup'
        : actor !== null
          ? 'signed_in'
          : (await this.auth.challenged(session)) !== null
            ? 'two_factor'
            : 'guest';

    return {
      mode: 'shieldon',
      state,
      user: actor === null ? null : accountJson(actor.account),
      app_user: null,
      permissions: actor?.permissions.toArray() ?? [],
      // No Owner yet: the login page explains `shieldon admin create`.
      setup_required: actor === null && !(await this.auth.accounts.hasOwner()),
      session_minutes: this.sessionMinutes,
      csrf_token: session.csrfToken,
    };
  }
}
