import type { Visitor } from '../inspection/visitor.js';
import { asciiLower, isPhpArray, phpGet, phpList } from '../support/php.js';
import { InvalidTrapFileError } from './invalid-trap-file.js';
import { Trap } from './trap.js';

/** An ISO 8601 time with its offset, read: the instant and the offset in minutes. */
interface ReadTime {
  time: Date;
  offset: number;
}

const ATOM = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:Z|([+-])(\d{2}):(\d{2}))$/;

/**
 * The time of a "generated_at" value as PHP's date parser reads it, or
 * null when it refuses it: a month from 1 to 12, a day from 0 to 31, an
 * hour from 0 to 24, a minute from 0 to 59 and a second from 0 to 60. A
 * day, hour or second past the end of its unit rolls over into the next
 * ("2026-02-30" is March 2), as PHP rolls it over.
 */
function readTime(text: string): ReadTime | null {
  const match = ATOM.exec(text);

  if (match === null) {
    return null;
  }

  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  if (month < 1 || month > 12 || day > 31 || hour > 24 || minute > 59 || second > 60) {
    return null;
  }

  const milliseconds = Math.floor(Number(`0.${match[7] ?? '0'}`) * 1000);
  const offset = (match[8] === '-' ? -1 : 1) * (Number(match[9] ?? '0') * 60 + Number(match[10] ?? '0'));
  const time = new Date(0);
  time.setUTCFullYear(year, month - 1, day);
  time.setUTCHours(hour, minute, second, milliseconds);

  return { time: new Date(time.getTime() - offset * 60_000), offset };
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/** PHP `format(DATE_ATOM)` of `time` at `offset` minutes from UTC: "2026-12-13T08:00:00+00:00". */
function atom(time: Date, offset: number): string {
  const local = new Date(time.getTime() + offset * 60_000);
  const sign = offset < 0 ? '-' : '+';
  const absolute = Math.abs(offset);

  return (
    `${pad(local.getUTCFullYear(), 4)}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}` +
    `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`
  );
}

/**
 * Whether a decoded JSON value nests deeper than `limit`, as json_decode()
 * counts: the value is at depth 1 and each array or object puts its
 * members one deeper, so `{"a": [1]}` is 3 deep. It stops looking past
 * the limit, so a deep value costs no deep recursion.
 */
function nestsDeeper(value: unknown, limit: number, depth = 1): boolean {
  if (depth > limit) {
    return true;
  }

  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).some((member) => nestsDeeper(member, limit, depth + 1))
  );
}

/**
 * The decoy URLs of one site, as the trap file holds them (TrapFile):
 *
 *     {
 *         "version": 1,
 *         "generated_at": "2026-12-13T08:00:00+00:00",
 *         "traps": [
 *             {"path": "/api/v2/payments/apple-pay/validate-merchant/7f3a9c2e", "family": "apple-pay", "name": "paymentsApplePayValidateMerchant"}
 *         ]
 *     }
 *
 * The server matches requests against it (match()), and the front-end
 * build puts the same paths in the site's scripts, so the file is
 * committed with the app and both read the same one.
 *
 * A request matches a trap when either reading of its path (the
 * router's or the resolved one, see RequestPath) is the trap's path,
 * without regard to letter case, whatever the method. Both readings
 * have the query string and a trailing "/" dropped and are decoded
 * once, so "/API/V2/Payments%2Fapple-pay/.../?x=1" matches too. Each
 * request costs two lookups in a map.
 */
export class TrapSet {
  static readonly VERSION = 1;

  static readonly MAX_TRAPS = 500;

  /** How deep the JSON may nest, as json_decode() counts: the file needs 4. */
  static readonly MAX_DEPTH = 8;

  /**
   * "generated_at": an ISO 8601 date and time with its offset, as
   * toJson() writes it. Relative words ("now") are refused, as the Vite
   * plugin refuses them.
   */
  static readonly GENERATED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

