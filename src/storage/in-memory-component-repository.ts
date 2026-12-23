import { Component } from '../components/component.js';
import type { ComponentRepository } from '../contracts/component-repository.js';
import { sha256Hex } from '../support/crypto.js';
import { settle } from '../support/promise.js';

/**
 * A ComponentRepository that lives in the current Node process: the
 * components built in the panel, kept as JSON rows by id, as a database
 * would keep them, and built from their row on every read. Ids are
 * given in order from 1, as an auto-increment gives them, and never
 * reused. Meant for one process and for tests: the components are gone
 * when the process ends.
 */
export class InMemoryComponentRepository implements ComponentRepository {
  /** Each component's row (Component.toArray(), as JSON), by id, in the order of their ids. */
  private readonly rows = new Map<number, string>();

  private nextId = 1;

  /**
   * @param components Components to start with, stored in order: each takes its own id when it has one, the next one otherwise.
   */
  constructor(components: Iterable<Component> = []) {
    for (const component of components) {
      const id = component.id ?? this.nextId;

      this.rows.set(id, JSON.stringify(component.toArray()));
      this.nextId = Math.max(this.nextId, id + 1);
    }
  }

  all(): Promise<readonly Component[]> {
    return settle(() => [...this.sorted()].map(([id, row]) => Component.fromArray(JSON.parse(row), id)));
  }

  only(ids: readonly number[]): Promise<readonly Component[]> {
    return settle(() =>
      [...this.sorted()]
        .filter(([id]) => ids.includes(id))
        .map(([id, row]) => Component.fromArray(JSON.parse(row), id)),
    );
  }

  async survey(): Promise<readonly [readonly Component[], ReadonlyMap<number, string>]> {
    return [await this.all(), new Map()];
  }

  async find(id: number): Promise<Component | null> {
    return (await this.only([id]))[0] ?? null;
  }

  add(component: Component): Promise<Component> {
    return settle(() => {
      const id = this.nextId++;

      this.rows.set(id, JSON.stringify(component.toArray()));

      return component.withId(id);
    });
  }

  update(component: Component): Promise<boolean> {
    return settle(() => {
      if (component.id === null || !this.rows.has(component.id)) {
        return false;
      }

      this.rows.set(component.id, JSON.stringify(component.toArray()));

      return true;
    });
  }

  delete(id: number): Promise<boolean> {
    return settle(() => this.rows.delete(id));
  }

  count(): Promise<number> {
    return settle(() => this.rows.size);
  }

  version(): Promise<string> {
    return settle(() => sha256Hex(JSON.stringify([...this.sorted()])).slice(0, 32));
  }

  private sorted(): [number, string][] {
    return [...this.rows].sort(([a], [b]) => a - b);
  }
}
