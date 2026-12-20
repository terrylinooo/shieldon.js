import { Permissions } from '../access/permissions.js';
import { AccessAction } from './access-action.js';
import { AccessResource, accessResourcePermission } from './access-resource.js';

/**
 * A preset that ticks the permission matrix. Every box stays editable per
 * account, except that an Owner holds every permission and only an Owner
 * holds the users:* ones (only Owners manage accounts).
 */
export const Role = {
  Owner: 'owner',
  Admin: 'admin',
  Operator: 'operator',
  Viewer: 'viewer',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

function view(...resources: AccessResource[]): string[] {
  return resources.map((resource) => accessResourcePermission(resource, AccessAction.View));
}

/** The permissions the preset ticks (PHP `Role::preset()`). */
export function rolePreset(role: Role): Permissions {
  switch (role) {
    case Role.Owner:
      return Permissions.all();
    case Role.Admin:
      return Permissions.all().without(AccessResource.Users);
    case Role.Operator:
      return Permissions.of([
        ...view(
          AccessResource.Dashboard,
          AccessResource.Logs,
          AccessResource.EdgeCredentials,
          AccessResource.Settings,
          AccessResource.Components,
          AccessResource.ApiKeys,
        ),
        'rules:create',
        'rules:update',
        'rules:delete',
        'rules:view',
        'logs:export',
        'edge:view',
        'edge:create',
        'edge:update',
        'edge:delete',
        'edge:sync',
        'edge:test',
        'api_keys:create',
        'api_keys:delete',
        'approvals:view',
        'approvals:update',
      ]);
    case Role.Viewer:
      return Permissions.of(
        view(
          AccessResource.Dashboard,
          AccessResource.Rules,
          AccessResource.Logs,
          AccessResource.Edge,
          AccessResource.EdgeCredentials,
          AccessResource.Settings,
          AccessResource.Components,
          AccessResource.Approvals,
        ),
      );
  }
}

/**
 * What an account of this role holds when `chosen` is ticked: every
 * permission for an Owner, `chosen` (the preset when null) without the
 * Owners' own users:* for the others (PHP `Role::grant()`).
 */
export function roleGrant(role: Role, chosen: Permissions | null = null): Permissions {
  return role === Role.Owner ? Permissions.all() : (chosen ?? rolePreset(role)).without(AccessResource.Users);
}
