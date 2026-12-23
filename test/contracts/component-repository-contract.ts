import { describe, expect, it } from 'vitest';
import { Component } from '../../src/components/component.js';
import type { ComponentRepository } from '../../src/contracts/component-repository.js';

export interface ComponentRepositoryFixture {
  components: ComponentRepository;
}

export function sampleComponent(name: string, id: number | null = null): Component {
  return Component.fromArray(
    {
      name,
      description: `About ${name}: "quoted", ünïcode`,
      match: 'all',
      action: 'challenge',
      conditions: [
        { field: 'path', operator: 'prefix', value: `/${name}` },
        { field: 'header', header: 'X-Test', operator: 'equals', value: 'a/b', negate: true },
      ],
    },
    id,
  );
}

/**
 * The tests every ComponentRepository passes: an empty store, ids given
 * in order and never reused, each read giving back what was stored, and
 * a version that changes with every change.
 */
export function componentRepositoryContract(fixture: () => ComponentRepositoryFixture): void {
  describe('ComponentRepository contract', () => {
    it('starts empty', async () => {
      const { components } = fixture();

      expect(await components.all()).toEqual([]);
      expect(await components.count()).toBe(0);
      expect(await components.find(1)).toBeNull();
      expect(await components.only([1, 2])).toEqual([]);
      expect(await components.survey()).toEqual([[], new Map()]);
      expect(await components.version()).toMatch(/^[0-9a-f]{32}$/);
    });

    it('gives ids in order, never reused, and reads each component back as stored', async () => {
      const { components } = fixture();
      const a = await components.add(sampleComponent('a'));
      const b = await components.add(sampleComponent('b'));

      expect(a.id).not.toBeNull();
      expect(b.id).toBeGreaterThan(a.id ?? Infinity);
      expect((await components.all()).map((item) => item.toArray())).toEqual([
        sampleComponent('a').toArray(),
        sampleComponent('b').toArray(),
      ]);
      expect((await components.find(b.id ?? 0))?.toArray()).toEqual(sampleComponent('b').toArray());
      expect((await components.only([b.id ?? 0, 999])).map((item) => item.name)).toEqual(['b']);
      expect(await components.count()).toBe(2);

      expect(await components.delete(b.id ?? 0)).toBe(true);
      expect(await components.delete(b.id ?? 0)).toBe(false);

      const c = await components.add(sampleComponent('c'));
      expect(c.id).toBeGreaterThan(b.id ?? Infinity);
    });

    it('updates a stored component, and only a stored one', async () => {
      const { components } = fixture();
      const a = await components.add(sampleComponent('a'));
      const id = a.id ?? 0;

      expect(await components.update(sampleComponent('renamed', id))).toBe(true);
      expect((await components.find(id))?.name).toBe('renamed');
      // The same values again: still a stored component.
      expect(await components.update(sampleComponent('renamed', id))).toBe(true);
      expect(await components.update(sampleComponent('none', id + 100))).toBe(false);
      expect(await components.update(sampleComponent('new'))).toBe(false);
    });

    it('changes its version with every add, update and delete, and not otherwise', async () => {
      const { components } = fixture();
      const empty = await components.version();
      const a = await components.add(sampleComponent('a'));
      const added = await components.version();

      expect(added).not.toBe(empty);
      expect(await components.version()).toBe(added);

      await components.update(sampleComponent('renamed', a.id ?? 0));
      const updated = await components.version();
      expect(updated).not.toBe(added);

      await components.delete(a.id ?? 0);
      expect(await components.version()).not.toBe(updated);
    });
  });
}
