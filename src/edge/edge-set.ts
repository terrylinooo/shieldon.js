import { entriesOf } from '../support/entries.js';
import type { EdgeEntry } from './edge-entry.js';

/** What an EdgeSet holds besides its entries. */
export interface EdgeSetOptions {
  /** The provider's id of an entry, keyed by its EdgeEntry.cidr. */
  refs?: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
  /** The provider's version of each list (lock token, ETag), keyed by the driver's name for the list. */
  versions?: Readonly<Record<string, string>>;
  /** The provider's ids of items that repeat an entry of the set. */
  duplicates?: readonly string[];
}

/**
 * What an edge firewall holds, as a driver read it: the entries, each
 * one's id at the provider when removing it needs one, the versions the
 * provider gave the lists the set is kept in, for a driver whose updates
 * must name them, and the ids of duplicate items.
 *
 * `versions` is keyed by the driver's own name for each list: AWS WAF
 * keeps IPv4 and IPv6 in two IP sets, each with its own lock token, keyed
 * by IpFamily value ("ipv4", "ipv6"); a provider with one list and one
 * ETag (Azure) uses one key.
 *
 * `duplicates()` are the provider's ids of items that come out as an
 * entry the set already holds ("192.0.2.1" next to "::ffff:192.0.2.1",
 * or "2001:db8::1/64" next to "2001:db8::/64"), as a hand edit can leave
 * them. EdgeSync removes them, so the list converges on one item per
 * entry.
 *
 * A driver hands it to EdgeBlocklist.apply() back, and gets the set after
 * the change, so batches can follow one another without reading the set
 * again.
 */
export class EdgeSet {
  readonly versions: Readonly<Record<string, string>>;

  /** Keyed by EdgeEntry.cidr. */
  private readonly held: ReadonlyMap<string, EdgeEntry>;

  /** Keyed by EdgeEntry.cidr. */
  private readonly refs: ReadonlyMap<string, string>;

  private readonly repeated: readonly string[];

  constructor(entries: Iterable<EdgeEntry> = [], options: EdgeSetOptions = {}) {
    const held = new Map<string, EdgeEntry>();

    for (const entry of entries) {
      held.set(entry.cidr, entry);
    }

    const refs = new Map<string, string>();

    for (const [cidr, ref] of entriesOf(options.refs ?? {})) {
      if (held.has(cidr)) {
        refs.set(cidr, ref);
      }
    }

    this.held = held;
    this.refs = refs;
    this.versions = Object.freeze({ ...(options.versions ?? {}) });
    this.repeated = Object.freeze([...new Set(options.duplicates ?? [])]);
    Object.freeze(this);
  }

  entries(): EdgeEntry[] {
    return [...this.held.values()];
  }

  count(): number {
    return this.held.size;
  }

  has(entry: EdgeEntry): boolean {
    return this.held.has(entry.cidr);
  }

  /** The provider's id of `entry`, or null when it has none here. */
  ref(entry: EdgeEntry): string | null {
    return this.refs.get(entry.cidr) ?? null;
  }

  /** The provider's version of the list named `key`, or null. */
  version(key: string): string | null {
    return Object.hasOwn(this.versions, key) ? (this.versions[key] ?? null) : null;
  }

  /** The provider's ids of items that repeat an entry of this set. */
  duplicates(): readonly string[] {
    return this.repeated;
  }

  /**
   * This set with only `ids` as its duplicates, so that EdgeSync can hand
   * them to EdgeBlocklist.apply() in batches.
   */
  withDuplicates(ids: readonly string[]): EdgeSet {
    return new EdgeSet(this.held.values(), { refs: this.refs, versions: this.versions, duplicates: ids });
  }

  /**
   * This set after adding `add`, removing `remove` and its duplicates.
   * Added entries have no id until the set is read again.
   *
   * @param versions The provider's new versions of the lists changed; the others are kept, after them.
   */
  with(
    add: readonly EdgeEntry[],
    remove: readonly EdgeEntry[],
    versions: Readonly<Record<string, string>> = {},
  ): EdgeSet {
    const held = new Map(this.held);

    for (const entry of remove) {
      held.delete(entry.cidr);
    }

    for (const entry of add) {
      held.set(entry.cidr, entry);
    }

    // PHP `$versions + $this->versions`: the new ones first.
    const merged: Record<string, string> = { ...versions };

    for (const [key, version] of Object.entries(this.versions)) {
      if (!Object.hasOwn(merged, key)) {
        merged[key] = version;
      }
    }

    return new EdgeSet(held.values(), { refs: this.refs, versions: merged });
  }
}