  private readonly byKey: ReadonlyMap<string, Trap>;

  readonly traps: readonly Trap[];

  readonly generatedAt: Date;

  /**
   * @param generatedAt When the traps were made.
   * @param utcOffset The offset from UTC, in minutes, toJson() writes `generatedAt` with (PHP keeps the time's own zone); 0 for UTC.
   *
   * @throws {InvalidTrapFileError} when there is no trap, too many, or two with the same path.
   */
  constructor(
    traps: Iterable<Trap>,
    generatedAt: Date,
    readonly utcOffset = 0,
  ) {
    const byKey = new Map<string, Trap>();

    for (const trap of traps) {
      if (byKey.has(trap.key())) {
        throw new InvalidTrapFileError(`The trap "${trap.path}" is listed twice.`);
      }

      byKey.set(trap.key(), trap);
    }

    if (byKey.size === 0 || byKey.size > TrapSet.MAX_TRAPS) {
      throw new InvalidTrapFileError(
        `A trap file holds from 1 to ${String(TrapSet.MAX_TRAPS)} traps, ${String(byKey.size)} given.`,
      );
    }

    this.byKey = byKey;
    this.traps = Object.freeze([...byKey.values()]);
    this.generatedAt = new Date(generatedAt.getTime());
    Object.freeze(this);
  }

  /** The trap the visitor asked for, or null. */
  match(visitor: Visitor): Trap | null {
    return this.byKey.get(asciiLower(visitor.routerPath)) ?? this.byKey.get(asciiLower(visitor.normalizedPath)) ?? null;
  }

  /** Whether `path` is one of the traps, without regard to letter case. */
  has(path: string): boolean {
    return this.byKey.has(asciiLower(path));
  }

  /**
   * @throws {InvalidTrapFileError} when the JSON is not a trap file of this version.
   */
  static fromJson(json: string): TrapSet {
    let data: unknown;

    try {
      data = JSON.parse(json);
    } catch {
      throw new InvalidTrapFileError('The trap file is not valid JSON: Syntax error');
    }

    if (nestsDeeper(data, TrapSet.MAX_DEPTH)) {
      throw new InvalidTrapFileError('The trap file is not valid JSON: Maximum stack depth exceeded');
    }

    // 1.0 is 1 to JavaScript, as to the Vite plugin.
    if (Array.isArray(data) || !isPhpArray(data) || phpGet(data, 'version') !== TrapSet.VERSION) {
      throw new InvalidTrapFileError(`The trap file must be an object with "version": ${String(TrapSet.VERSION)}.`);
    }

    const generatedAt = phpGet(data, 'generated_at');
    const time = typeof generatedAt === 'string' ? readTime(generatedAt) : null;

    if (time === null) {
      throw new InvalidTrapFileError(
        'The trap file needs "generated_at", a date and time such as "2026-12-13T08:00:00+00:00".',
      );
    }

    const list = phpList(phpGet(data, 'traps'));

    if (list === null) {
      throw new InvalidTrapFileError('The trap file needs "traps", a list.');
    }

    const traps = list.map((entry, index) => {
      const path = phpGet(entry, 'path');
      const family = phpGet(entry, 'family');
      const name = phpGet(entry, 'name');

      if (typeof path !== 'string' || typeof family !== 'string' || typeof name !== 'string') {
        throw new InvalidTrapFileError(
          `Trap ${String(index + 1)} needs a "path", a "family" and a "name", each a string.`,
        );
      }

      return new Trap(path, family, name);
    });

    return new TrapSet(traps, time.time, time.offset);
  }

  toJson(): string {
    return `${JSON.stringify(
      {
        version: TrapSet.VERSION,
        generated_at: atom(this.generatedAt, this.utcOffset),
        traps: this.traps.map((trap) => trap.toArray()),
      },
      null,
      4,
    )}\n`;
  }
}
