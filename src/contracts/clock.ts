/**
 * The source of the current time for everything time-based in Shieldon.
 *
 * The counterpart of PHP's PSR-20 clock: `now()` is synchronous and returns
 * a `Date` the caller must not mutate. Tests use `FrozenClock`.
 */
export interface Clock {
  now(): Date;
}
