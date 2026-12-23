/**
 * What the admin panel's audit log records (PHP
 * `Shieldon\Laravel\Enums\AuditEvent`): every event of the contract's
 * `AuditEvent`, as "resource.action". This package writes the events
 * of signing in and of the account's own changes (the panel), and those
 * of `shieldon admin` (create, password, reset-2fa) so far; the others
 * come with the operations that make them, and are listed already so the
 * audit log's filter takes each.
 *
 * @experimental Until the panel's audit log ships in full: more events
 *   may come, and a `switch` over them should keep a default branch.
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
  UserCreated: 'users.create',
  UserUpdated: 'users.update',
  UserPasswordSet: 'users.password',
  UserTwoFactorReset: 'users.two_factor_reset',
  UserDeleted: 'users.delete',
  TwoFactorPolicyChanged: 'users.two_factor_policy',
  ApiKeyCreated: 'api_keys.create',
  ApiKeyRevoked: 'api_keys.delete',
  ApiKeyRefused: 'api_keys.refused',
  ApprovalRequested: 'approvals.request',
  ApprovalApproved: 'approvals.approve',
  ApprovalRejected: 'approvals.reject',
  ApprovalFailed: 'approvals.approve_failed',
  RuleCreated: 'rules.create',
  RuleUpdated: 'rules.update',
  RuleDeleted: 'rules.delete',
  BanRefused: 'rules.ban_refused',
  ComponentCreated: 'components.create',
  ComponentUpdated: 'components.update',
  ComponentDeleted: 'components.delete',
  PipelineArranged: 'components.arrange',
  PipelineReset: 'components.reset',
  SettingsUpdated: 'settings.update',
  LogoUpdated: 'settings.logo_update',
  LogoDeleted: 'settings.logo_delete',
  CredentialsUpdated: 'edge_credentials.update',
  EdgeSync: 'edge.sync',
  BlocklistAdded: 'edge.blocklist_add',
  BlocklistRemoved: 'edge.blocklist_remove',
  RangesAdded: 'edge.ranges_add',
  RangesRemoved: 'edge.ranges_remove',
  RangesReset: 'edge.ranges_reset',
  RangesRefreshed: 'edge.ranges_refresh',
} as const;

export type AuditEvent = (typeof AuditEvent)[keyof typeof AuditEvent];

/** The resource an event is about: the part before its dot ("session" of "session.login"). */
export function auditEventResource(event: AuditEvent): string {
  return event.slice(0, event.indexOf('.'));
}

/** Every resource of the events, in their order, once each (PHP `AuditEvent::resources()`). */
export function auditResources(): string[] {
  return [...new Set(Object.values(AuditEvent).map(auditEventResource))];
}
