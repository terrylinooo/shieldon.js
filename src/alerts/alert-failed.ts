import { RuntimeError } from '../errors.js';
import { byteLength, jsonText, trim } from '../support/php.js';
import { truncate } from './truncate.js';
import { urlParts } from './webhook-url.js';

/**
 * An alert channel could not be reached or refused the alert.
 *
 * The message names the channel and, when there is one, the HTTP status
 * and the service's own explanation ("Bad Request: chat not found"). It
 * never holds the webhook URL, the bot token or the client's own error,
 * which may quote them (it has no `cause`), so it is safe to log and to
 * show.
 */
export class AlertFailedError extends RuntimeError {
  /** The longest explanation kept from the service's answer. */
  static readonly MAX_DETAIL = 200;

  /**
   * @param channel The service ("Slack"), not the name the channel has in
   *   AlertChannels ("ops"), which the report callback and the error log
   *   give alongside.
   */
  private constructor(
    readonly channel: string,
    message: string,
  ) {
    super(message);
  }

  static invalidRequest(channel: string): AlertFailedError {
    return new AlertFailedError(channel, `${channel}: the request could not be built; check the webhook URL or token.`);
  }

  /**
   * @param cause What went wrong, in a few words free of secrets ("network error"); empty if unknown.
   */
  static unreachable(channel: string, cause = ''): AlertFailedError {
    return new AlertFailedError(channel, `${channel} could not be reached${cause === '' ? '' : ` (${cause})`}.`);
  }

  /**
   * The service answered with `status`. Its explanation is taken from
   * `body`: Telegram's "description" or Discord's "message" in JSON, or
   * Slack's one-line plain text. Anything in it that looks like a part of
   * `url` (the token, the webhook's secret path) is redacted.
   *
   * @param body The answer's body, if it was read: text, or its bytes. Bytes that are not UTF-8 hold no JSON, as json_decode() refuses them, and are read as plain text with U+FFFD in place of the bad bytes.
   * @param url The URL the alert was posted to; a secret.
   */
  static status(channel: string, status: number, body: string | Uint8Array = '', url = ''): AlertFailedError {
    const detail = AlertFailedError.detail(body, url);

    return new AlertFailedError(
      channel,
      `${channel} answered with HTTP ${String(Math.trunc(status))}${detail === '' ? '.' : `: ${detail}`}`,
    );
  }

  private static detail(answer: string | Uint8Array, url: string): string {
    const strict = typeof answer === 'string' ? answer : jsonText(answer);
    const body = strict ?? new TextDecoder().decode(answer as Uint8Array);
    let text = '';
    let json: unknown = undefined;

    try {
      json = strict === null ? undefined : JSON.parse(strict);
    } catch {
      // Not JSON: plain text, or an error page.
    }

    if (typeof json === 'object' && json !== null) {
      const answer = json as Readonly<Record<string, unknown>>;
      const description = Array.isArray(json) ? undefined : answer['description'];
      const message = Array.isArray(json) ? undefined : answer['message'];
      text = typeof description === 'string' ? description : typeof message === 'string' ? message : '';
    } else if (!body.includes('<') && !trim(body).includes('\n')) {
      // Plain text, as Slack answers ("invalid_token"); not an HTML error page.
      text = body;
    }

    // eslint-disable-next-line no-control-regex -- control characters are what this strips
    text = trim(text.replace(/[\x00-\x1F\x7F]+/g, ' '));

    if (text === '') {
      return '';
    }

    for (const secret of AlertFailedError.secrets(url)) {
      text = text.split(secret).join('[redacted]');
    }

    return truncate(text, AlertFailedError.MAX_DETAIL);
  }

  /**
   * The URL and the parts of it that may be secret, longest first: every
   * piece of its path and query that is not a plain word, or is long.
   */
  private static secrets(url: string): string[] {
    if (url === '') {
      return [];
    }

    const parts = urlParts(url);
    const rest = `${parts?.path ?? ''}?${parts?.query ?? ''}`;
    const secrets = [url];

    for (const piece of rest.split(/[/?&=:#]+/)) {
      const length = byteLength(piece);

      if (length >= 20 || (length >= 6 && !/^[A-Za-z]+$/.test(piece))) {
        secrets.push(piece);
      }
    }

    return secrets.sort((a, b) => byteLength(b) - byteLength(a));
  }
}
