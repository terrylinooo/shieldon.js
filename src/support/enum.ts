/**
 * PHP backed-enum helpers for the const-object enums of src/enums/.
 */

/** The values of an enum, in declaration order (PHP `Foo::cases()`, as values). */
export function enumCases<const E extends Readonly<Record<string, string | number>>>(enumObject: E): E[keyof E][] {
  return Object.values(enumObject) as E[keyof E][];
}

/** The enum value equal to `value`, or null (PHP `Foo::tryFrom()`). */
export function enumTryFrom<const E extends Readonly<Record<string, string | number>>>(
  enumObject: E,
  value: unknown,
): E[keyof E] | null {
  return enumCases(enumObject).find((candidate) => candidate === value) ?? null;
}
