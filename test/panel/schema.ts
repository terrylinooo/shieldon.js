import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contract } from './support.js';

/** The panel's OpenAPI document. */
export const openapi = JSON.parse(readFileSync(join(contract, 'openapi.json'), 'utf8')) as {
  paths: Record<string, Record<string, { operationId?: string; responses?: Record<string, unknown>; 'x-shieldon-auth'?: string }>>;
  components: { schemas: Record<string, Schema> };
};

interface Schema {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
  enum?: unknown[];
  items?: Schema;
  minimum?: number;
  pattern?: string;
}

function typeOf(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  if (Array.isArray(value)) {
    return 'array';
  }

  return typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value;
}

/**
 * Where `value` breaks the schema of `components.schemas` that `name`
 * names: the keywords the panel's schemas use (type, properties,
 * required, additionalProperties, enum, items, minimum, pattern, $ref).
 */
export function schemaErrors(name: string, value: unknown): string[] {
  const errors: string[] = [];

  const check = (schema: Schema, value: unknown, at: string): void => {
    if (schema.$ref !== undefined) {
      const target = openapi.components.schemas[schema.$ref.replace('#/components/schemas/', '')];

      if (target === undefined) {
        errors.push(`${at}: unknown ${schema.$ref}`);
      } else {
        check(target, value, at);
      }

      return;
    }

    const type = typeOf(value);
    const types = schema.type === undefined ? [] : [schema.type].flat();

    if (types.length > 0 && !types.includes(type) && !(type === 'integer' && types.includes('number'))) {
      errors.push(`${at}: ${type}, not ${types.join(' or ')}`);

      return;
    }

    if (schema.enum !== undefined && !schema.enum.includes(value)) {
      errors.push(`${at}: ${JSON.stringify(value)} is none of ${JSON.stringify(schema.enum)}`);
    }

    if (schema.minimum !== undefined && typeof value === 'number' && value < schema.minimum) {
      errors.push(`${at}: below ${String(schema.minimum)}`);
    }

    if (schema.pattern !== undefined && typeof value === 'string' && !new RegExp(schema.pattern, 'u').test(value)) {
      errors.push(`${at}: does not match ${schema.pattern}`);
    }

    const items = schema.items;

    if (Array.isArray(value) && items !== undefined) {
      value.forEach((item, index) => {
        check(items, item, `${at}[${String(index)}]`);
      });
    }

    if (type === 'object') {
      const object = value as Record<string, unknown>;

      for (const key of schema.required ?? []) {
        if (!(key in object)) {
          errors.push(`${at}.${key}: missing`);
        }
      }

      for (const [key, item] of Object.entries(object)) {
        const property = schema.properties?.[key];

        if (property !== undefined) {
          check(property, item, `${at}.${key}`);
        } else if (schema.additionalProperties === false) {
          errors.push(`${at}.${key}: not in the schema`);
        }
      }
    }
  };

  check({ $ref: `#/components/schemas/${name}` }, value, name);

  return errors;
}

/** The operations of the document: method (upper case), path and operationId, with its x-shieldon-auth. */
export function contractOperations(): { method: string; path: string; operationId: string; auth: string | undefined; statuses: string[] }[] {
  return Object.entries(openapi.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([, operation]) => typeof operation === 'object' && typeof operation.operationId === 'string')
      .map(([method, operation]) => ({
        method: method.toUpperCase(),
        path,
        operationId: operation.operationId ?? '',
        auth: operation['x-shieldon-auth'],
        statuses: Object.keys(operation.responses ?? {}),
      })),
  );
}
