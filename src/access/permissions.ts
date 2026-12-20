import type { AccessAction } from '../enums/access-action.js';
import { AccessResource, accessResourceActions, accessResourcePermission } from '../enums/access-resource.js';
import { InvalidArgumentError } from '../errors.js';
import { enumCases } from '../support/enum.js';
import { debugType } from '../support/php.js';

/** Every permission of the matrix, built once. */
const MATRIX: readonly string[] = Object.freeze(
  enumCases(AccessResource).flatMap((resource) =>
    accessResourceActions(resource).map((action) => accessResourcePermission(resource, action)),
  ),
);

const VALID: ReadonlySet<string> = new Set(MATRIX);

/**
 * A set of "resource:action" permissions (rules:create, edge:sync), each
 * one of the matrix accessResourceActions() defines. Kept in matrix
 * order, without duplicates, so two equal sets compare and serialise
 * alike.
 */
export class Permissions {
  private readonly list: readonly string[];

  private constructor(list: readonly string[]) {
    this.list = Object.freeze([...list]);
    Object.freeze(this);
  }

  /** Every permission of the matrix, in its order. */
  static matrix(): string[] {
    return [...MATRIX];
  }

  static all(): Permissions {
    return new Permissions(MATRIX);
  }

  static none(): Permissions {
    return new Permissions([]);
  }

  /**
   * @throws {InvalidArgumentError} when one is not a permission of the matrix.
   */
  static of(permissions: Iterable<unknown>): Permissions {
    const wanted = new Set<string>();

    for (const permission of permissions) {
      if (typeof permission !== 'string' || !Permissions.isValid(permission)) {
        throw new InvalidArgumentError(
          `"${typeof permission === 'string' ? permission : debugType(permission)}" is not a permission; use "resource:action", such as "rules:view".`,
        );
      }

      wanted.add(permission);
    }

    return new Permissions(MATRIX.filter((permission) => wanted.has(permission)));
  }

  /**
   * Like of(), but drops what is not a permission (a stored set written
   * by an older version, say) instead of refusing it.
   */
  static lenient(permissions: Iterable<unknown>): Permissions {
    return Permissions.of(
      [...permissions].filter(
        (permission): permission is string => typeof permission === 'string' && Permissions.isValid(permission),
      ),
    );
  }

  static isValid(permission: string): boolean {
    return VALID.has(permission);
  }

  allows(resource: AccessResource, action: AccessAction): boolean {
    return this.has(accessResourcePermission(resource, action));
  }

  has(permission: string): boolean {
    return this.list.includes(permission);
  }

  /** Whether every permission of `other` is in this set. */
  contains(other: Permissions): boolean {
    return other.list.every((permission) => this.list.includes(permission));
  }

  /** This set without any permission on `resources`. */
  without(...resources: AccessResource[]): Permissions {
    const prefixes = resources.map((resource) => `${resource}:`);

    return new Permissions(this.list.filter((permission) => !prefixes.some((prefix) => permission.startsWith(prefix))));
  }

  /** The permissions both sets hold. */
  intersect(other: Permissions): Permissions {
    return new Permissions(this.list.filter((permission) => other.list.includes(permission)));
  }

  equals(other: Permissions): boolean {
    return this.list.length === other.list.length && this.list.every((permission, i) => permission === other.list[i]);
  }

  /** The permissions, in matrix order (a copy). */
  toArray(): string[] {
    return [...this.list];
  }
}
