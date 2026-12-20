import { describe, expect, it } from 'vitest';
import { Permissions } from '../../src/access/permissions.js';
import { AccessAction } from '../../src/enums/access-action.js';
import { AccessResource } from '../../src/enums/access-resource.js';
import { Role, roleGrant, rolePreset } from '../../src/enums/role.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { enumCases } from '../../src/support/enum.js';

describe('Permissions', () => {
  it('lists every resource and action of the matrix in order', () => {
    expect(Permissions.matrix()).toEqual([
      'dashboard:view',
      'rules:view',
      'rules:create',
      'rules:update',
      'rules:delete',
      'logs:view',
      'logs:export',
      'edge:view',
      'edge:create',
      'edge:update',
      'edge:delete',
      'edge:sync',
      'edge:test',
      'edge_credentials:view',
      'edge_credentials:update',
      'settings:view',
      'settings:update',
      'components:view',
      'components:create',
      'components:update',
      'components:delete',
      'users:view',
      'users:create',
      'users:update',
      'users:delete',
      'api_keys:view',
      'api_keys:create',
      'api_keys:update',
      'api_keys:delete',
      'audit:view',
      'approvals:view',
      'approvals:update',
      'system:view',
    ]);
    expect(Permissions.all().toArray()).toEqual(Permissions.matrix());
    expect(Permissions.none().toArray()).toEqual([]);
  });

  it('keeps a set in matrix order without duplicates', () => {
    const set = Permissions.of(['logs:view', 'rules:create', 'logs:view', 'dashboard:view']);

    expect(set.toArray()).toEqual(['dashboard:view', 'rules:create', 'logs:view']);
    expect(set.has('logs:view')).toBe(true);
    expect(set.has('logs:export')).toBe(false);
    expect(set.allows(AccessResource.Rules, AccessAction.Create)).toBe(true);
    expect(set.allows(AccessResource.Rules, AccessAction.Delete)).toBe(false);
    expect(set.equals(Permissions.of(['dashboard:view', 'logs:view', 'rules:create']))).toBe(true);
    expect(set.equals(Permissions.none())).toBe(false);
    expect(set.equals(Permissions.of(['dashboard:view', 'rules:create', 'logs:export']))).toBe(false);
  });

  it.each(['rules:sync', 'dashboard', 'nothing:view', 'RULES:VIEW', 42, null])(
    'refuses what is not a permission, or drops it when lenient (%j)',
    (bad) => {
      expect(() => Permissions.of(['rules:view', bad])).toThrow(InvalidArgumentError);
      expect(() => Permissions.of(['rules:view', bad])).toThrow('is not a permission');
      expect(Permissions.lenient(['rules:view', bad]).toArray()).toEqual(['rules:view']);
    },
  );

  it('names what it refuses', () => {
    expect(() => Permissions.of([42])).toThrow(
      '"int" is not a permission; use "resource:action", such as "rules:view".',
    );
    expect(() => Permissions.of(['rules:sync'])).toThrow('"rules:sync" is not a permission');
  });

  it('compares, narrows and intersects sets', () => {
    const operator = rolePreset(Role.Operator);
    const viewer = rolePreset(Role.Viewer);

    expect(operator.contains(viewer.without(AccessResource.Rules, AccessResource.Edge))).toBe(true);
    expect(viewer.contains(operator)).toBe(false);
    expect(operator.intersect(viewer).toArray()).toEqual([
      'dashboard:view',
      'rules:view',
      'logs:view',
      'edge:view',
      'edge_credentials:view',
      'settings:view',
      'components:view',
      'approvals:view',
    ]);
    expect(Permissions.all().without(AccessResource.Users, AccessResource.Audit).has('users:view')).toBe(false);
    expect(Permissions.all().without(AccessResource.Users).has('audit:view')).toBe(true);
  });

  it('presets the roles, and keeps users:* to Owners', () => {
    expect(rolePreset(Role.Owner).equals(Permissions.all())).toBe(true);
    expect(rolePreset(Role.Admin).toArray()).toEqual(Permissions.all().without(AccessResource.Users).toArray());
    expect(rolePreset(Role.Operator).toArray()).toEqual([
      'dashboard:view',
      'rules:view',
      'rules:create',
      'rules:update',
      'rules:delete',
      'logs:view',
      'logs:export',
      'edge:view',
      'edge:create',
      'edge:update',
      'edge:delete',
      'edge:sync',
      'edge:test',
      'edge_credentials:view',
      'settings:view',
      'components:view',
      'api_keys:view',
      'api_keys:create',
      'api_keys:delete',
      'approvals:view',
      'approvals:update',
    ]);
    expect(rolePreset(Role.Viewer).toArray()).toEqual([
      'dashboard:view',
      'rules:view',
      'logs:view',
      'edge:view',
      'edge_credentials:view',
      'settings:view',
      'components:view',
      'approvals:view',
    ]);
    expect(roleGrant(Role.Owner, Permissions.none()).equals(Permissions.all())).toBe(true);
    expect(roleGrant(Role.Viewer).equals(rolePreset(Role.Viewer))).toBe(true);
    expect(roleGrant(Role.Admin, Permissions.all()).has('users:create')).toBe(false);
    expect(roleGrant(Role.Operator, Permissions.of(['users:view', 'logs:view'])).toArray()).toEqual(['logs:view']);

    for (const role of enumCases(Role)) {
      expect(rolePreset(role).has('users:view')).toBe(role === Role.Owner);
    }
  });

  it('is immutable: the list it gives is a copy', () => {
    const set = Permissions.of(['logs:view']);
    set.toArray().push('rules:view');
    Permissions.matrix().pop();

    expect(set.toArray()).toEqual(['logs:view']);
    expect(Permissions.matrix()).toHaveLength(33);
    expect(Object.isFrozen(set)).toBe(true);
  });
});
