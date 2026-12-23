import type { IncomingMessage } from 'node:http';
import type { Clock } from '../contracts/clock.js';
import { Timestamp } from '../clock/timestamp.js';
import { AuditActorType } from '../enums/audit-actor-type.js';
import type { AuditEvent } from '../enums/audit-event.js';
import { LogicError } from '../errors.js';
import type { Account } from './account.js';
import type { PanelAuditActor, PanelAuditTrail } from './panel-audit.js';
import type { PanelActor } from './panel-auth.js';
import type { PathParams } from './operations.js';
import type { Reply } from './replies.js';
import type { PanelSession } from './sessions.js';

/**
 * What an operation's handler is given: the request, its session, who is
 * signed in (null for a guest), the body's JSON object (empty for none),
 * the path's parameters and the client's address.
 *
 * @internal Not exported from the package root.
 */
export interface PanelContext {
  req: IncomingMessage;
  session: PanelSession;
  actor: PanelActor | null;
  input: Readonly<Record<string, unknown>>;
  /** The parameters of the operation's path by name (`/api/rules/{ip}`: `ip`), URL-decoded. */
  params: PathParams;
  /** The client's address, as the panel reads it (trusted proxies included). */
  readonly ip: string;
}

/**
 * The signed-in account of an operation that is not open to guests.
 *
 * @throws {LogicError} when no one is signed in: the operation's auth was not checked.
 * @internal Not exported from the package root.
 */
export function signedIn(context: PanelContext): Account {
  if (context.actor === null) {
    throw new LogicError('The operation runs for someone signed in only.');
  }

  return context.actor.account;
}

/** @internal Not exported from the package root. */
export type PanelHandler = (context: PanelContext) => Promise<Reply>;

/** What an audit entry says beside its event. */
export interface AuditDetails {
  /** Who did it; by default the signed-in account, or a guest. */
  actor?: Account | null;
  target?: string | null;
  before?: Readonly<Record<string, unknown>> | null;
  after?: Readonly<Record<string, unknown>> | null;
}

/**
 * The panel's side of its audit log (PHP `AuditTrail::record()`): the
 * entry of an event, with the request's address and User-Agent, sent to
 * the `audit` option's store.
 *
 * @internal Not exported from the package root.
 */
export class Audit {
  constructor(
    private readonly trail: PanelAuditTrail,
    private readonly clock: Clock,
  ) {}

  async record(context: PanelContext, event: AuditEvent, details: AuditDetails = {}): Promise<void> {
    const account = details.actor === undefined ? (context.actor?.account ?? null) : details.actor;
    const actor: PanelAuditActor =
      account === null
        ? { type: AuditActorType.Guest, id: null, name: 'guest' }
        : { type: AuditActorType.Account, id: String(account.id), name: account.username };

    await this.trail.record({
      event,
      actor,
      target: details.target ?? null,
      before: details.before ?? null,
      after: details.after ?? null,
      ip: context.ip,
      userAgent: context.req.headers['user-agent'] ?? null,
      createdAt: Timestamp.of(this.clock.now()),
    });
  }
}
