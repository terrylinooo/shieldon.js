import { truncate } from '../alerts/truncate.js';
import { RuntimeError } from '../errors.js';
import { trim } from '../support/php.js';

/**
 * An edge firewall could not be reached, refused a change, or answered
 * in a way the driver does not understand.
 *
 * The message names the provider and, when there is one, the HTTP status
 * and the provider's own explanation, with the credentials the driver
 * passed redacted. It never holds the client's own error, which may quote
 * a URL or a header (it has no `cause`), so it is safe to log and to show.
 */
export class EdgeSyncFailedError extends RuntimeError {
  /** The longest explanation kept from the provider's answer. */
  static readonly MAX_DETAIL = 300;

  /** @param provider The service ("Cloudflare"). */
  private constructor(
    readonly provider: string,
    message: string,
  ) {
    super(message);
  }

  static invalidRequest(provider: string): EdgeSyncFailedError {
    return new EdgeSyncFailedError(provider, `${provider}: the request could not be built; check the settings.`);
  }

  /**
   * @param cause What went wrong, in a few words free of secrets ("network error"); empty if unknown.
   */
  static unreachable(provider: string, cause = ''): EdgeSyncFailedError {
    return new EdgeSyncFailedError(provider, `${provider} could not be reached${cause === '' ? '' : ` (${cause})`}.`);
  }

  /**
   * The provider refused the request, with HTTP `status` and, in
   * `detail`, its own explanation. Every non-empty string in `secrets`
   * (the API token, say) is redacted from it.
   */
  static refused(provider: string, status: number, detail = '', secrets: readonly string[] = []): EdgeSyncFailedError {
    const clean = EdgeSyncFailedError.clean(detail, secrets);

    return new EdgeSyncFailedError(
      provider,
      `${provider} answered with HTTP ${String(Math.trunc(status))}${clean === '' ? '.' : `: ${clean}`}`,
    );
  }

  /**
   * The provider's sign-in (an OAuth token endpoint) refused the
   * credentials, with HTTP `status` and, in `detail`, its explanation,
   * every non-empty string in `secrets` redacted.
   */
  static signInRefused(
    provider: string,
    status: number,
    detail = '',
    secrets: readonly string[] = [],
  ): EdgeSyncFailedError {
    const clean = EdgeSyncFailedError.clean(detail, secrets);

    return new EdgeSyncFailedError(
      provider,
      `${provider} could not sign in (HTTP ${String(Math.trunc(status))})${clean === '' ? '.' : `: ${clean}`}`,
    );
  }

  /** More entries than the provider's list can hold: `count` wanted, at most `capacity`. */
  static tooMany(provider: string, count: number, capacity: number, hint: string): EdgeSyncFailedError {
    return new EdgeSyncFailedError(
      provider,
      `${provider} can hold ${String(capacity)} entries here and ${String(count)} are wanted; ${hint}`,
    );
  }

  /** The answer is not what the provider's API documents: `what` says how. */
  static unexpected(provider: string, what: string): EdgeSyncFailedError {
    return new EdgeSyncFailedError(provider, `${provider} gave an unexpected answer: ${what}.`);
  }

  /** A change the provider accepted failed while it was being applied. */
  static operationFailed(provider: string, detail = '', secrets: readonly string[] = []): EdgeSyncFailedError {
    const clean = EdgeSyncFailedError.clean(detail, secrets);

    return new EdgeSyncFailedError(
      provider,
      `${provider} could not apply the change${clean === '' ? '.' : `: ${clean}`}`,
    );
  }

  /** A change the provider accepted was still being applied after `seconds`. */
  static stillPending(provider: string, seconds: number): EdgeSyncFailedError {
    return new EdgeSyncFailedError(
      provider,
      `${provider} was still applying the change after about ${String(seconds)} seconds; the next run picks up where it stands.`,
    );
  }

  /**
   * Control characters become spaces, the secrets "[redacted]" (the
   * longest first, one after another, as PHP's str_replace() with an
   * array), and the text is cut to MAX_DETAIL.
   */
  private static clean(text: string, secrets: readonly string[]): string {
    // eslint-disable-next-line no-control-regex -- control characters are what this strips
    let clean = trim(text.replace(/[\x00-\x1F\x7F]+/g, ' '));
    const sorted = secrets.filter((secret) => secret !== '').sort((a, b) => b.length - a.length);

    for (const secret of sorted) {
      clean = clean.split(secret).join('[redacted]');
    }

    return truncate(clean, EdgeSyncFailedError.MAX_DETAIL);
  }
}
