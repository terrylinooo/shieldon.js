import { InvalidArgumentError } from '../errors.js';

/**
 * A component definition that does not fit, with the field at fault
 * ("name", "conditions.2.value") when there is one, so a form can show
 * the message next to it.
 */
export class InvalidComponentError extends InvalidArgumentError {
  constructor(
    message: string,
    readonly field: string | null = null,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }

  /** The same message, its field put under `prefix` ("conditions.2"). */
  under(prefix: string): InvalidComponentError {
    return new InvalidComponentError(this.message, this.field === null ? prefix : `${prefix}.${this.field}`, {
      cause: this,
    });
  }
}
