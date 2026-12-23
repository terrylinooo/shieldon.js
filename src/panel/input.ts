/**
 * What an input of a request's body must be: always a string, and
 * required, required unless another input is given, at most `max`
 * characters, or given again as `{field}_confirmation`.
 *
 * @internal Not exported from the package root.
 */
export interface StringRule {
  required?: true;
  /** Required unless this other input is given (Laravel's `required_without`). */
  requiredWithout?: string;
  /** The most characters (code points, as PHP's mb_strlen counts). */
  max?: number;
  /** `{field}_confirmation` must be the same (Laravel's `confirmed`). */
  confirmed?: true;
}

/** The result of checking a body: the strings given, or the 422's messages by input. */
export type Checked<Field extends string> =
  | { values: Partial<Record<Field, string>>; errors: null }
  | { values: null; errors: Record<string, string[]> };

/** "current_password" as a message names it: "current password". */
function attribute(field: string): string {
  return field.replaceAll('_', ' ');
}

/** Whether a value counts as given, as Laravel's `required` reads it: not null, not blank. */
function filled(value: unknown): boolean {
  return value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');
}

/**
 * Check the inputs of a request's body as the PHP panel's Laravel rules
 * do (`required`, `string`, `max`, `required_without`, `confirmed`), with
 * Laravel's English messages. Each input gets the message of its first
 * rule that fails; an input that is neither given nor required is left out.
 *
 * @internal Not exported from the package root.
 */
export function checkStrings<Field extends string>(
  input: Readonly<Record<string, unknown>>,
  rules: Readonly<Record<Field, StringRule>>,
): Checked<Field> {
  const values: Partial<Record<Field, string>> = {};
  const errors: Record<string, string[]> = {};

  for (const [field, rule] of Object.entries(rules) as [Field, StringRule][]) {
    const value = input[field];
    const name = attribute(field);
    const other = rule.requiredWithout;
    const required = rule.required === true || (other !== undefined && !filled(input[other]));

    if (!filled(value)) {
      if (required) {
        errors[field] = [
          other === undefined
            ? `The ${name} field is required.`
            : `The ${name} field is required when ${attribute(other)} is not present.`,
        ];
      }

      continue;
    }

    if (typeof value !== 'string') {
      errors[field] = [`The ${name} field must be a string.`];
    } else if (rule.max !== undefined && Array.from(value).length > rule.max) {
      errors[field] = [`The ${name} field must not be greater than ${String(rule.max)} characters.`];
    } else if (rule.confirmed === true && input[`${field}_confirmation`] !== value) {
      errors[field] = [`The ${name} field confirmation does not match.`];
    } else {
      values[field] = value;
    }
  }

  return Object.keys(errors).length > 0 ? { values: null, errors } : { values, errors: null };
}
