/**
 * A map that cannot change after it is built. A `Map` typed as
 * `ReadonlyMap` can still be cast back and written to; this view keeps
 * its entries in a private field and has no `set`, `delete` or `clear`,
 * so a frozen snapshot that holds one stays a snapshot.
 */
export class ReadonlyMapView<K, V> implements ReadonlyMap<K, V> {
  readonly #entries: Map<K, V>;

  readonly [Symbol.toStringTag] = 'ReadonlyMapView';

  constructor(entries: Iterable<readonly [K, V]> = []) {
    this.#entries = new Map(entries);
    Object.freeze(this);
  }

  get size(): number {
    return this.#entries.size;
  }

  get(key: K): V | undefined {
    return this.#entries.get(key);
  }

  has(key: K): boolean {
    return this.#entries.has(key);
  }

  forEach(callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown): void {
    for (const [key, value] of this.#entries) {
      callback.call(thisArg, value, key, this);
    }
  }

  entries(): MapIterator<[K, V]> {
    return this.#entries.entries();
  }

  keys(): MapIterator<K> {
    return this.#entries.keys();
  }

  values(): MapIterator<V> {
    return this.#entries.values();
  }

  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.#entries.entries();
  }
}
