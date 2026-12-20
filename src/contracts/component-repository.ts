import type { Component } from '../components/component.js';

/**
 * Where the components built in the panel are kept. The firewall reads
 * only() on every request that runs a component, so an implementation
 * should serve it from a cache shared by every server, refresh that
 * cache on every change, and build only the components asked for.
 */
export interface ComponentRepository {
  /**
   * Every component, by id.
   *
   * @throws {InvalidComponentError} (rejects) when a stored component does not fit (a row edited by hand).
   */
  all(): Promise<readonly Component[]>;

  /**
   * The stored components among `ids`, by id; an id with none is left out.
   *
   * @throws {InvalidComponentError} (rejects) when one of them does not fit.
   */
  only(ids: readonly number[]): Promise<readonly Component[]>;

  /**
   * Every stored component that fits, and why each other one does not,
   * by its id: what the panel and the doctor list, so a broken one can
   * be found and deleted.
   */
  survey(): Promise<readonly [readonly Component[], ReadonlyMap<number, string>]>;

  /**
   * @throws {InvalidComponentError} (rejects) when the stored component does not fit.
   */
  find(id: number): Promise<Component | null>;

  /** Store a new component and return it with its id. */
  add(component: Component): Promise<Component>;

  /** Replace a stored component (by its id); false when there is none. */
  update(component: Component): Promise<boolean>;

  /** Delete a component, one that does not fit included; false when there was none. */
  delete(id: number): Promise<boolean>;

  /** How many components are stored, those that do not fit included. */
  count(): Promise<number>;

  /**
   * A hash of every stored component as it stands, which changes with
   * any add, update or delete: the panel sends it back with a change,
   * so a change made meanwhile by someone else is noticed (409).
   */
  version(): Promise<string>;
}
