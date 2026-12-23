/**
 * Where the configuration layer keeps the counters (`counters.driver`)
 * and the panel's sessions (`panel.sessions.driver`): in the database
 * `database.driver` names, in an app-supplied Cache (a Redis adapter, for
 * example), or in this process's memory.
 */
export const StoreDriver = {
  Database: 'database',
  Cache: 'cache',
  Memory: 'memory',
} as const;

export type StoreDriver = (typeof StoreDriver)[keyof typeof StoreDriver];
