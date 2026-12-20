import type { AlertKind } from '../enums/alert-kind.js';
import { entriesOf } from '../support/entries.js';
import { ReadonlyMapView } from '../support/readonly-map.js';

/**
 * A message to administrators, already worded, for any channel.
 *
 * AlertComposer writes them from the firewall's events; each AlertSender
 * formats them for its channel.
 */
export class Alert {
  /** Labels and values, in order. */
  readonly details: ReadonlyMap<string, string>;

  /**
   * @param kind The kind of ban it is about; null for a test or another message of your own.
   * @param subject One line that says what happened.
   * @param intro A sentence or two of explanation.
   * @param details Labels and values, in order: a Map, or a plain object
   *   (whose integer-like keys JavaScript would put first).
   * @param ip The address the alert is about, if any.
   */
  constructor(
    readonly kind: AlertKind | null,
    readonly subject: string,
    readonly intro: string,
    details: ReadonlyMap<string, string> | Readonly<Record<string, string>> = {},
    readonly ip: string | null = null,
  ) {
    this.details = new ReadonlyMapView(entriesOf(details));
    Object.freeze(this);
  }

  /**
   * The alert as plain text: the subject, the intro, then one
   * "label: value" line per detail.
   */
  text(): string {
    return [this.subject, this.intro, ...this.detailLines()].join('\n');
  }

  detailLines(): string[] {
    return [...this.details].map(([label, value]) => `${label}: ${value}`);
  }
}
