import { beforeEach, describe, expect, it } from 'vitest';
import { Component } from '../../src/components/component.js';
import { InMemoryComponentRepository } from '../../src/storage/in-memory-component-repository.js';
import { componentRepositoryContract } from '../contracts/component-repository-contract.js';

function component(name: string, id: number | null = null): Component {
  return Component.fromArray(
    {
      name,
      description: '',
      match: 'any',
      action: 'deny',
      conditions: [{ field: 'path', operator: 'prefix', value: `/${name}` }],
    },
    id,
  );
}

describe('the components kept in memory', () => {
  let fresh = new InMemoryComponentRepository();

  beforeEach(() => {
    fresh = new InMemoryComponentRepository();
  });

  componentRepositoryContract(() => ({ components: fresh }));

  it('keeps the ids it starts with, and gives the next ones in order, never reused', async () => {
    const store = new InMemoryComponentRepository([component('b', 4), component('a')]);

    expect((await store.all()).map((item) => [item.id, item.name])).toEqual([
      [4, 'b'],
      [5, 'a'],
    ]);
    expect(await store.count()).toBe(2);

    const added = await store.add(component('c'));
    expect(added.id).toBe(6);
    expect(await store.delete(6)).toBe(true);
    expect(await store.delete(6)).toBe(false);
    expect((await store.add(component('d'))).id).toBe(7);
  });

  it('finds, updates and surveys them, and changes its version with every change', async () => {
    const store = new InMemoryComponentRepository([component('a', 1), component('b', 2)]);
    const before = await store.version();

    expect((await store.only([2, 9])).map((item) => item.name)).toEqual(['b']);
    expect((await store.find(1))?.name).toBe('a');
    expect(await store.find(9)).toBeNull();

    expect(await store.update(component('renamed', 1))).toBe(true);
    expect(await store.update(component('none', 9))).toBe(false);
    expect(await store.update(component('new'))).toBe(false);
    expect((await store.find(1))?.name).toBe('renamed');

    const [fitting, broken] = await store.survey();
    expect(fitting).toHaveLength(2);
    expect(broken.size).toBe(0);
    expect(await store.version()).not.toBe(before);
    expect(await store.version()).toMatch(/^[0-9a-f]{32}$/);
  });
});
