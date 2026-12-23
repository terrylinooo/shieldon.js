import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contract } from './support.js';

/** A schema of the subset of JSON Schema the contract uses (its README, "Schemas"). */
export interface Schema {
  $ref?: string;
  anyOf?: Schema[];
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  enum?: unknown[];
  items?: Schema;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
}

interface Response {
  $ref?: string;
  content?: Record<string, { schema?: Schema }>;
}

interface OpenApiOperation {
  operationId?: string;
  responses?: Record<string, Response>;
  'x-shieldon-auth'?: string;
  'x-shieldon-permission'?: string | string[] | null;
  'x-shieldon-sudo'?: boolean;
  'x-shieldon-throttle'?: { limit: number; minutes: number; bucket: string } | null;
}

/** The panel's OpenAPI document. */
export const openapi = JSON.parse(readFileSync(join(contract, 'openapi.json'), 'utf8')) as {
  paths: Record<string, Record<string, OpenApiOperation>>;
  components: { schemas: Record<string, Schema>; responses: Record<string, Response> };
};

function typeOf(value: unknown): string {
  if (value === null) {
    return 'null';
  }

  if (Array.isArray(value)) {
    return 'array';
  }

  return typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value;
}

/** The contract's one form of date-time: UTC, seconds, +00:00. */
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/;

/** Where `value` breaks `schema` (the keywords the contract uses); an empty list when it fits. */
export function valueErrors(schema: Schema, value: unknown, at = '$'): string[] {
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

    if (schema.anyOf !== undefined && !schema.anyOf.some((option) => valueErrors(option, value, at).length === 0)) {
      errors.push(`${at}: fits none of anyOf`);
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

    if (typeof value === 'number') {
      if (schema.minimum !== undefined && value < schema.minimum) {
        errors.push(`${at}: below ${String(schema.minimum)}`);
      }

      if (schema.maximum !== undefined && value > schema.maximum) {
        errors.push(`${at}: above ${String(schema.maximum)}`);
      }
    }

    if (typeof value === 'string') {
      if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(value)) {
        errors.push(`${at}: does not match ${schema.pattern}`);
      }

      if (schema.maxLength !== undefined && Array.from(value).length > schema.maxLength) {
        errors.push(`${at}: longer than ${String(schema.maxLength)}`);
      }

      if (schema.format === 'date-time' && !DATE_TIME.test(value)) {
        errors.push(`${at}: not a date-time of the contract's form`);
      }
    }

    if (Array.isArray(value)) {
      if (schema.minItems !== undefined && value.length < schema.minItems) {
        errors.push(`${at}: fewer than ${String(schema.minItems)} items`);
      }

      if (schema.maxItems !== undefined && value.length > schema.maxItems) {
        errors.push(`${at}: more than ${String(schema.maxItems)} items`);
      }

      const items = schema.items;

      if (items !== undefined) {
        value.forEach((item, index) => {
          check(items, item, `${at}[${String(index)}]`);
        });
      }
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
        const additional = schema.additionalProperties;

        if (property !== undefined) {
          check(property, item, `${at}.${key}`);
        } else if (additional === false) {
          errors.push(`${at}.${key}: not in the schema`);
        } else if (typeof additional === 'object') {
          check(additional, item, `${at}.${key}`);
        }
      }
    }
  };

  check(schema, value, at);

  return errors;
}

/** Where `value` breaks the schema of `components.schemas` that `name` names. */
export function schemaErrors(name: string, value: unknown): string[] {
  return valueErrors({ $ref: `#/components/schemas/${name}` }, value, name);
}

/** The operations of the document: method (upper case), path and operationId, with its x-shieldon-* fields. */
export function contractOperations(): {
  method: string;
  path: string;
  operationId: string;
  auth: string | undefined;
  permissions: string[];
  sudo: boolean;
  throttle: { limit: number; minutes: number; bucket: string } | null;
  statuses: string[];
}[] {
  return Object.entries(openapi.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([, operation]) => typeof operation === 'object' && typeof operation.operationId === 'string')
      .map(([method, operation]) => ({
        method: method.toUpperCase(),
        path,
        operationId: operation.operationId ?? '',
        auth: operation['x-shieldon-auth'],
        permissions: [operation['x-shieldon-permission'] ?? []].flat(),
        sudo: operation['x-shieldon-sudo'] ?? false,
        throttle: operation['x-shieldon-throttle'] ?? null,
        statuses: Object.keys(operation.responses ?? {}),
      })),
  );
}

/**
 * The schema of an operation's answer of `status`, as `mediaType`: null
 * when the status is documented without a body of that type; undefined
 * when the operation does not document the status.
 */
export function responseSchema(operationId: string, status: number, mediaType: string): Schema | null | undefined {
  const operation = Object.values(openapi.paths)
    .flatMap((item) => Object.values(item))
    .find((other) => other.operationId === operationId);
  let response = operation?.responses?.[String(status)];

  if (response?.$ref !== undefined) {
    response = openapi.components.responses[response.$ref.replace('#/components/responses/', '')];
  }

  return response === undefined ? undefined : (response.content?.[mediaType]?.schema ?? null);
}
