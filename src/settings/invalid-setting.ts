import { InvalidArgumentError } from '../errors.js';

/**
 * A setting value, or a change of settings, that is refused.
 *
 * `key` names the setting at fault when there is one, so a form can show
 * the message next to its field without reading the message.
 */
export class InvalidSettingError extends InvalidArgumentError {
  constructor(
    message: string,
    readonly key: string | null = null,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
