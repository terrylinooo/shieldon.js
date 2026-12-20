import { EdgeEntry } from '../edge/edge-entry.js';
import type { UpdateSettings } from './update-settings.js';

/** The strings of a list setting, or none. */
function strings(value: unknown): string[] {
  return Array.isArray(value) ? (value as unknown[]).filter((item): item is string => typeof item === 'string') : [];
}

/**
 * An administrator keeps addresses off the edge firewalls while the
 * firewall still bans them: they are added to the `edge.never_block`
 * run-time setting (through UpdateSettings, so the change is stored,
 * checked and announced like any other), and the next sync removes them
 * from every provider.
 *
 * The list in force is kept, the configuration's included, so storing it
 * never drops an address the static configuration gave.
 */
export class KeepOffEdge {
  static readonly SETTING = 'edge.never_block';

  constructor(private readonly update: UpdateSettings) {
    Object.freeze(this);
  }

  /**
   * Returns the list now in force. Addresses it covers already are not
   * added again; nothing is stored when none is new.
   *
   * @param ranges Addresses and CIDR ranges.
   * @throws {InvalidArgumentError} (rejects) when an entry is not an address or range, or the settings refuse the list.
   */
  async run(ranges: readonly string[]): Promise<string[]> {
    const list = strings((await this.update.run({})).get(KeepOffEdge.SETTING));
    // The settings in force hold valid ranges only.
    const known = new Set(list.map((range) => new EdgeEntry(range).cidr));
    const added: string[] = [];

    for (const range of ranges) {
      const entry = new EdgeEntry(range);

      if (!known.has(entry.cidr)) {
        known.add(entry.cidr);
        added.push(entry.notation());
      }
    }

    if (added.length === 0) {
      return list;
    }

    return strings((await this.update.run({ [KeepOffEdge.SETTING]: [...list, ...added] })).get(KeepOffEdge.SETTING));
  }
}
