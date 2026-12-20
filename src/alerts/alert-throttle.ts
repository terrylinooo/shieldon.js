import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import type { AlertKind } from '../enums/alert-kind.js';
import { assertInt } from '../support/php.js';
import { InvalidAlertSettingError } from './invalid-alert-setting.js';
import { Suppressed } from './suppressed.js';
import { ThrottleDecision } from './throttle-decision.js';

/** The settings of an AlertThrottle (PHP named arguments). */
export interface AlertThrottleOptions {
  /** The length of a window in seconds; DEFAULT_WINDOW (600) by default. */
  window?: number;
  /** How many past windows a summary waits in, unclaimed; DEFAULT_LOOKBACK (6) by default. */
  lookback?: number;
  /** Which counts this throttle shares: letters, digits, "_", "-" and "."; "default" by default. */
  scope?: string;
}

/**
 * Lets one alert of each kind through per window and counts the rest, so
 * a flood of bans costs one message plus one summary, not one per ban.
 *
 * Windows are fixed and aligned to the Unix epoch (10 minutes by default),
 * not to the first alert: two alerts on either side of a boundary, such as
 * 10:09:59 and 10:10:00, are both sent. The first alert of a kind in a
 * window is sent; the others are counted.
 * Once the window is over, its count is reported once, in a Suppressed
 * summary: by the first alert of a later window, or by due(), which you
 * schedule so a summary also goes out when no new alert follows. The
 * counts of every past window still waiting are summed into one summary
 * per kind, so a hit never brings more than one summary with it. Counts
 * are kept for `lookback` windows after their own (an hour by default),
 * so a late or skipped run still finds them; a window older than that,
 * with no alert and no due() since, is dropped unreported. The counts are
 * keyed by the window's length too, so changing `window` (or `scope`)
 * starts afresh: the summaries still waiting under the old length are
 * dropped unreported.
 *
 * The counts live in the CounterStore, so every process sharing the store
 * shares the throttle; a store kept in one Node process throttles nothing
 * across a cluster. Each step is one increment: on a store that
 * increments atomically (SqlCounterStore) two processes never both send
 * the first alert of a window or both send one summary. On one that
 * reads, then writes (CacheCounterStore), they now and then may, and a
 * count may come out short. A ban counted by a slow process after its
 * window's summary went out is not reported.
 */
export class AlertThrottle {
  static readonly DEFAULT_WINDOW = 600;

  static readonly DEFAULT_LOOKBACK = 6;

  static readonly DEFAULT_SCOPE = 'default';

  /**
   * The most past windows a summary may wait in: each is one read of the
   * store per kind when a window's first alert comes and on every due().
   */
  static readonly MAX_LOOKBACK = 1000;

  /** The longest a count may be kept, `window` times (`lookback` + 1), in seconds: 366 days. */
  static readonly MAX_SPAN = 31_622_400;

  readonly window: number;

  readonly lookback: number;

  readonly scope: string;

  /**
   * @throws {InvalidAlertSettingError} when `window` is less than one
   *   second, `lookback` less than one window or more than MAX_LOOKBACK,
   *   the two together keep counts longer than MAX_SPAN, or `scope` is
   *   malformed. Strict on purpose: pass constants, or validate values
   *   that come from a user's settings first.
   * @throws {TypeError} when `window` or `lookback` is not an integer (PHP int).
   */
  constructor(
    private readonly counters: CounterStore,
    private readonly clock: Clock,
    options: AlertThrottleOptions = {},
  ) {
    const {
      window = AlertThrottle.DEFAULT_WINDOW,
      lookback = AlertThrottle.DEFAULT_LOOKBACK,
      scope = AlertThrottle.DEFAULT_SCOPE,
    } = options;

    assertInt(window, 'window');
    assertInt(lookback, 'lookback');

    if (window < 1) {
      throw new InvalidAlertSettingError(
        `The alert window must last at least one second, ${String(window)} given.`,
        'window',
      );
    }

    if (lookback < 1 || lookback > AlertThrottle.MAX_LOOKBACK) {
      throw new InvalidAlertSettingError(
        `The alert lookback must be from one to ${String(AlertThrottle.MAX_LOOKBACK)} windows, ${String(lookback)} given.`,
        'lookback',
      );
    }

    // Divided rather than multiplied, as PHP does to avoid an overflow.
    if (Math.trunc(AlertThrottle.MAX_SPAN / (lookback + 1)) < window) {
      throw new InvalidAlertSettingError(
        `The alert window (${String(window)} seconds) times the lookback plus one (${String(lookback + 1)}) must not exceed 366 days.`,
        'window',
      );
    }

    if (!/^[A-Za-z0-9_.-]+$/.test(scope)) {
      throw new InvalidAlertSettingError('The alert scope must be made of letters, digits, "_", "-" and ".".', 'scope');
    }

    this.window = window;
    this.lookback = lookback;
    this.scope = scope;
    Object.freeze(this);
  }

  /**
   * Count one alert of `kind`. It is sent when it is the first of its kind
   * in the current window; the summary of the earlier windows that are
   * still due comes with it.
   */
  async hit(kind: AlertKind): Promise<ThrottleDecision> {
    const index = this.index();
    const first = (await this.counters.increment(this.key(kind, index), this.ttl())) === 1;

    return new ThrottleDecision(first, first ? await this.claimAll(kind, index) : null);
  }

  /**
   * The summaries of past windows that no one has sent yet, one per kind
   * that had alerts held back, in the order of `kinds`. Each window is
   * counted once, across every process; run it at least once per window
   * to send them on time.
   */
  async due(kinds: readonly AlertKind[]): Promise<Suppressed[]> {
    const index = this.index();
    const due: Suppressed[] = [];

    for (const kind of kinds) {
      const summary = await this.claimAll(kind, index);

      if (summary !== null) {
        due.push(summary);
      }
    }

    return due;
  }

  /**
   * The past windows of `kind` that held alerts back and that no one has
   * claimed yet, summed into one summary.
   */
  private async claimAll(kind: AlertKind, current: number): Promise<Suppressed | null> {
    let held = 0;
    let first: number | null = null;
    let last = 0;

    for (let index = current - this.lookback; index < current; index++) {
      const count = await this.claim(kind, index);

      if (count > 0) {
        held += count;
        first ??= index;
        last = index;
      }
    }

    if (first === null) {
      return null;
    }

    return new Suppressed(kind, held, Timestamp.at(first * this.window), Timestamp.at((last + 1) * this.window));
  }

  /**
   * How many alerts window `index` held back, if no one has claimed them
   * yet; zero otherwise.
   */
  private async claim(kind: AlertKind, index: number): Promise<number> {
    const held = (await this.counters.get(this.key(kind, index))) - 1;

    if (held < 1 || (await this.counters.increment(`${this.key(kind, index)}:summary`, this.ttl())) !== 1) {
      return 0;
    }

    return held;
  }

  /** The current window (PHP intdiv(), which truncates towards zero). */
  private index(): number {
    return Math.trunc(Timestamp.of(this.clock.now()) / this.window);
  }

  private key(kind: AlertKind, index: number): string {
    return `shieldon:alert:${this.scope}:${kind}:${String(this.window)}:${String(index)}`;
  }

  /**
   * A window's counts are read during the `lookback` windows after it, so
   * they outlive the window they count.
   */
  private ttl(): number {
    return (this.lookback + 1) * this.window;
  }
}
