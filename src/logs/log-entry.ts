import { Timestamp } from '../clock/timestamp.js';
import type { Action } from '../enums/action.js';
import type { Reason } from '../enums/reason.js';
import { InvalidArgumentError } from '../errors.js';
import type { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import { IpAddress } from '../net/ip-address.js';
import { assertInt, asciiUpper } from '../support/php.js';

/** The optional parts of a LogEntry (PHP named arguments). */
export interface LogEntryOptions {
  detail?: string | null;
  /** Default `GET`; stored upper case. */
  method?: string;
  /** Default `/`. */
  path?: string;
  /** Default empty. */
  userAgent?: string;
  /** Assigned by the repository; null before the entry is stored. */
  id?: number | null;
}

/** A lone UTF-16 surrogate: text a JavaScript string can hold but UTF-8 cannot. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * One thing the firewall did to one visitor.
 *
 * Text that comes from the request is visitor-controlled: it is made valid
 * UTF-8 (a lone surrogate becomes U+FFFD) and cut to the column sizes every
 * store shares, in UTF-8 bytes, so any request can be logged. Session ids
 * are never logged.
 */
export class LogEntry {
  static readonly MAX_DETAIL = 255;

  static readonly MAX_METHOD = 16;

  static readonly MAX_PATH = 2048;

  static readonly MAX_USER_AGENT = 512;

  /** The IP address in canonical form (IpAddress.canonical()). */
  readonly ip: string;

  readonly occurredAt: Date;

  readonly detail: string | null;

  readonly method: string;

  readonly path: string;

  readonly userAgent: string;

  /** Assigned by the repository; null before the entry is stored. */
  readonly id: number | null;

  /**
   * @throws {InvalidArgumentError} when the IP is not valid.
   */
  constructor(
    ip: string,
    readonly action: Action,
    readonly reason: Reason | null,
    occurredAt: Date,
    options: LogEntryOptions = {},
  ) {
    const canonical = IpAddress.canonical(ip);

    if (canonical === null) {
      throw new InvalidArgumentError(`"${ip}" is not a valid IP address.`);
    }

    const id = options.id ?? null;

    if (id !== null) {
      assertInt(id, 'id');
    }

    const detail = options.detail ?? null;
    this.ip = canonical;
    this.occurredAt = Timestamp.truncate(occurredAt);
    this.detail = detail === null ? null : LogEntry.clip(detail, LogEntry.MAX_DETAIL);
    this.method = LogEntry.clip(asciiUpper(options.method ?? 'GET'), LogEntry.MAX_METHOD);
    this.path = LogEntry.clip(options.path ?? '/', LogEntry.MAX_PATH);
    this.userAgent = LogEntry.clip(options.userAgent ?? '', LogEntry.MAX_USER_AGENT);
    this.id = id;
    Object.freeze(this);
  }

  static fromVerdict(visitor: Visitor, verdict: Verdict, occurredAt: Date): LogEntry {
    return new LogEntry(visitor.ip, verdict.action, verdict.reason, occurredAt, {
      detail: verdict.detail,
      method: visitor.method,
      path: visitor.path,
      userAgent: visitor.userAgent,
    });
  }

  withId(id: number): LogEntry {
    return new LogEntry(this.ip, this.action, this.reason, this.occurredAt, {
      detail: this.detail,
      method: this.method,
      path: this.path,
      userAgent: this.userAgent,
      id,
    });
  }

  /** Well-formed text of at most `bytes` UTF-8 bytes, never ending in a cut character. */
  private static clip(text: string, bytes: number): string {
    const encoded = Buffer.from(text.replace(LONE_SURROGATE, '�'), 'utf8');

    if (encoded.length <= bytes) {
      return encoded.toString('utf8');
    }

    // Back up to the first byte of the character the cut falls in (UTF-8
    // continuation bytes are 10xxxxxx) and drop it with what follows.
    let end = bytes;

    while (((encoded[end] ?? 0) & 0xc0) === 0x80) {
      end--;
    }

    return encoded.subarray(0, end).toString('utf8');
  }
}
