/**
 * How many log entries fell in the 24 hours from `since`.
 */
export class DailyCount {
  readonly since: Date;

  constructor(
    since: Date,
    readonly count: number,
  ) {
    this.since = new Date(since.getTime());
    Object.freeze(this);
  }
}
