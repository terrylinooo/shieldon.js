import { InvalidArgumentError } from '../errors.js';

/**
 * A configuration (`Shieldon.create()`, `shieldon --config`, the
 * `SHIELDON_*` environment variables) that is refused. `key` names the
 * key at fault, such as `database.connection`.
 */
export class InvalidConfigError extends InvalidArgumentError {
  constructor(
    message: string,
    readonly key: string,
  ) {
    super(message);
  }
}
