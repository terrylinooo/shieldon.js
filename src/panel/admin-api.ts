import { accessResourceActions, AccessResource } from '../enums/access-resource.js';
import { AuditEvent, auditResources } from '../enums/audit-event.js';
import { Role, roleGrant } from '../enums/role.js';
import { enumCases, enumTryFrom } from '../support/enum.js';
import type { Accounts } from './accounts.js';
import { AuditQuery } from './audit-query.js';
import type { PanelContext, PanelHandler } from './context.js';
import { PAGE_RULES } from './firewall-api.js';
import { operation, type Operation } from './operations.js';
import type { PanelAuditRecord, PanelAuditStore } from './panel-audit.js';
import { checkQuery, isoSeconds, pageOf, paging, queryOf } from './query.js';
import { accountJson, invalid, isoTime, json, type Reply } from './replies.js';
import type { TwoFactorPolicyStore } from './two-factor-policy-store.js';

/** An audit log entry as the contract's `AuditEntry` (PHP `Json::audit()`): it holds no secret. */
function auditJson(record: PanelAuditRecord): Record<string, unknown> {
  return {
    id: record.id,
    actor: { type: record.actor.type, id: record.actor.id, name: record.actor.name },
    event: record.event,
    resource: record.resource,
    target: record.target,
    before: record.before,
    after: record.after,
    ip: record.ip,
    user_agent: record.userAgent,
    created_at: isoTime(record.createdAt),
  };
}

/**
 * The panel's own records, read only (PHP `AuditController` and
 * `UserController::index()`): listAudit and listUsers. The changes of
 * the accounts and of the two-factor policy come with the Users stage.
 *
 * @internal Not exported from the package root.
 */
export class AdminApi {
  constructor(
    private readonly audit: PanelAuditStore,
    private readonly accounts: Accounts,
    private readonly policy: TwoFactorPolicyStore,
  ) {}

  /** Its rows of the panel's operations table, as the contract gives them. */
  operations(): Operation<PanelHandler>[] {
    return [
      operation(
        { operationId: 'listAudit', method: 'GET', path: '/api/audit', auth: 'signed_in', permissions: ['audit:view'] },
        (context) => this.listAudit(context),
      ),
      operation(
        { operationId: 'listUsers', method: 'GET', path: '/api/users', auth: 'signed_in', permissions: ['users:view'] },
        () => this.listUsers(),
      ),
    ];
  }

  /**
   * GET audit?actor=&resource=&event=&since=&until=&page=&per_page=: the
   * audit log, newest first. "actor" matches part of the name an entry
   * was recorded under, in any case; "since" is inclusive and "until"
   * exclusive, ISO 8601 as on the logs.
   */
  private async listAudit(context: PanelContext): Promise<Reply> {
    const checked = checkQuery(queryOf(context.req), {
      actor: { kind: 'string', max: 191 },
      resource: { kind: 'in', values: auditResources() },
      event: { kind: 'in', values: enumCases(AuditEvent) },
      since: { kind: 'date' },
      until: { kind: 'date' },
      ...PAGE_RULES,
    });

    if (checked.errors !== null) {
      return invalid(checked.errors);
    }

    const { values } = checked;
    const { page, perPage } = pageOf(values);
    const query = new AuditQuery({
      actor: values.actor ?? null,
      resource: values.resource ?? null,
      event: enumTryFrom(AuditEvent, values.event) ?? null,
      since: values.since === undefined ? null : isoSeconds(values.since),
      until: values.until === undefined ? null : isoSeconds(values.until),
      limit: perPage,
      offset: (page - 1) * perPage,
    });

    return json(200, {
      data: (await this.audit.query(query)).map(auditJson),
      meta: paging(await this.audit.count(query), page, perPage),
    });
  }

  /** GET users: the accounts, the matrix with each role's preset, and the two-factor policy. */
  private async listUsers(): Promise<Reply> {
    const policy = await this.policy.roles();

    return json(200, {
      data: (await this.accounts.all()).map(accountJson),
      matrix: enumCases(AccessResource).map((resource) => ({
        resource,
        actions: accessResourceActions(resource),
        owner_only: resource === AccessResource.Users,
      })),
      roles: Object.fromEntries(enumCases(Role).map((role) => [role, roleGrant(role).toArray()])),
      policy: { roles: policy },
    });
  }
}
