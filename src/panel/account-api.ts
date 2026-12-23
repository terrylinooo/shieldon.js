import { AuditEvent } from '../enums/audit-event.js';
import { AccountError, Accounts } from './accounts.js';
import { signedIn, type Audit, type PanelContext, type PanelHandler } from './context.js';
import { checkStrings } from './input.js';
import type { PanelAuth } from './panel-auth.js';
import { accountJson, invalid, json, noContent, tooMany, type Reply } from './replies.js';
import type { Sessions } from './sessions.js';
import { operation, type Operation } from './operations.js';
import type { LoginThrottle } from './throttle.js';
import type { TwoFactor } from './two-factor.js';

/** A change of the account refused: 422, the message under its field. */
async function guard<T>(change: () => Promise<T>): Promise<{ value: T } | { reply: Reply }> {
  try {
    return { value: await change() };
  } catch (error) {
    if (error instanceof AccountError) {
      return { reply: invalid({ [error.field]: [error.message] }) };
    }

    throw error;
  }
}

/**
 * The signed-in account's own password and second factor (PHP
 * `AccountController`): getAccount, changePassword, beginTwoFactor,
 * confirmTwoFactor, regenerateRecoveryCodes and disableTwoFactor. The
 * TOTP secret, its otpauth URI and the recovery codes are in one answer
 * each, and never again. The audit trail gets each change, never the
 * password, the secret or the codes.
 *
 * @internal Not exported from the package root.
 */
export class AccountApi {
  constructor(
    private readonly auth: PanelAuth,
    private readonly sessions: Sessions,
    private readonly twoFactor: TwoFactor,
    private readonly throttle: LoginThrottle,
    private readonly audit: Audit,
  ) {}

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    return [
      operation({ operationId: 'getAccount', method: 'GET', path: '/api/account', auth: 'setup' }, (context) =>
        this.show(context),
      ),
      operation(
        {
          operationId: 'changePassword',
          method: 'PUT',
          path: '/api/account/password',
          auth: 'signed_in',
          throttle: { limit: 10, minutes: 1, bucket: 'account' },
        },
        (context) => this.changePassword(context),
      ),
      operation(
        { operationId: 'beginTwoFactor', method: 'POST', path: '/api/account/two-factor', auth: 'setup', sudo: true },
        (context) => this.beginTwoFactor(context),
      ),
      operation(
        { operationId: 'disableTwoFactor', method: 'DELETE', path: '/api/account/two-factor', auth: 'signed_in', sudo: true },
        (context) => this.disableTwoFactor(context),
      ),
      operation(
        { operationId: 'confirmTwoFactor', method: 'POST', path: '/api/account/two-factor/confirm', auth: 'setup' },
        (context) => this.confirmTwoFactor(context),
      ),
      operation(
        {
          operationId: 'regenerateRecoveryCodes',
          method: 'POST',
          path: '/api/account/two-factor/recovery-codes',
          auth: 'signed_in',
          sudo: true,
        },
        (context) => this.regenerateRecoveryCodes(context),
      ),
    ];
  }

  /** GET api/account */
  async show(context: PanelContext): Promise<Reply> {
    const account = signedIn(context);

    return json(200, {
      data: accountJson(account),
      two_factor: {
        enabled: account.twoFactor,
        required: await this.auth.requires(account),
        recovery_left: account.twoFactor ? await this.twoFactor.recoveryLeft(account) : 0,
      },
    });
  }

  /**
   * PUT api/account/password {current_password, password, password_confirmation}:
   * this session stays signed in, on a new id and with a new CSRF token;
   * the account's other sessions end.
   */
  async changePassword(context: PanelContext): Promise<Reply> {
    const account = signedIn(context);
    const { values, errors } = checkStrings(context.input, {
      current_password: { required: true, max: Accounts.MAX_PASSWORD },
      password: { required: true, confirmed: true },
    });

    if (errors !== null) {
      return invalid(errors);
    }

    const wait = await this.throttle.codeWait(context.ip, account);

    if (wait > 0) {
      return tooMany(wait);
    }

    if (!(await this.auth.accounts.checkPassword(account, values.current_password ?? ''))) {
      await this.throttle.failedCode(context.ip, account);
      await this.audit.record(context, AuditEvent.ConfirmFailed, {
        target: account.username,
        after: { with: 'current_password' },
      });

      return invalid({ current_password: ['This password is not right.'] });
    }

    const changed = await guard(() => this.auth.accounts.setPassword(account, values.password ?? ''));

    if ('reply' in changed) {
      return changed.reply;
    }

    context.session.signIn(account.id, await this.auth.accounts.fingerprint(account), this.auth.now());
    await this.sessions.endOthers(context.session);
    await this.audit.record(context, AuditEvent.PasswordChanged, { target: account.username });

    return json(200, { csrf_token: context.session.csrfToken });
  }

  /** POST api/account/two-factor: a new secret and its otpauth URI; nothing changes until it is confirmed. */
  async beginTwoFactor(context: PanelContext): Promise<Reply> {
    const account = signedIn(context);
    const begun = await guard(() => this.twoFactor.begin(account));

    return 'reply' in begun ? begun.reply : json(200, begun.value);
  }

  /** POST api/account/two-factor/confirm {code}: turns it on; the answer holds the recovery codes. */
  async confirmTwoFactor(context: PanelContext): Promise<Reply> {
    const account = signedIn(context);
    const { values, errors } = checkStrings(context.input, { code: { required: true, max: 32 } });

    if (errors !== null) {
      return invalid(errors);
    }

    const wait = await this.throttle.codeWait(context.ip, account);

    if (wait > 0) {
      return tooMany(wait);
    }

    const codes = await this.twoFactor.confirm(account, values.code ?? '');

    if (codes === null) {
      await this.throttle.failedCode(context.ip, account);
      await this.audit.record(context, AuditEvent.TwoFactorSetupFailed, { target: account.username });

      return invalid({
        code: [
          'This code is not valid. Check the time on your phone, and scan the QR code again if it still fails.',
        ],
      });
    }

    await this.throttle.passedCode(context.ip, account);
    await this.audit.record(context, AuditEvent.TwoFactorEnabled, { target: account.username });

    return json(200, { recovery_codes: codes });
  }

  /** POST api/account/two-factor/recovery-codes: new codes in place of the old. */
  async regenerateRecoveryCodes(context: PanelContext): Promise<Reply> {
    const account = signedIn(context);
    const codes = await guard(() => this.twoFactor.regenerate(account));

    if ('reply' in codes) {
      return codes.reply;
    }

    await this.audit.record(context, AuditEvent.RecoveryCodesRegenerated, { target: account.username });

    return json(200, { recovery_codes: codes.value });
  }

  /** DELETE api/account/two-factor: refused while an Owner requires it of the role. */
  async disableTwoFactor(context: PanelContext): Promise<Reply> {
    const account = signedIn(context);

    if (await this.auth.requires(account)) {
      return invalid({ two_factor: ['Two-factor authentication is required for your role.'] });
    }

    await this.twoFactor.disable(account);
    await this.audit.record(context, AuditEvent.TwoFactorDisabled, { target: account.username });

    return noContent();
  }
}
