import type { AuditActorType } from '../enums/audit-actor-type.js';
import type { AuditEvent } from '../enums/audit-event.js';
import type { AuditQuery } from './audit-query.js';

/**
 * Who an audit entry is of (PHP `AuditActor`): one of the panel's
 * accounts, an API key, the command line, or a guest (a failed sign-in).
 * The name is copied into the entry, so it still reads after the account
 * is renamed or deleted.
 *
 * @experimental Until the panel's audit log ships in full (README "Admin
 *   panel (preview)"): its fields may change in a minor release.
 */
export interface PanelAuditActor {
  type: AuditActorType;
  /** The account's id as a string, an API key's public id; null for the command line and a guest. */
  id: string | null;
  /** The account's username, "guest", or the command ("shieldon admin create"). */
  name: string;
}

/**
 * One event of the panel, as the PHP panel's AuditTrail records it. It
 * holds no secret: never a password, a code, a TOTP secret or a recovery
 * code, only which kind of second factor passed and how many codes are
 * left.
 *
 * @experimental Until the panel's audit log ships in full (README "Admin
 *   panel (preview)"): its fields may change in a minor release.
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
 * An entry of the audit log as it was stored: numbered, with its
 * resource ("session" of "session.login"), and its texts cut to the
 * lengths the store keeps (PanelAuditStore).
 *
 * @experimental Until the panel's audit log ships in full.
 */
export interface PanelAuditRecord extends PanelAuditEntry {
  /** From 1, in the order the entries were recorded. */
  id: number;
  resource: string;
}

/**
 * Where the admin panel sends its audit entries: sign-ins, failed
 * passwords and codes, sudo confirmations, sign-outs and the account's
 * own changes. A trail that fails fails the request, as a store would.
 *
 * @experimental Until the panel's audit log ships in full (README "Admin
 *   panel (preview)"): its fields may change in a minor release.
 */
export interface PanelAuditTrail {
  record(entry: PanelAuditEntry): Promise<void>;
}

/**
 * The audit log (PHP `AuditStore`): a trail that keeps its entries and
 * reads them back for the panel's Audit page (`GET /api/audit`).
 * Entries are only added, read and pruned: none is ever changed. The
 * texts are cut as the PHP store cuts them: the actor's id to 64
 * characters, its name to 191, the target to 255, the address to 45 and
 * the User-Agent to 512.
 *
 * InMemoryAuditStore keeps them in this process; SqlAuditStore in the
 * `panel_audit` table PanelSqlSchema creates.
 *
 * @experimental Until the panel's audit log ships in full (README "Admin
 *   panel (preview)"): its methods may change in a minor release.
 */
export interface PanelAuditStore extends PanelAuditTrail {
  /** The entries `query` picks, newest first (by time, then by id). */
  query(query: AuditQuery): Promise<PanelAuditRecord[]>;
  /** How many entries `query` picks, its limit and offset aside. */
  count(query: AuditQuery): Promise<number>;
  /** Delete the entries recorded before `before` (Unix seconds); resolves to how many. */
  prune(before: number): Promise<number>;
}
