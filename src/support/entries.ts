/**
 * Whether a keyed collection is a map rather than a plain object: a Map,
 * or anything else that implements ReadonlyMap (such as ReadonlyMapView),
 * told apart by its `entries()` method and iterator. A plain object has no
 * Symbol.iterator, so one with an own "entries" key is still a record.
 */
export function isMap<T>(value: ReadonlyMap<string, T> | Readonly<Record<string, T>>): value is ReadonlyMap<string, T> {
  if (value instanceof Map) {
    return true;
  }

  const candidate = value as Partial<ReadonlyMap<string, T>>;

  return typeof candidate.entries === 'function' && typeof candidate[Symbol.iterator] === 'function';
}

/** The [key, value] pairs of a map or a plain object, in order. */
export function entriesOf<T>(
  value: ReadonlyMap<string, T> | Readonly<Record<string, T>>,
): Iterable<readonly [string, T]> {
  return isMap(value) ? value.entries() : Object.entries(value);
}

/** Byte order of two entries' keys (PHP `ksort($values, SORT_STRING)`), for ASCII keys: code unit order. */
export function byKey([a]: readonly [string, unknown], [b]: readonly [string, unknown]): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
