/**
 * Who an audit log entry is of (PHP `AuditActorType`, the contract's
 * `AuditActor.type`): one of the panel's accounts, an API key, a host
 * app's user (the PHP package's gate mode), the command line, or no one
 * signed in.
 *
 * @experimental Until the panel's audit log ships in full.
 */
export const AuditActorType = {
  Account: 'account',
  ApiKey: 'api_key',
  AppUser: 'app_user',
  Console: 'console',
  Guest: 'guest',
} as const;

export type AuditActorType = (typeof AuditActorType)[keyof typeof AuditActorType];
