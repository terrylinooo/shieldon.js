import { AccessAction } from './access-action.js';

/**
 * The parts of Shieldon a person or a key may be allowed to use: the rows
 * of the permission matrix. Each takes the actions accessResourceActions()
 * lists; "resource:action" (rules:create) is the permission string.
 */
export const AccessResource = {
  Dashboard: 'dashboard',
  Rules: 'rules',
  Logs: 'logs',
  /** The edge status, blocklists and ranges. */
  Edge: 'edge',
  /** The edge firewalls' credentials: written, never read back ("set" or "not set"). */
  EdgeCredentials: 'edge_credentials',
  Settings: 'settings',
  /**
   * The inspection pipeline: the order and switches of its stages
   * (update), and the components built in the panel (create, update,
   * delete). A stage's options stay settings:update.
   */
  Components: 'components',
  /** The panel's own accounts; only Owners ever manage them. */
  Users: 'users',
  ApiKeys: 'api_keys',
  Audit: 'audit',
  /** What an AI agent's key asked to change and a person must approve first (approve and reject are updates). */
  Approvals: 'approvals',
  /** How the install is set up and whether it is healthy: versions, switches, the doctor's checks (read only; secrets only "set"). */
  System: 'system',
} as const;

export type AccessResource = (typeof AccessResource)[keyof typeof AccessResource];

const { View, Create, Update, Delete, Export, Sync, Test } = AccessAction;

/** The actions a resource takes, in matrix order (PHP `AccessResource::actions()`). */
export function accessResourceActions(resource: AccessResource): readonly AccessAction[] {
  switch (resource) {
    case AccessResource.Dashboard:
    case AccessResource.Audit:
    case AccessResource.System:
      return [View];
    case AccessResource.Rules:
    case AccessResource.Components:
    case AccessResource.Users:
    case AccessResource.ApiKeys:
      return [View, Create, Update, Delete];
    case AccessResource.Logs:
      return [View, Export];
    case AccessResource.Edge:
      return [View, Create, Update, Delete, Sync, Test];
    case AccessResource.EdgeCredentials:
    case AccessResource.Settings:
    case AccessResource.Approvals:
      return [View, Update];
  }
}

/** The permission string "resource:action" (PHP `AccessResource::permission()`). */
export function accessResourcePermission(resource: AccessResource, action: AccessAction): string {
  return `${resource}:${action}`;
}
