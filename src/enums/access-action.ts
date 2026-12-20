/**
 * What may be done to an AccessResource: the columns of the permission
 * matrix. Export, Sync and Test exist only where the resource has them
 * (logs:export, edge:sync, edge:test).
 */
export const AccessAction = {
  View: 'view',
  Create: 'create',
  Update: 'update',
  Delete: 'delete',
  Export: 'export',
  Sync: 'sync',
  Test: 'test',
} as const;

export type AccessAction = (typeof AccessAction)[keyof typeof AccessAction];
