import type { AuditEvent } from '../enums/audit-event.js';

/**
 * Who an audit entry is of: one of the panel's accounts, or a guest (a failed sign-in).
 *
 * @experimental Until the panel's audit log ships (README "Admin panel
 *   (preview)"): its fields may change in a minor release.
 */
export interface PanelAuditActor {
  type: 'account' | 'guest';
  /** The account's id, as a string; null for a guest. */
  id: string | null;
  /** The account's username; "guest" for a guest. */
  name: string;
}

/**
 * One event of the panel, as the PHP panel's AuditTrail records it. It
 * holds no secret: never a password, a code, a TOTP secret or a recovery
 * code, only which kind of second factor passed and how many codes are
 * left.
 *
 * @experimental Until the panel's audit log ships (README "Admin panel
 *   (preview)"): its fields may change in a minor release.
 */
export interface PanelAuditEntry {
  event: AuditEvent;
  actor: PanelAuditActor;
  /** What the event is about: the username of a sign-in or of the account changed. */
  target: string | null;
  before: Readonly<Record<string, unknown>> | null;
  after: Readonly<Record<string, unknown>> | null;
  /** The client's address, as the panel reads it (trusted proxies included). */
  ip: string | null;
  userAgent: string | null;
  /** Unix seconds. */
  createdAt: number;
}

/**
 * Where the admin panel sends its audit entries: sign-ins, failed
 * passwords and codes, sudo confirmations, sign-outs and the account's
 * own changes. The panel's audit log screen and its store come in a later
 * stage; until then nothing is recorded unless the `audit` option names a
 * trail. A trail that fails fails the request, as a store would.
 *
 * @experimental Until the panel's audit log ships (README "Admin panel
 *   (preview)"): its fields may change in a minor release.
 */
export interface PanelAuditTrail {
  record(entry: PanelAuditEntry): Promise<void>;
}
