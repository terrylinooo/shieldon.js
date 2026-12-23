/**
 * What the admin panel tells its audit trail (PHP
 * `Shieldon\Laravel\Enums\AuditEvent`): the events of signing in and of
 * the account's own changes so far. The panel's other changes (rules,
 * settings, accounts, ...) add theirs with their operations.
 *
 * @experimental Until the panel's audit log ships: more events come, and
 *   a `switch` over them should keep a default branch.
 */
export const AuditEvent = {
  Login: 'session.login',
  LoginFailed: 'session.login_failed',
  TwoFactorFailed: 'session.two_factor_failed',
  Confirmed: 'session.confirm',
  ConfirmFailed: 'session.confirm_failed',
  Logout: 'session.logout',
  PasswordChanged: 'account.password',
  TwoFactorEnabled: 'account.two_factor_enabled',
  TwoFactorSetupFailed: 'account.two_factor_setup_failed',
  TwoFactorDisabled: 'account.two_factor_disabled',
  RecoveryCodesRegenerated: 'account.recovery_codes',
} as const;

export type AuditEvent = (typeof AuditEvent)[keyof typeof AuditEvent];
