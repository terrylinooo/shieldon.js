/** Whether a keyed collection is a Map rather than a plain object. */
export function isMap<T>(value: ReadonlyMap<string, T> | Readonly<Record<string, T>>): value is ReadonlyMap<string, T> {
  return value instanceof Map;
}

/** The [key, value] pairs of a Map or a plain object, in order. */
export function entriesOf<T>(
  value: ReadonlyMap<string, T> | Readonly<Record<string, T>>,
): Iterable<readonly [string, T]> {
  return isMap(value) ? value.entries() : Object.entries(value);
}
